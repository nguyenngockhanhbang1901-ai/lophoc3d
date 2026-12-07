import { describe, expect, it } from "vitest";
import { inlineTex } from "./math-text";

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
