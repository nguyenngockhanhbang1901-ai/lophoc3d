import { expect, it } from "vitest";
import type { QuestionBody } from "./questions";
import { hardestStatement, questionStats, wrongGroups, type Verdict } from "./item-stats";

const Q1 = "11111111-1111-4111-8111-111111111111";
const Q2 = "22222222-2222-4222-8222-222222222222";
const bodies = new Map<string, QuestionBody>([
  [
    Q1,
    {
      stem: "TN",
      media: null,
      explanation: "",
      data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 1 },
    },
  ],
  [
    Q2,
    {
      stem: "ĐS",
      media: null,
      explanation: "",
      data: { kind: "tf", statements: ["1", "2", "3", "4"], correct: [true, false, true, false] },
    },
  ],
]);
const items = [
  {
    questionId: Q1,
    kind: "mcq" as const,
    slot: 0,
    optionOrder: [2, 1, 0, 3],
    statementOrder: null,
  },
  { questionId: Q2, kind: "tf" as const, slot: 1, optionOrder: null, statementOrder: [3, 2, 1, 0] },
];

it("counts answers per question in the question's own order and lists who got what", () => {
  const stats = questionStats(
    [
      // An picked shown option B = original B (right) and got the đúng/sai fully right
      {
        studentId: "a",
        fullName: "An",
        items,
        answers: [
          { kind: "mcq", choice: 1 },
          { kind: "tf", choices: [false, true, false, true] },
        ],
        shares: [1, 1],
      },
      // Bình picked shown A = original C (wrong) and got two statements right
      {
        studentId: "b",
        fullName: "Bình",
        items,
        answers: [
          { kind: "mcq", choice: 0 },
          { kind: "tf", choices: [true, true, null, null] },
        ],
        shares: [0, 0.1],
      },
      { studentId: "c", fullName: "Chi", items, answers: [null, null], shares: [0, 0] },
    ],
    bodies,
  );
  expect(stats.map((s) => s.questionId)).toEqual([Q1, Q2]);
  const [mcq, tf] = stats;
  // Bình (shown d, c → original d, c): said d đúng (wrong) and c đúng (right), left a and b out
  expect(tf!.statements).toEqual([
    { right: 1, wrong: [], blank: ["Bình"] },
    { right: 1, wrong: [], blank: ["Bình"] },
    { right: 2, wrong: [], blank: [] },
    { right: 1, wrong: ["Bình"], blank: [] },
  ]);
  expect(mcq!.statements).toBeNull();
  expect(
    hardestStatement({
      answered: 5,
      statements: [4, 2, 5, 5].map((right) => ({ right, wrong: [], blank: [] })),
    }),
  ).toBe(1);
  expect(
    hardestStatement({
      answered: 5,
      statements: [5, 5, 5, 5].map((right) => ({ right, wrong: [], blank: [] })),
    }),
  ).toBeNull();
  expect(mcq).toMatchObject({
    seen: 3,
    answered: 2,
    correct: 1,
    wrong: 1,
    blank: 1,
    choices: [0, 1, 1, 0],
  });
  expect(mcq!.students.map((s) => [s.fullName, s.verdict, s.answer])).toEqual([
    ["An", "correct", "B"],
    ["Bình", "wrong", "C"],
    ["Chi", "blank", ""],
  ]);
  expect(tf).toMatchObject({ answered: 2, correct: 1, partial: 1, wrong: 0, choices: null });
  expect(tf!.students[0]!.answer).toBe("aĐ bS cĐ dS");
});

it("groups wrong answers by what was chosen, the most common first", () => {
  const s = (id: string, verdict: Verdict, answer: string) => ({
    studentId: id,
    fullName: id,
    verdict,
    answer,
    share: verdict === "partial" ? 0.5 : verdict === "correct" ? 1 : 0,
  });
  const groups = wrongGroups({
    students: [
      s("a", "correct", "A"),
      s("b", "wrong", "C"),
      s("c", "wrong", "B"),
      s("d", "wrong", "B"),
      s("e", "blank", ""),
      s("f", "wrong", "D"),
      s("g", "partial", "aĐ bS cĐ dĐ"),
    ],
  });
  expect(groups.map((g) => [g.answer, g.students.length])).toEqual([
    ["B", 2],
    ["aĐ bS cĐ dĐ", 1],
    ["C", 1],
    ["D", 1],
  ]);
});
