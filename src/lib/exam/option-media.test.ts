import { describe, expect, it } from "vitest";
import { studentQuestion } from "./assignment";
import { withOptionOrder } from "./matrix";
import { toPool } from "./pool";
import { questionGaps, type QuestionBody } from "./questions";
import { reviewQuestion } from "./review";

const pic = (name: string) => ({ kind: "image" as const, src: `data:image/png;base64,${name}` });

const tf: QuestionBody = {
  stem: "Xét các hình.",
  media: null,
  optionMedia: [pic("a"), pic("b"), null, pic("d")],
  explanation: "",
  data: {
    kind: "tf",
    statements: ["Một", "Hai", "Ba", "Bốn"],
    correct: [true, false, true, false],
  },
};

const mcq: QuestionBody = {
  stem: "Hình nào là hình chóp?",
  media: null,
  optionMedia: [pic("A"), pic("B"), pic("C"), pic("D")],
  explanation: "",
  data: { kind: "mcq", options: ["", "", "", ""], correct: 2 },
};

describe("option pictures", () => {
  it("count as filling an option with no text", () => {
    expect(questionGaps(mcq)).toEqual([]);
    expect(questionGaps({ ...mcq, optionMedia: null })).toContain("Phương án A trống");
  });

  it("follow the student's shuffled order", () => {
    const s = studentQuestion(tf, { optionOrder: null, statementOrder: [3, 0, 2, 1] });
    expect(s.kind === "tf" && s.statements).toEqual(["Bốn", "Một", "Ba", "Hai"]);
    expect(s.kind === "tf" && s.optionMedia).toEqual([pic("d"), pic("a"), null, pic("b")]);
    const m = studentQuestion(mcq, { optionOrder: [2, 0, 3, 1], statementOrder: null });
    expect(m.kind === "mcq" && m.optionMedia).toEqual([pic("C"), pic("A"), pic("D"), pic("B")]);
  });

  it("move with the options in the teacher's preview and the review", () => {
    const shown = withOptionOrder(mcq, [2, 0, 3, 1]);
    expect(shown.optionMedia).toEqual([pic("C"), pic("A"), pic("D"), pic("B")]);
    expect(shown.data.kind === "mcq" && shown.data.correct).toBe(0);
    const r = reviewQuestion(
      { kind: "tf", points: 1, optionOrder: null, statementOrder: [3, 0, 2, 1] },
      tf,
      null,
      null,
    );
    expect(r.optionMedia).toEqual([pic("d"), pic("a"), null, pic("b")]);
  });

  it("are left out of questions without any", () => {
    const plain = { ...tf, optionMedia: undefined };
    const s = studentQuestion(plain, { optionOrder: null, statementOrder: null });
    expect("optionMedia" in s).toBe(false);
  });

  it("let a picture-only question into the exam pool", () => {
    const row = {
      id: "q1",
      bank_id: "b1",
      kind: "mcq" as const,
      level: "nb" as const,
      position: 0,
      hidden: false,
      stem: mcq.stem,
      data: mcq.data,
    };
    expect(toPool([row])).toHaveLength(0);
    expect(
      toPool([{ ...row, om0: "image", om1: "image", om2: "image", om3: "image" }]),
    ).toHaveLength(1);
  });
});
