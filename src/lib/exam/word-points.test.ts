import { describe, expect, it } from "vitest";
import { scoreAttempt } from "./assignment";
import { statementShare } from "./grading";
import type { QuestionBody } from "./questions";
import {
  examPointsProblem,
  initialPartTotals,
  parsePoints,
  partTotal,
  pinnedSlots,
  planFromParts,
  planScores,
  planTotal,
  setPartTotal,
  setQuestionPoints,
  setStatementPoints,
  showPoints,
} from "./word-points";

// the teacher's example: 10 trắc nghiệm worth 6 points, 1 đúng/sai worth 4
const kinds = [...Array(10).fill("mcq"), "tf"] as ("mcq" | "tf")[];

describe("points of a Word exam", () => {
  it("shares each part's total equally among its questions and statements", () => {
    const plan = planFromParts(kinds, { mcq: 6, tf: 4, short: 0 });
    expect(plan.scores.slice(0, 10).every((s) => s.points === 0.6)).toBe(true);
    expect(plan.scores[10]).toEqual({ points: 4, statementPoints: [1, 1, 1, 1] });
    expect(planTotal(plan)).toBe(10);
    expect(showPoints(plan.scores[0]!.points)).toBe("0,6");
  });

  it("starts from 10 points and keeps every part total in hundredths", () => {
    const t = initialPartTotals(kinds);
    expect(t.mcq + t.tf).toBeCloseTo(10, 9);
    expect(Math.round(t.mcq * 100)).toBe(t.mcq * 100);
    expect(initialPartTotals(["mcq", "mcq", "mcq"])).toEqual({ mcq: 10, tf: 0, short: 0 });
  });

  it("lets the teacher change a part, a question or one statement by hand", () => {
    let plan = planFromParts(kinds, { mcq: 6, tf: 4, short: 0 });
    plan = setQuestionPoints(plan, 0, 1.5);
    expect(partTotal(plan, kinds, "mcq")).toBeCloseTo(6.9, 9);
    plan = setStatementPoints(plan, 10, 3, 2);
    expect(plan.scores[10]).toEqual({ points: 5, statementPoints: [1, 1, 1, 2] });
    plan = setQuestionPoints(plan, 10, 2);
    expect(plan.scores[10]!.statementPoints).toEqual([0.5, 0.5, 0.5, 0.5]);
    plan = setPartTotal(plan, kinds, "mcq", 5);
    expect(plan.scores[0]!.points).toBe(0.5);
    expect(plan.scores[10]!.points).toBe(2);
  });

  it("sends no statement points when đúng/sai follows the THPT rule", () => {
    const plan = { ...planFromParts(kinds, { mcq: 6, tf: 4, short: 0 }), tfThpt: true };
    expect(planScores(plan)[10]).toEqual({ points: 4, statementPoints: null });
  });

  it("reads Vietnamese decimals and refuses nonsense", () => {
    expect(parsePoints("0,6")).toBe(0.6);
    expect(parsePoints("0.25")).toBe(0.25);
    expect(parsePoints("abc")).toBeNull();
    expect(parsePoints("101")).toBeNull();
    expect(examPointsProblem([{ points: 0 }])).toMatch("lớn hơn 0");
    expect(examPointsProblem([{ points: 10 }])).toBeNull();
  });

  it("builds slots in exam order with the question's points from its statements", () => {
    const slots = pinnedSlots(
      "b",
      [
        { id: "t", kind: "tf", level: "nb", position: 0 },
        { id: "m", kind: "mcq", level: "nb", position: 1 },
      ],
      [
        { points: 9, statementPoints: [0.5, 0.5, 1, 2] },
        { points: 0.6, statementPoints: null },
      ],
    );
    expect(slots.map((s) => [s.questionId, s.points])).toEqual([
      ["m", 0.6],
      ["t", 4],
    ]);
    expect(slots[1]!.statementPoints).toEqual([0.5, 0.5, 1, 2]);
    expect(slots[0]).not.toHaveProperty("statementPoints");
  });
});

describe("scoring đúng/sai statement by statement", () => {
  const tf: QuestionBody = {
    stem: "",
    media: null,
    explanation: "",
    data: { kind: "tf", statements: ["1", "2", "3", "4"], correct: [true, false, true, false] },
  };
  const data = tf.data as Extract<QuestionBody["data"], { kind: "tf" }>;

  it("earns each right statement's own points", () => {
    const answer = { kind: "tf" as const, choices: [true, false, false, null] };
    expect(statementShare(data, answer, [1, 1, 1, 1])).toBe(0.5);
    expect(statementShare(data, answer, [0.5, 0.5, 1, 2])).toBe(0.25);
  });

  it("scores an attempt per statement only where the item says so", () => {
    const answers = [{ kind: "tf" as const, choices: [true, false, false, false] }];
    // 3 of 4 right: 3 points of 4 per statement, but 50% under the THPT rule
    const per = scoreAttempt(
      [{ points: 4, optionOrder: null, statementPoints: [1, 1, 1, 1] }],
      [tf],
      answers,
      4,
    );
    expect(per.score).toBe(3);
    const thpt = scoreAttempt([{ points: 4, optionOrder: null }], [tf], answers, 4);
    expect(thpt.score).toBe(2);
  });

  it("uses the statements' own order after they were shuffled", () => {
    // shown d, c, b, a; the student is right on what they saw as the first (original d)
    const r = scoreAttempt(
      [
        {
          points: 4,
          optionOrder: null,
          statementOrder: [3, 2, 1, 0],
          statementPoints: [0, 0, 0, 4],
        },
      ],
      [tf],
      [{ kind: "tf", choices: [false, null, null, null] }],
      4,
    );
    expect(r.score).toBe(4);
  });
});
