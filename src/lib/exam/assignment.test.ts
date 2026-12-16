import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  assignedStudents,
  assignedTo,
  assignmentSettingsSchema as settingsSchema,
  answerComplete,
  chosenScore,
  kindNumbering,
  readSettings,
  scoreAttempt,
  studentQuestion,
  windowState,
} from "./assignment";
import type { QuestionBody } from "./questions";

const mcq: QuestionBody = {
  stem: "s",
  media: null,
  explanation: "lời giải",
  data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 2 },
};
const tf: QuestionBody = {
  stem: "t",
  media: null,
  explanation: "",
  data: { kind: "tf", statements: ["1", "2", "3", "4"], correct: [true, false, true, false] },
};
const short: QuestionBody = {
  stem: "x",
  media: null,
  explanation: "",
  data: { kind: "short", mode: "number", answers: ["3,5"], tolerance: null },
};

describe("assignment rules", () => {
  it("fills defaults the plan agreed on", () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      maxWarnings: 3,
      review: "none",
      scale: 10,
      scoreRule: "latest",
      autoRetakes: 2,
    });
    expect(DEFAULT_SETTINGS.network).toEqual({
      shortMinutes: 3,
      longMinutes: 5,
      freeDrops: 3,
      uncountedDrops: 5,
    });
    expect(DEFAULT_SETTINGS.editRule).toEqual({
      enabled: true,
      fastShare: 0.2,
      fastLimit: 0.5,
      slowLimit: 0.6,
    });
    expect(readSettings({ maxWarnings: 5, junk: 1 }).maxWarnings).toBe(5);
    expect(readSettings({ maxWarnings: -1 })).toEqual(DEFAULT_SETTINGS);
  });

  it("opens and closes on the clock", () => {
    const o = "2026-11-27T08:00:00+07:00";
    const c = "2026-11-27T09:00:00+07:00";
    expect(windowState(o, c, new Date("2026-11-27T07:59:59+07:00").getTime())).toBe("scheduled");
    expect(windowState(o, c, new Date(o).getTime())).toBe("open");
    expect(windowState(o, c, new Date(c).getTime())).toBe("closed");
  });

  it("never sends answers or solutions to the student, options in the drawn order", () => {
    const q = studentQuestion(mcq, { optionOrder: [2, 0, 3, 1] });
    expect(q).toEqual({ kind: "mcq", stem: "s", media: null, options: ["c", "a", "d", "b"] });
    expect(JSON.stringify(studentQuestion(tf, { optionOrder: null }))).not.toMatch(
      /correct|true|false/,
    );
    expect(studentQuestion(short, { optionOrder: null })).toEqual({
      kind: "short",
      stem: "x",
      media: null,
    });
  });

  it("knows when a question is done", () => {
    expect(answerComplete({ kind: "mcq", choice: null })).toBe(false);
    expect(answerComplete({ kind: "mcq", choice: 0 })).toBe(true);
    expect(answerComplete({ kind: "tf", choices: [true, null, false, true] })).toBe(false);
    expect(answerComplete({ kind: "tf", choices: [true, false, false, true] })).toBe(true);
    expect(answerComplete({ kind: "short", text: "  " })).toBe(false);
  });

  it("scores with the student's option order undone and scales to 10", () => {
    const items = [
      { points: 0.25, optionOrder: [2, 0, 3, 1] },
      { points: 1, optionOrder: null },
      { points: 0.5, optionOrder: null },
      { points: 0.25, optionOrder: [0, 1, 2, 3] },
    ];
    const s = scoreAttempt(
      items,
      [mcq, tf, short, mcq],
      [
        { kind: "mcq", choice: 0 },
        { kind: "tf", choices: [true, false, true, true] },
        { kind: "short", text: "3.50" },
        null,
      ],
      10,
    );
    // 0.25 + 0.5·1 + 0.5 + 0 = 1.25 of 2 points → 6.25 / 10
    expect(s.results.map((r) => r.share)).toEqual([1, 0.5, 1, 0]);
    expect(s.score).toBe(6.25);
    expect(s.correctCount).toBe(2);
  });

  it("15 questions on 10: all right = 10, one wrong = 9,33, from the stored exact points", () => {
    const items = Array.from({ length: 15 }, () => ({ points: 10 / 15, optionOrder: null }));
    const right = Array.from({ length: 15 }, () => ({ kind: "mcq" as const, choice: 2 }));
    const all = scoreAttempt(items, Array(15).fill(mcq), right, 10);
    expect(all.score).toBe(10);
    const oneWrong = scoreAttempt(
      items,
      Array(15).fill(mcq),
      right.map((a, i) => (i === 3 ? { kind: "mcq" as const, choice: 1 } : a)),
      10,
    );
    expect(oneWrong.score).toBe(9.33);
    // per-question points the teacher typed (0,7 × 15 = 10,5) still give 10 for a full paper
    const typed = Array.from({ length: 15 }, () => ({ points: 0.7, optionOrder: null }));
    expect(scoreAttempt(typed, Array(15).fill(mcq), right, 10).score).toBe(10);
  });

  it("picks the score that counts", () => {
    const a = [
      { score: 6, attempt_no: 1, counts: true },
      { score: 8, attempt_no: 2, counts: true },
      { score: 7, attempt_no: 3, counts: true },
      { score: 9, attempt_no: 4, counts: false },
    ];
    expect(chosenScore(a, "latest")?.score).toBe(7);
    expect(chosenScore(a, "highest")?.score).toBe(8);
    expect(chosenScore(a, "first")?.score).toBe(6);
    expect(kindNumbering(["mcq", "mcq", "tf", "short", "short"])).toEqual([1, 2, 1, 1, 2]);
  });
});

