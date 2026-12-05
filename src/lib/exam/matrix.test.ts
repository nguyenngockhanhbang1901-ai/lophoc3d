import { describe, expect, it } from "vitest";
import {
  analyzeMatrix,
  drawExam,
  formatExamCount,
  matrixSlotsSchema,
  seededRandom,
  withOptionOrder,
  type MatrixSlot,
  type PoolQuestion,
} from "./matrix";
import { emptyBody, type QuestionBody, type QuestionKind, type QuestionLevel } from "./questions";
import { scoreAttempt } from "./assignment";

const B1 = "11111111-1111-4111-8111-111111111111";
const B2 = "22222222-2222-4222-8222-222222222222";
const banks = [
  { id: B1, title: "Đường thẳng song song" },
  { id: B2, title: "Mặt phẳng song song" },
];
let n = 0;
function qs(
  bankId: string,
  kind: QuestionKind,
  count: number,
  level: QuestionLevel = "nb",
): PoolQuestion[] {
  return Array.from({ length: count }, () => ({ id: `q${++n}`, bankId, kind, level, position: n }));
}
const slot = (
  bankId: string,
  kind: QuestionKind = "mcq",
  points = 1,
  level: QuestionLevel | null = null,
): MatrixSlot => ({ bankId, kind, level, points });

describe("matrix analysis", () => {
  it("counts 5^10 exams for 10 slots of 5-question banks", () => {
    const questions = Array.from({ length: 10 }, (_, i) =>
      qs(`${i}0000000-0000-4000-8000-000000000000`, "mcq", 5),
    ).flat();
    const slots = Array.from({ length: 10 }, (_, i) =>
      slot(`${i}0000000-0000-4000-8000-000000000000`),
    );
    const bankList = slots.map((s) => ({ id: s.bankId, title: "x" }));
    const a = analyzeMatrix(slots, questions, bankList);
    expect(a.distinctExams).toBe(9_765_625);
    expect(formatExamCount(a.distinctExams)).toBe("9.765.625");
    expect(a.expectedShared).toBeCloseTo(10 / 5);
    expect(a.totalPoints).toBe(10);
    expect(a.problems).toEqual([]);
  });

  it("never repeats a question when one bank fills several slots", () => {
    const questions = qs(B1, "mcq", 4);
    const a = analyzeMatrix([slot(B1), slot(B1)], questions, banks, 2);
    expect(a.distinctExams).toBe(4 * 3);
    expect(a.expectedShared).toBeCloseTo(4 * (2 / 4) ** 2);
    const tooMany = analyzeMatrix(
      [slot(B1), slot(B1), slot(B1), slot(B1), slot(B1)],
      questions,
      banks,
      5,
    );
    expect(tooMany.distinctExams).toBe(0);
    expect(
      tooMany.problems.some((p) => p.severity === "error" && p.message.includes("cần 5 câu")),
    ).toBe(true);
  });

  it("warns about small banks, wrong kinds, missing banks and the total", () => {
    const questions = [...qs(B1, "mcq", 2), ...qs(B2, "tf", 4)];
    const a = analyzeMatrix(
      [slot(B1, "mcq", 0.25), slot(B2, "mcq", 0.25), slot("33333333-3333-4333-8333-333333333333")],
      questions,
      banks,
    );
    const msgs = a.problems.map((p) => p.message).join("\n");
    expect(msgs).toMatch(/Vị trí 1: chỉ có 2 câu/);
    expect(msgs).toMatch(/Vị trí 2: .*không có câu trắc nghiệm/);
    expect(msgs).toMatch(/Vị trí 3: ngân hàng \/ dạng toán không còn tồn tại/);
    expect(msgs).toMatch(/Tổng điểm là 1,5, chưa bằng 10/);
    expect(a.distinctExams).toBe(0);
  });

  it("takes levels into account", () => {
    const questions = [...qs(B1, "mcq", 3, "nb"), ...qs(B1, "mcq", 2, "th")];
    const a = analyzeMatrix(
      [slot(B1, "mcq", 1, "th"), slot(B1, "mcq", 1, null)],
      questions,
      banks,
      2,
    );
    expect(a.poolSizes).toEqual([2, 5]);
    expect(a.distinctExams).toBe(2 * 4);
  });

  it("validates stored slots", () => {
    expect(matrixSlotsSchema.safeParse([slot(B1)]).success).toBe(true);
    expect(matrixSlotsSchema.safeParse([{ ...slot(B1), kind: "essay" }]).success).toBe(false);
  });
});

