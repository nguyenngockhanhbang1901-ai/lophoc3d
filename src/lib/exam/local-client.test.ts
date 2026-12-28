import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptJson, newPaperKey } from "./local-crypto";
import { DEFAULT_SETTINGS } from "./assignment";

const fns = vi.hoisted(() => ({
  startAttempt: vi.fn(),
  prepareAttempt: vi.fn(),
  syncAttempt: vi.fn(),
}));
vi.mock("./attempt.functions", () => fns);
const { mixAhead, startExam } = await import("./local-client");
const { untilAnswered } = await import("./request");

const questions = [
  { kind: "mcq", stem: "Một", media: null, options: ["a", "b", "c", "d"] },
  { kind: "mcq", stem: "Hai", media: null, options: ["a", "b", "c", "d"] },
];
const at = () => new Date().toISOString();
const view = () => ({
  id: "t1",
  assignmentId: "a1",
  title: "Bài",
  status: "in_progress",
  serverNow: at(),
  deadlineAt: new Date(Date.now() + 600_000).toISOString(),
  kinds: ["mcq", "mcq"],
  points: [1, 1],
  reachedIndex: 0,
  answers: [null, null],
  settings: DEFAULT_SETTINGS,
  score: null,
  correctCount: null,
  violationCount: 0,
  disconnectCount: 0,
  editWarned: false,
  drop: null,
  retake: null,
  station: null,
});
const args = { token: "t", assignmentId: "a1", student: "an", studentName: "An", device: "d" };
beforeEach(() => {
  vi.useRealTimers();
  for (const f of Object.values(fns)) f.mockReset();
  fns.syncAttempt.mockResolvedValue({
    status: "in_progress",
    serverNow: at(),
    score: null,
    correctCount: null,
  });
});

describe("opening an exam on a weak network", () => {
  it("asks again by itself until the paper is there", async () => {
    const key = newPaperKey();
    const body = await encryptJson(questions, key);
    fns.startAttempt
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new Error("Internal Server Error"))
      .mockResolvedValue({ attemptId: "t1", paper: { key, body, view: view(), startedAt: at() } });
    const told = vi.fn();
    const s = await startExam({ ...args, onRetry: told });
    expect(fns.startAttempt).toHaveBeenCalledTimes(3);
    expect(told).toHaveBeenCalledTimes(2);
    expect((await s.run!.question(0)).stem).toBe("Một");
  });
  it("takes the questions from the server when the ones kept here do not open", async () => {
    const old = newPaperKey();
    fns.prepareAttempt.mockResolvedValue({
      paper: { mix: "m.1", sealed: "s", body: await encryptJson(questions, old) },
    });
    expect(await mixAhead("t", "an", { id: "a1", mix: "m.1" })).toBe(true);
    const key = newPaperKey();
    const body = await encryptJson(questions, key);
    fns.startAttempt.mockImplementation(async ({ data }: { data: { sealed: string | null } }) => ({
      attemptId: "t1",
      paper: { key, body: data.sealed ? null : body, view: view(), startedAt: at() },
    }));
    const s = await startExam(args);
    expect((await s.run!.question(0)).stem).toBe("Một");
    expect(fns.startAttempt).toHaveBeenCalledTimes(2);
  });
  it("gives a refusal of the app back at once", async () => {
    fns.startAttempt.mockRejectedValue(new Error("Bài đã đóng"));
    await expect(startExam(args)).rejects.toThrow("Bài đã đóng");
    expect(fns.startAttempt).toHaveBeenCalledTimes(1);
  });
});

it("a request that never comes back is asked again", async () => {
  const ask = vi
    .fn()
    .mockImplementationOnce(() => new Promise(() => undefined))
    .mockResolvedValue("đề");
  expect(await untilAnswered(ask, { ms: 30, wait: 5 })).toBe("đề");
  expect(ask).toHaveBeenCalledTimes(2);
});
