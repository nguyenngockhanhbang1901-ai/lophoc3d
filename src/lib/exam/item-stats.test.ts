import { expect, it } from "vitest";
import type { QuestionBody } from "./questions";
import { questionStats } from "./item-stats";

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
