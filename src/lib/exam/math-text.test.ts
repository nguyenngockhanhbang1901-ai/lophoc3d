import { describe, expect, it } from "vitest";
import { inlineTex, fitPercent, mathLines, withPunctuation } from "./math-text";

describe("inlineTex", () => {
  it("sets a limit, sum or integral in display style, leaves the rest", () => {
    expect(inlineTex("\\lim_{n\\to +\\infty} \\frac{1}{n}")).toBe(
      "\\displaystyle \\lim_{n\\to +\\infty} \\frac{1}{n}",
    );
    expect(inlineTex("\\sum_{k=1}^n k")).toMatch(/^\\displaystyle /);
    expect(inlineTex("\\frac{1}{2}")).toBe("\\frac{1}{2}");
    expect(inlineTex("\\limits")).toBe("\\limits");
    expect(inlineTex("\\displaystyle \\lim x")).toBe("\\displaystyle \\lim x");
  });
});

describe("formulas on a narrow screen", () => {
  it("keeps brackets and punctuation with the formula, losing nothing", () => {
    const line = withPunctuation(mathLines("Góc ($\\alpha$), số $5$. Hết")[0]!);
    expect(line).toEqual([
      { type: "text", value: "Góc " },
      { type: "inline", tex: "\\alpha", before: "(", after: ")," },
      { type: "text", value: " số " },
      { type: "inline", tex: "5", after: "." },
      { type: "text", value: " Hết" },
    ]);
  });

  it("sets a formula smaller only when it is wider than the line", () => {
    expect(fitPercent(200, 280)).toBe(100);
    expect(fitPercent(350, 280)).toBe(78);
    expect(fitPercent(9000, 280)).toBe(50);
    expect(fitPercent(200, 0)).toBe(100);
  });
});