describe("drawing exams", () => {
  const questions = [
    ...qs(B1, "mcq", 5),
    ...qs(B1, "tf", 3),
    ...qs(B2, "short", 4),
    ...qs(B2, "mcq", 1, "vd"),
  ];
  const slots = [
    slot(B2, "short", 0.5),
    slot(B1, "mcq", 0.25),
    slot(B1, "tf", 1),
    slot(B1, "mcq", 0.25),
    slot(B2, "mcq", 0.25, "vd"),
  ];

  it("gives one question per slot, no repeats, parts in order I–II–III and a code per slot", () => {
    const e = drawExam(slots, questions, seededRandom(7), {
      shuffleOptions: true,
      shuffleOrder: false,
    });
    expect(e.items.map((i) => i.kind)).toEqual(["mcq", "mcq", "mcq", "tf", "short"]);
    expect(e.items.map((i) => i.slot)).toEqual([1, 3, 4, 2, 0]);
    expect(new Set(e.items.map((i) => i.questionId)).size).toBe(5);
    expect(e.code.split("-")).toHaveLength(5);
    for (const it of e.items)
      if (it.kind === "mcq") expect([...it.optionOrder!].sort()).toEqual([0, 1, 2, 3]);
  });

  it("is repeatable with the same seed and varies with another", () => {
    const a = drawExam(slots, questions, seededRandom(1), {
      shuffleOptions: true,
      shuffleOrder: true,
    });
    const b = drawExam(slots, questions, seededRandom(1), {
      shuffleOptions: true,
      shuffleOrder: true,
    });
    expect(a).toEqual(b);
    const codes = new Set(
      Array.from(
        { length: 30 },
        (_, s) =>
          drawExam(slots, questions, seededRandom(s + 2), {
            shuffleOptions: false,
            shuffleOrder: false,
          }).code,
      ),
    );
    expect(codes.size).toBeGreaterThan(5);
  });

  it("keeps parts together when shuffling order and avoids given questions when it can", () => {
    const e = drawExam(
      slots,
      questions,
      seededRandom(3),
      { shuffleOptions: false, shuffleOrder: true },
      new Set(
        questions
          .filter((q) => q.kind === "short")
          .slice(0, 3)
          .map((q) => q.id),
      ),
    );
    expect(e.items.map((i) => i.kind)).toEqual(["mcq", "mcq", "mcq", "tf", "short"]);
    const shortId = e.items.find((i) => i.kind === "short")!.questionId;
    expect(shortId).toBe(questions.filter((q) => q.kind === "short")[3]!.id);
    expect(e.items.find((i) => i.kind === "mcq")!.optionOrder).toEqual([0, 1, 2, 3]);
  });

  it("moves the right answer with the options", () => {
    const body = {
      ...emptyBody("mcq"),
      data: {
        kind: "mcq" as const,
        options: ["a", "b", "c", "d"] as [string, string, string, string],
        correct: 1,
      },
    };
    const shown = withOptionOrder(body, [2, 1, 3, 0]);
    expect(shown.data).toEqual({ kind: "mcq", options: ["c", "b", "d", "a"], correct: 1 });
    expect(withOptionOrder(body, [3, 2, 1, 0]).data).toMatchObject({
      options: ["d", "c", "b", "a"],
      correct: 2,
    });
  });
});

describe("pinned slots and statement shuffling", () => {
  const B = "bbbbbbbb-0000-4000-8000-000000000000";
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const pool = [1, 2, 3].map((n) => ({
    id: id(n),
    bankId: B,
    kind: n === 3 ? ("tf" as const) : ("mcq" as const),
    level: "nb" as const,
    position: n,
  }));
  const slots = pool.map((q) => ({
    bankId: B,
    kind: q.kind,
    level: q.level,
    points: q.kind === "tf" ? 1 : 0.25,
    questionId: q.id,
  }));
  it("counts a fully pinned exam as one set shared by everyone", () => {
    const a = analyzeMatrix(slots, pool, [{ id: B, title: "Đề" }], 1.5);
    expect(a.distinctExams).toBe(1);
    expect(a.expectedShared).toBe(3);
    expect(a.problems.filter((p) => p.severity === "error")).toEqual([]);
    const missing = analyzeMatrix(slots, pool.slice(0, 2), [{ id: B, title: "Đề" }], 1.5);
    expect(missing.problems.some((p) => p.severity === "error")).toBe(true);
  });
  it("draws exactly the pinned questions and can shuffle the four statements", () => {
    const exam = drawExam(slots, pool, seededRandom(7), {
      shuffleOptions: true,
      shuffleOrder: true,
      shuffleStatements: true,
    });
    expect(exam.items.map((i) => i.questionId).sort()).toEqual(pool.map((q) => q.id).sort());
    expect(exam.items.at(-1)!.kind).toBe("tf");
    expect([...exam.items.at(-1)!.statementOrder!].sort()).toEqual([0, 1, 2, 3]);
    const tf: QuestionBody = {
      stem: "",
      media: null,
      explanation: "",
      data: { kind: "tf", statements: ["a", "b", "c", "d"], correct: [true, false, false, true] },
    };
    const shown = withOptionOrder(tf, null, [3, 0, 2, 1]);
    expect(shown.data).toMatchObject({
      statements: ["d", "a", "c", "b"],
      correct: [true, true, false, false],
    });
    const scored = scoreAttempt(
      [{ points: 1, optionOrder: null, statementOrder: [3, 0, 2, 1] }],
      [tf],
      [{ kind: "tf", choices: [true, true, false, false] }],
      10,
    );
    expect(scored.score).toBe(10);
  });
});

