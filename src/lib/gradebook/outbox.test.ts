// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  up: true,
  got: [] as string[],
  sent: 0,
  refuse: "",
  /** saved, but the answer is lost on the way */
  mute: false,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("./gradebook.functions", () => ({
  recordBehavior: async ({ data }: { data: { id: string; studentId: string } }) => {
    server.sent++;
    if (server.refuse) throw new Error(server.refuse);
    if (!server.up) throw new Error("Failed to fetch");
    if (!server.got.includes(data.id)) server.got.push(data.id);
    if (server.mute) {
      server.mute = false;
      throw new Error("Failed to fetch");
    }
    return { id: data.id, studentId: data.studentId };
  },
  undoBehavior: async ({ data }: { data: { id: string } }) =>
    void (server.got = server.got.filter((x) => x !== data.id)),
  setBehaviorCount: async () => [],
}));
import { addRecord, drain, forgetOutbox, undoRecord, waitingFor } from "./outbox";

const mark = (studentId: string) => ({
  classId: "c",
  studentId,
  kind: "len_bang" as const,
  subject: "Toán",
  day: "2026-12-28",
});
const kept = () => JSON.parse(localStorage.getItem("diem-cong-cho-gui") ?? "[]") as unknown[];
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  forgetOutbox();
  Object.assign(server, { up: true, got: [], sent: 0, refuse: "", mute: false });
});
afterEach(() => vi.useRealTimers());

it("no network: every mark is kept, shown as waiting, and sent when it is back", async () => {
  server.up = false;
  const all = Promise.all(["a", "a", "b"].map((s) => addRecord(mark(s))));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(server.got).toHaveLength(0);
  expect(kept()).toHaveLength(3);
  expect(waitingFor("c", "Toán", "2026-12-28")).toHaveLength(3);
  server.up = true;
  await vi.advanceTimersByTimeAsync(60_000);
  await all;
  expect(server.got).toHaveLength(3);
  expect(kept()).toHaveLength(0);
});
it("the page is closed before the server has it: the next page sends it", async () => {
  server.up = false;
  void addRecord(mark("a"));
  await vi.advanceTimersByTimeAsync(100);
  forgetOutbox();
  server.up = true;
  drain(true);
  await vi.advanceTimersByTimeAsync(100);
  expect(server.got).toHaveLength(1);
  expect(kept()).toHaveLength(0);
});
it("saved but the answer lost: sent again, counted once, and it can be taken back", async () => {
  server.mute = true;
  const got = addRecord(mark("a"));
  await vi.advanceTimersByTimeAsync(5000);
  const { id } = await got;
  expect(server.sent).toBe(2);
  expect(server.got).toEqual([id]);
  await undoRecord(id);
  expect(server.got).toEqual([]);
});
it("a refusal for good is told, not repeated", async () => {
  server.refuse = "Học sinh không thuộc lớp này";
  await expect(addRecord(mark("a"))).rejects.toThrow("không thuộc lớp");
  expect(kept()).toHaveLength(0);
});
it("taken back before it was ever sent: nothing is left, also when the page is closed", async () => {
  server.up = false;
  void addRecord(mark("a"), "x1");
  void undoRecord("x1");
  await vi.advanceTimersByTimeAsync(100);
  forgetOutbox();
  server.up = true;
  drain(true);
  await vi.advanceTimersByTimeAsync(5000);
  expect(server.sent).toBe(2);
  expect(server.got).toEqual([]);
  expect(kept()).toHaveLength(0);
});
