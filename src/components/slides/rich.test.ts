import { describe, expect, it } from "vitest";
import { bulletLabels, numberLabel, richHtml } from "./rich";
import type { Paragraph } from "@/lib/slides/types";

describe("rich text markup", () => {
  it("numbers lists per level and restarts after other paragraphs", () => {
    const p: Paragraph[] = [
      { runs: [{ t: "a" }], bullet: { num: "1." } },
      { runs: [{ t: "b" }], bullet: { num: "a)" }, level: 1 },
      { runs: [{ t: "c" }], bullet: { num: "a)" }, level: 1 },
      { runs: [{ t: "d" }], bullet: { num: "1." } },
      { runs: [{ t: "e" }], bullet: { num: "a)" }, level: 1 },
      { runs: [{ t: "f" }] },
      { runs: [{ t: "g" }], bullet: { num: "I.", start: 3 } },
      { runs: [{ t: "h" }], bullet: { char: "•" } },
    ];
    expect(bulletLabels(p)).toEqual(["1.", "a)", "b)", "2.", "a)", "", "III.", "•"]);
    expect(numberLabel("i.", 14)).toBe("xiv.");
    expect(numberLabel("A.", 28)).toBe("AB.");
  });
  it("escapes the lesson's text and font names, and hides paragraphs not yet shown", () => {
    const html = richHtml(
      [
        { runs: [{ t: "<b>x</b>", font: "Arial'><script>", color: "#ff0000", size: 32 }] },
        { runs: [{ t: "hai" }] },
      ],
      1,
      1,
    );
    expect(html).not.toContain("<b>x</b>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("font-size:2.5cqw");
    expect(html.match(/data-hidden="true"/g)).toHaveLength(1);
  });
  it("typesets formulas inside runs", () => {
    expect(richHtml([{ runs: [{ t: "Ta có $x^2$" }] }])).toContain("katex");
  });
});
