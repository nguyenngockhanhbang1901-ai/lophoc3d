import { describe, expect, it } from "vitest";
import type { QuestionStat } from "./item-stats";
import { needsAttention, questionFlags, questionKey, spread, suggestLevel } from "./insights";
import { guessLesson, lessonChoices, OUTSIDE } from "./lessons11";
import type { QuestionBody } from "./questions";

const mcq = (stem: string, options = ["1", "2", "3", "4"], correct = 0): QuestionBody =>
  ({
    stem,
    media: null,
    explanation: "",
    data: { kind: "mcq", options, correct },
  }) as unknown as QuestionBody;
const tf = (statements: string[]): QuestionBody =>
  ({
    stem: "Xét tính đúng sai của các mệnh đề sau:",
    media: null,
    explanation: "",
    data: { kind: "tf", statements, correct: [true, true, true, true] },
  }) as unknown as QuestionBody;

describe("questionKey", () => {
  it("ignores spacing, TeX brackets and the order of options, not the numbers", () => {
    const a = questionKey(mcq("Tính $\\left(x+1\\right)$ bằng", ["1", "2", "3", "4"]));
    expect(questionKey(mcq("Tính  $(x + 1)$ bằng:", ["4", "3", "2", "1"]))).toBe(a);
    expect(questionKey(mcq("Tính $(x+2)$ bằng"))).not.toBe(a);
    expect(questionKey(mcq("Tính $(x+1)$ bằng", ["1", "2", "3", "5"]))).not.toBe(a);
  });
});

describe("lessons", () => {
  const choices = lessonChoices([
    "Bài 12: Đường thẳng và mặt phẳng song song (mới)",
    "ÔN TẬP CHƯƠNG IV",
  ]);
  it("offers the 33 lessons and 9 reviews, with the teacher's own names", () => {
    expect(choices).toHaveLength(33 + 9 + 1);
    expect(choices).toContain("Bài 12: Đường thẳng và mặt phẳng song song (mới)");
    expect(choices).toContain("ÔN TẬP CHƯƠNG IV");
    expect(choices).not.toContain("Ôn tập chương IV");
  });
  it.each([
    ["Cho cấp số cộng $(u_n)$ có $u_1=-2$", "Bài 6"],
    ["Giá trị của $\\lim \\frac{2n+1}{n-3}$ bằng", "Bài 15"],
    ["$\\lim\\limits_{x\\to 2} (x^2+1)$ bằng", "Bài 16"],
    ["Hàm số nào sau đây liên tục trên $R$?", "Bài 17"],
    ["Nghiệm của phương trình $\\cot x=\\sqrt{3}$ là", "Bài 4"],
    ["Qua phép chiếu song song lên mặt phẳng $(ABCD)$", "Bài 14"],
    ["Trong không gian $Oxyz$, độ dài của vectơ", OUTSIDE],
  ])("%s → %s", (stem, lesson) => {
    expect(guessLesson(mcq(stem), choices)).toMatch(new RegExp(`^${lesson}`));
  });
  it("calls statements about one chapter a review, and does not guess across chapters", () => {
    expect(
      guessLesson(
        tf(["Hai mặt phẳng $(P)$, $(Q)$ song song", "Hai đường thẳng $a,b$ chéo nhau", "x", "y"]),
        choices,
      ),
    ).toBe("ÔN TẬP CHƯƠNG IV");
    expect(
      guessLesson(tf(["Cấp số cộng có", "Hàm số liên tục trên", "x", "y"]), choices),
    ).toBeNull();
    expect(guessLesson(mcq("Chọn khẳng định đúng"), choices)).toBeNull();
  });
});

describe("numbers", () => {
  it("spreads scores into ten bars with 10 in the last", () => {
    const s = spread([0, 4.99, 5, 9, 10]);
    expect(s.bars).toEqual([1, 0, 0, 0, 1, 1, 0, 0, 0, 2]);
    expect(s).toMatchObject({ papers: 5, median: 5, passed: 0.6, good: 0.4 });
    expect(spread([]).mean).toBeNull();
  });
  it("suggests a level only from enough papers", () => {
    expect(suggestLevel(10, 0.1)).toBeNull();
    expect([0.9, 0.6, 0.4, 0.1].map((r) => suggestLevel(40, r))).toEqual(["nb", "th", "vd", "vdc"]);
  });
  it("finds students who are low, dropping or absent", () => {
    expect(needsAttention([8, 8, 8], 0)).toBeNull();
    expect(needsAttention([4], 0)).toBeNull();
    expect(needsAttention([4, 4], 0)!.reasons[0]).toContain("4");
    expect(needsAttention([9, 9, 7, 7, 6], 0)!.reasons[0]).toContain("Tụt 2,3");
    expect(needsAttention([8], 3)!.reasons).toEqual(["Không làm 3 trong 5 bài gần nhất"]);
  });
});

describe("questionFlags", () => {
  /** 20 students, the first ones strongest (by a second question worth more) */
  const stats = (id: string, answer: (i: number) => string, right: (i: number) => boolean) =>
    ({
      questionId: id,
      kind: "mcq",
      order: 0,
      body: mcq("q"),
      seen: 20,
      answered: 20,
      students: Array.from({ length: 20 }, (_, i) => ({
        studentId: `s${i}`,
        fullName: "",
        verdict: right(i) ? "correct" : "wrong",
        answer: answer(i),
        share: right(i) ? 1 : 0,
      })),
    }) as unknown as QuestionStat;
  const rank = stats(
    "rank",
    (i) => (i < 10 ? "A" : "C"),
    (i) => i < 10,
  );

  it("points at the key when the strongest agree on another answer", () => {
    const q = stats(
      "bad",
      (i) => (i < 10 ? "B" : "A"),
      (i) => i >= 10,
    );
    const f = questionFlags([rank, q]).get("bad")!;
    expect(f.map((x) => x.kind)).toEqual(["key"]);
    expect(f[0]!.text).toContain("chọn B, đáp án đang là A");
  });
  it("says too easy and too hard, and nothing about an ordinary question", () => {
    const flags = questionFlags([
      rank,
      stats(
        "easy",
        () => "A",
        () => true,
      ),
      stats(
        "hard",
        (i) => (i < 2 ? "A" : ["B", "C", "D"][i % 3]!),
        (i) => i < 2,
      ),
    ]);
    expect(flags.get("rank")).toBeUndefined();
    expect(flags.get("easy")!.map((x) => x.kind)).toEqual(["easy"]);
    expect(flags.get("hard")!.map((x) => x.kind)).toContain("hard");
  });
});
