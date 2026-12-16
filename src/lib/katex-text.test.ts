import { describe, expect, it } from "vitest";
import katex from "katex";
import { katexReady } from "./katex-text";

describe("Vietnamese words in formulas", () => {
  it("writes letters outside ASCII inside \\text as \\char, leaving the maths alone", () => {
    expect(katexReady("2\\ \\text{nếu}\\ x\\ne 1")).toBe('2\\ \\text{n{\\char"1EBF}u}\\ x\\ne 1');
    expect(katexReady("\\alpha + \\text{với {mọi}} x")).toBe(
      '\\alpha + \\text{v{\\char"1EDB}i {m{\\char"1ECD}i}} x',
    );
    expect(katexReady("x^2 + y")).toBe("x^2 + y");
    expect(katexReady("α + β")).toBe("α + β");
  });
  it("so KaTeX shows the real letter, not stacked accents", () => {
    const html = katex.renderToString(katexReady("\\text{nếu}"), { strict: false });
    expect(html).not.toContain("katex-accent");
    expect(html).toContain("ế");
  });
});