describe("questionFetchable", () => {
  it("serves questions reached and exactly one ahead, never further", async () => {
    const { questionFetchable } = await import("./assignment");
    expect(questionFetchable(0, 0, 10)).toBe(true);
    expect(questionFetchable(1, 0, 10)).toBe(true);
    expect(questionFetchable(2, 0, 10)).toBe(false);
    expect(questionFetchable(9, 9, 10)).toBe(true);
    expect(questionFetchable(10, 9, 10)).toBe(false);
    expect(questionFetchable(-1, 3, 10)).toBe(false);
  });
});

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";

describe("students picked for an assignment", () => {
  const everyone = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("gives a whole-class assignment to every student", () => {
    const s = settingsSchema.parse({});
    expect(s.students).toBeNull();
    expect(assignedTo(s, "b")).toBe(true);
    expect(assignedStudents(s, everyone)).toEqual(everyone);
  });
  it("gives a picked assignment only to the picked students", () => {
    const s = settingsSchema.parse({ students: [UUID_A] });
    expect(assignedTo(s, UUID_A)).toBe(true);
    expect(assignedTo(s, UUID_B)).toBe(false);
    expect(assignedStudents(s, [{ id: UUID_A }, { id: UUID_B }])).toEqual([{ id: UUID_A }]);
  });
  it("refuses an empty pick", () => {
    expect(() => settingsSchema.parse({ students: [] })).toThrow();
  });
});

describe("reading an assignment's settings", () => {
  const book = "33333333-3333-4333-8333-333333333333";
  it("reads a link to the online table of a split column (slots 30–59)", () => {
    const s = readSettings({
      antiCopy: "high",
      gradebook: { bookId: book, column: "tx1", mode: "replace", slot: 31, base: {} },
    });
    expect(s.gradebook?.slot).toBe(31);
    expect(s.antiCopy).toBe("high");
  });
  it("keeps every readable setting when one is unreadable", () => {
    const s = readSettings({
      antiCopy: "high",
      review: "paper",
      scale: 7,
      gradebook: { bookId: book, column: "tx1", slot: 99 },
    });
    expect(s.antiCopy).toBe("high");
    expect(s.review).toBe("paper");
    expect(s.scale).toBe(7);
    expect(s.gradebook).toBeNull();
  });
});