describe("drawing from a branch of the tree", () => {
  const LESSON = "33333333-3333-4333-8333-333333333333";
  const F1 = "44444444-4444-4444-8444-444444444444";
  const F2 = "55555555-5555-4555-8555-555555555555";
  const q = (n: number, bankId: string) => ({
    id: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`,
    bankId,
    kind: "mcq" as const,
    level: "nb" as const,
    position: n,
    topicPath: [LESSON, "chapter", "grade"],
  });
  const pool = [q(1, F1), q(2, F1), q(3, F2), q(4, F2)];
  it("takes questions from every dạng toán under the bài, without repeats", () => {
    const slots = [
      { bankId: F1, kind: "mcq" as const, level: null, points: 1 },
      { bankId: LESSON, topicId: LESSON, kind: "mcq" as const, level: null, points: 1 },
      { bankId: LESSON, topicId: LESSON, kind: "mcq" as const, level: null, points: 1 },
    ];
    const a = analyzeMatrix(
      slots,
      pool,
      [
        { id: F1, title: "Dạng 1" },
        { id: LESSON, title: "Bài 11" },
      ],
      3,
    );
    expect(a.poolSizes).toEqual([2, 4, 4]);
    expect(a.problems.filter((p) => p.severity === "error")).toEqual([]);
    for (let seed = 1; seed < 20; seed++) {
      const exam = drawExam(slots, pool, seededRandom(seed), {
        shuffleOptions: false,
        shuffleOrder: false,
      });
      const ids = exam.items.map((i) => i.questionId);
      expect(new Set(ids).size).toBe(3);
      expect(pool.find((p) => p.id === ids[0])!.bankId).toBe(F1);
    }
  });
});

describe("points for a whole exam", () => {
  it("shares the total equally when there is one kind of question", async () => {
    const { defaultPartPoints, normalizedPartPoints, round2, suggestedScale } =
      await import("./matrix");
    const counts = { mcq: 15, tf: 0, short: 0 };
    const p = defaultPartPoints(counts, 10);
    expect(round2(p.mcq)).toBe("0,67");
    // the teacher typed 0,7 per question: still exactly 10 in total once stored
    const stored = normalizedPartPoints(counts, { mcq: 0.7, tf: 0, short: 0 }, 10);
    expect(stored.mcq * 15).toBeCloseTo(10, 9);
    expect(suggestedScale(Array.from({ length: 15 }, () => ({ points: stored.mcq })))).toBe(10);
  });
  it("keeps THPT proportions scaled to the total for mixed exams", async () => {
    const { defaultPartPoints } = await import("./matrix");
    const counts = { mcq: 12, tf: 4, short: 6 };
    const p = defaultPartPoints(counts, 10);
    expect(12 * p.mcq + 4 * p.tf + 6 * p.short).toBeCloseTo(10, 9);
    expect(p.tf / p.mcq).toBeCloseTo(4, 9);
  });
});

describe("đúng/sai scoring of a matrix", () => {
  it("is THPT unless the tf slots carry statement points; even splits each question in four", async () => {
    const { tfScoring, withTfScoring } = await import("./matrix");
    const slots = [
      { bankId: "b", topicId: null, kind: "mcq", level: null, points: 0.25 },
      { bankId: "b", topicId: null, kind: "tf", level: null, points: 1 },
      { bankId: "b", topicId: null, kind: "tf", level: null, points: 2 },
    ] as unknown as Parameters<typeof withTfScoring>[0];
    expect(tfScoring(slots)).toBe("thpt");
    const even = withTfScoring(slots, "even");
    expect(tfScoring(even)).toBe("even");
    expect(even[0]).toEqual(slots[0]);
    expect(even[1]!.statementPoints).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(even[2]!.statementPoints).toEqual([0.5, 0.5, 0.5, 0.5]);
    const back = withTfScoring(even, "thpt");
    expect(tfScoring(back)).toBe("thpt");
    expect("statementPoints" in back[1]!).toBe(false);
  });
});

describe("đúng/sai points by statement", () => {
  it("splits equally by default, keeps the teacher's split, and rescales it with the question", async () => {
    const { statementPointsOf, scaledStatementPoints, withTfScoring } = await import("./matrix");
    expect(statementPointsOf({ points: 1 })).toEqual([0.25, 0.25, 0.25, 0.25]);
    const own = { points: 1, statementPoints: [0.1, 0.2, 0.3, 0.4] };
    expect(statementPointsOf(own)).toEqual([0.1, 0.2, 0.3, 0.4]);
    // a split that no longer adds up to the question is replaced by an equal one
    expect(statementPointsOf({ points: 2, statementPoints: [0.1, 0.2, 0.3, 0.4] })).toEqual([
      0.5, 0.5, 0.5, 0.5,
    ]);
    expect(scaledStatementPoints(own, 2).map((x) => Math.round(x * 100) / 100)).toEqual([
      0.2, 0.4, 0.6, 0.8,
    ]);
    const slot = { bankId: "b", kind: "tf", level: null, ...own } as unknown as Parameters<
      typeof withTfScoring
    >[0][number];
    expect(withTfScoring([slot], "even")[0]!.statementPoints).toEqual([0.1, 0.2, 0.3, 0.4]);
  });
});
