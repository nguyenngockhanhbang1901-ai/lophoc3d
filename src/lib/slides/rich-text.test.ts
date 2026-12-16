import { describe, expect, it } from "vitest";
import { richToText, richWithText, withoutRunFormat } from "./rich-text";
import type { Paragraph } from "./types";

const paras: Paragraph[] = [
  { runs: [{ t: "Định ", b: true, color: "#ff0000" }, { t: "nghĩa" }], align: "center" },
  { runs: [{ t: "Ý một", size: 28 }], bullet: { char: "•" }, level: 1 },
];

describe("rich text and typed text", () => {
  it("joins paragraphs with new lines", () => {
    expect(richToText(paras)).toBe("Định nghĩa\nÝ một");
  });
  it("keeps unchanged lines whole and the look of changed ones", () => {
    const next = richWithText(paras, "Định nghĩa\nÝ hai\nÝ ba");
    expect(next[0]).toBe(paras[0]);
    expect(next[1]).toEqual({ runs: [{ t: "Ý hai", size: 28 }], bullet: { char: "•" }, level: 1 });
    expect(next[2]).toEqual({ runs: [{ t: "Ý ba", size: 28 }], bullet: { char: "•" }, level: 1 });
    expect(richWithText(paras, "Mới")).toEqual([
      { runs: [{ t: "Mới", b: true, color: "#ff0000" }], align: "center" },
    ]);
  });
});

describe("box formats over run formats", () => {
  it("drops the same format from every run", () => {
    expect(withoutRunFormat(paras, ["b", "size"])[0]!.runs[0]).toEqual({
      t: "Định ",
      color: "#ff0000",
    });
    expect(withoutRunFormat(paras, ["size"])[1]!.runs[0]).toEqual({ t: "Ý một" });
  });
});
