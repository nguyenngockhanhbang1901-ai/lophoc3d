import { describe, expect, it } from "vitest";
import type { QuestionBody } from "./questions";
import {
  checkPrompt,
  readCheck,
  readSimilar,
  SIMILAR_SYSTEM,
  similarPrompt,
  texJson,
} from "./similar";

const mcq: QuestionBody = {
  stem: "Tính $\\lim\\dfrac{2n+1}{n-3}$.",
  media: null,
  explanation: "",
  data: { kind: "mcq", options: ["$2$", "$1$", "$0$", "$+\\infty$"], correct: 0 },
};
const tf: QuestionBody = {
  ...mcq,
  data: { kind: "tf", statements: ["a", "b", "c", "d"], correct: [true, false, true, false] },
};
const short: QuestionBody = {
  ...mcq,
  data: { kind: "short", mode: "number", answers: ["2"], tolerance: null },
};
const reply = (cau: unknown[]) => JSON.stringify({ cau });

describe("AI tạo câu tương tự", () => {
  it("sends the question with its key and what is wanted", () => {
    const p = similarPrompt(mcq, "th", "Giới hạn dãy số", 3, "bối cảnh thực tế");
    expect(p).toContain("Soạn 3 câu mới.");
    expect(p).toContain("Đáp án câu mẫu: A");
    expect(p).toContain("bối cảnh thực tế");
    // the second solving never sees a key
    expect(checkPrompt([mcq])).not.toContain("Đáp án");
  });

  it("reads TeX whether or not the AI escaped it", () => {
    const want = { a: "$\\frac{1}{2}\\ne\\sin x+\\beta\\times\\tan x$" };
    expect(texJson(JSON.stringify(want))).toEqual(want);
    expect(texJson('```json\n{"a":"$\\frac{1}{2}\\ne\\sin x+\\beta\\times\\tan x$"}\n```')).toEqual(
      want,
    );
    expect(texJson("không có gì")).toBeNull();
    expect(readCheck('[{"dap_an":"A"},{"so":"Câu 2","dap_an":"B"}]', [mcq, mcq])).toMatchObject([
      { kind: "same" },
      { kind: "differs" },
    ]);
  });

  it("keeps only whole questions of the same kind", () => {
    const ex = (body: string) => `\\begin{ex}\n${body}\n\\end{ex}\n`;
    const good =
      "Tìm $a$ để $\\lim\\dfrac{an+1}{n-3}=2$. \\hinhmau\n\\choice{\\True A. $2$}{$1$}{$3$}{$-2$}\\loigiai{…}";
    const got = readSimilar(
      ex(good) +
        ex(good.replace("\\True ", "")) +
        ex(good.replace("{$1$}", "{$3$}")) +
        ex("\\choice{\\True a}{b}{c}{d}") +
        ex("x \\shortans{2}"),
      mcq,
    );
    expect(got).toHaveLength(1);
    expect(got[0]!.body.data).toEqual({
      kind: "mcq",
      options: ["$2$", "$1$", "$3$", "$-2$"],
      correct: 0,
    });
    // no picture to borrow
    expect(got[0]).toMatchObject({ figure: false, body: { media: null } });
    // the verdict must not stay in the statement
    expect(
      readSimilar(ex("x \\choiceTF{\\True $a=0$ Đúng}{b (Sai)}{c}{\\True d}"), tf)[0]!.body.data,
    ).toEqual({
      kind: "tf",
      statements: ["$a=0$", "b", "c", "d"],
      correct: [true, false, false, true],
    });
    expect(readSimilar(ex("x \\shortans[oly]{$−2{,}5$}"), short)[0]!.body.data).toMatchObject({
      answers: ["-2,5"],
    });
    expect(readSimilar(ex("x \\shortans{khoảng 3}"), short)).toEqual([]);
    expect(SIMILAR_SYSTEM).toContain("sin u = sin v");
  });

  it("tells where the second solving disagrees", () => {
    const r = readCheck(
      reply([
        { so: 2, dap_an: "ĐSĐĐ" },
        { so: 1, dap_an: "A" },
        { so: 3, dap_an: "?", ghi_chu: "thiếu dữ kiện" },
      ]),
      [mcq, tf, short, mcq],
    );
    expect(r).toEqual([
      { kind: "same" },
      { kind: "differs", answer: "ĐSĐĐ", note: "" },
      { kind: "differs", answer: "?", note: "thiếu dữ kiện" },
      { kind: "unchecked" },
    ]);
  });
});
