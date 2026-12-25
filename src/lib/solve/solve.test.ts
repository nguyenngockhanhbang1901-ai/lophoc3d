import { describe, expect, it } from "vitest";
import { fromLatex } from "@/lib/latex/site-text";
import { writeDocx } from "@/lib/latex/docx";
import { wordClipboard } from "./paste";
import { readSolved, solvedBlocks, solvedText } from "./solve";

describe("LaTeX as the site writes it", () => {
  it.each([
    [
      "Giải $\\sin 2x=\\sin\\dfrac{\\pi}{5}$ trên \\(\\mathbb{R}\\).",
      "Giải $\\sin 2x=\\sin\\frac{\\pi}{5}$ trên $\\mathbb{R}$.",
    ],
    [
      "Ta có\n\\[a=b\\]\nSuy ra \\textbf{kết quả} 50\\% hay 60% \\\\ xong",
      "Ta có\n$a=b$\nSuy ra kết quả 50% hay 60%\nxong",
    ],
    ["\\begin{align*}a&=b\\\\&=c\\end{align*}", "$\\begin{aligned}a&=b\\\\&=c\\end{aligned}$"],
    ["\\begin{enumerate}\\item một $x$\\item hai\\end{enumerate}", "a) một $x$\nb) hai"],
    ["**Bước 1.** Đặt\nẩn phụ.\n\nBước 2.", "Bước 1. Đặt ẩn phụ.\nBước 2."],
    ["Vậy \\frac{1}{2} \\Rightarrow đúng", "Vậy $\\frac{1}{2}$ $\\Rightarrow$ đúng"],
    ["thiếu $x+1", "thiếu x+1"],
    ["", ""],
  ])("%s", (tex, want) => expect(fromLatex(tex)).toBe(want));
  it("a table of data becomes one the page and Word can show", () => {
    const t = fromLatex(
      "\\begin{tabular}{|c|c|}\\hline Nhóm & $[0;5)$ \\\\ \\hline Số HS & 5 \\\\ \\hline\\end{tabular}",
    );
    expect(t).toBe(
      "$\\begin{array}{|c|c|}\\hline \\text{Nhóm} & [0;5) \\\\ \\hline \\text{Số HS} & \\text{5} \\\\ \\hline \\end{array}$",
    );
  });
});

describe("Giải bài bằng AI", () => {
  const one =
    "\\begin{bai}\n\\so{2}\n\\de{Giải $x^{2}=4$.}\n\\dang{bậc hai}\n\\loigiai{Ta có $x=2$ hoặc $x=-2$.\n\nVậy hai nghiệm.}\n\\dapan{$x=\\pm 2$}\n\\luuy{}\n\\end{bai}";
  it("reads every exercise, also one that was cut off, also bare words", () => {
    expect(readSolved("```latex\n" + one + "\n```")).toEqual([
      {
        no: 2,
        stem: "Giải $x^{2}=4$.",
        type: "bậc hai",
        solution: "Ta có $x=2$ hoặc $x=-2$.\nVậy hai nghiệm.",
        answer: "$x=\\pm 2$",
        warning: "",
        cut: false,
      },
    ]);
    const cut = readSolved(one + "\\begin{bai}\\so{3}\\de{b}\\loigiai{Đặt $t=x$ rồi");
    expect(cut[1]).toMatchObject({ no: 3, solution: "Đặt $t=x$ rồi", cut: true });
    expect(readSolved("Nghiệm là $2$.")[0]).toMatchObject({ solution: "Nghiệm là $2$." });
    expect(readSolved("")).toEqual([]);
  });
  it("goes to Word with Equation and to the clipboard", () => {
    const r = writeDocx(solvedBlocks("LỜI GIẢI", readSolved(one)));
    expect([r.formulas, r.failed]).toEqual([4, []]);
    expect(solvedText(readSolved(one))).toContain("Đáp án: $x=\\pm 2$");
  });
});

describe("pasting from Word", () => {
  const eq = (omml: string) =>
    `<!--[if gte msEquation 12]><m:oMath>${omml}</m:oMath><![endif]--><![if !msEquation]><span><img src="x.png"></span><![endif]>`;
  it("Equation comes as LaTeX, with or without m:t", () => {
    const html = `<html><head><style>p{}</style></head><body><p class=MsoNormal>Tính ${eq(
      "<m:f><m:num><i style='x'><span lang=EN-US><m:r>1</m:r></span></i></m:num><m:den><m:r><m:rPr><m:sty m:val=p/></m:rPr><m:t>2</m:t></m:r></m:den></m:f>",
    )}&nbsp;.</p><p>Câu <b>hai</b></p></body></html>`;
    expect(wordClipboard(html)).toBe("Tính $\\frac{1}{2}$.\nCâu hai");
  });
  it("without Equation the plain text is used", () => {
    expect(wordClipboard("<p>Tính x</p>")).toBeNull();
    expect(wordClipboard("")).toBeNull();
  });
});
