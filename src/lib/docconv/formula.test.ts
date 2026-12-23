import { describe, expect, it } from "vitest";
import { mathTypeOleToLatex, readCfbStream } from "@/lib/exam/mtef";
import { ommlToLatex } from "@/lib/exam/omml";
import { outline, texToTree } from "./math-tree";
import { mathTypeOle } from "./mtef-write";
import { writeOmml } from "./omml-write";

export const FORMULAS = [
  "\\frac{x^2-1}{x-1}",
  "\\sqrt{b^2-4ac}+\\sqrt[3]{27}",
  "90^\\circ+\\alpha\\le\\beta",
  "\\overrightarrow{AB}\\cdot\\overrightarrow{CD}=0",
  "\\widehat{ABC}=60^\\circ",
  "\\left\\{\\begin{array}{l}x+y=1\\\\ x-y=3\\end{array}\\right.",
  "\\left(\\frac{a}{b}\\right)^2",
  "\\left[0;1\\right)",
  "\\left|x-1\\right|<2",
  "\\sum_{k=1}^{n}k=\\frac{n(n+1)}{2}",
  "\\int_0^1 f(x)dx",
  "\\lim\\limits_{x\\to 0}\\frac{\\sin x}{x}",
  "d\\subset(\\alpha),\\,a\\notin(P)",
  "SA\\perp(ABCD),\\,MN\\ss BC",
  "x=\\frac{\\pi}{6}+k2\\pi,\\,k\\in\\mathbb{Z}",
  "u_{n+1}=u_n^2",
  "\\begin{matrix}1&2\\\\3&4\\end{matrix}",
  "\\text{nếu }x\\ge 0",
  "a_1+a_2+\\cdots+a_n",
  "e^{x^{2}}",
  "\\overline{z}",
  "A\\cap B\\ne\\varnothing",
  "f'(x)=2x",
  "\\log_2 8=3",
  "\\overset{\\frown}{AB}",
  "\\underbrace{a+a}_{n}",
];
const M = "http://schemas.openxmlformats.org/officeDocument/2006/math";
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const readOmml = (xml: string) =>
  ommlToLatex(
    new DOMParser().parseFromString(
      xml.replace("<m:oMath>", `<m:oMath xmlns:m="${M}" xmlns:w="${W}">`),
      "application/xml",
    ).documentElement,
  );
/** Signs one program writes in two ways. */
const same = (s: string) =>
  s
    .replace(/[∙·]/g, "⋅")
    .replace(/′/g, "'")
    .replace(/\s/g, "")
    .replace(/-/g, "−")
    .replace(/∅/g, "⌀")
    .replace(/∥/g, "//")
    .replace(/△/g, "Δ");

describe("a formula goes to the other program and back unchanged", () => {
  for (const tex of FORMULAS) {
    const want = same(outline(texToTree(tex)));
    it(`Equation: ${tex}`, () => {
      expect(same(outline(texToTree(readOmml(writeOmml(texToTree(tex))))))).toBe(want);
    });
    it(`MathType: ${tex}`, () => {
      const back = mathTypeOleToLatex(mathTypeOle(texToTree(tex), 13))!;
      expect(same(outline(texToTree(back))), back).toBe(want);
    });
  }
});
it("makes a compound file whose streams can be read, small and large", () => {
  const big = mathTypeOle(texToTree(Array.from({ length: 900 }, () => "x+1").join("+")));
  expect(readCfbStream(big, "Equation Native")!.length).toBeGreaterThan(4096);
  expect(readCfbStream(big, "\u0003ObjInfo")).toHaveLength(6);
});
