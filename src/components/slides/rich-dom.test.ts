import { describe, expect, it } from "vitest";
import { editableHtml, isPlain, readEditable, toHex } from "./rich-dom";
import type { Paragraph } from "@/lib/slides/types";

const paras: Paragraph[] = [
  {
    align: "center",
    runs: [
      { t: "Định ", b: true, color: "#ff0000", size: 32 },
      { t: "nghĩa", i: true, u: true },
      { t: "2", va: "sup" },
    ],
  },
  {
    bullet: { char: "•", color: "#2563eb" },
    level: 1,
    runs: [{ t: "Ý $x^2$", hl: "#fef08a", font: "Times New Roman" }],
  },
  { bullet: { num: "a)", start: 2 }, runs: [{ t: "Đánh số" }] },
  { runs: [] },
];

function area(html: string) {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el;
}

describe("the Định dạng chữ editing area", () => {
  it("reads back exactly what it was given", () => {
    expect(readEditable(area(editableHtml(paras)))).toEqual(paras);
  });
  it("reads what the browser's own commands make", () => {
    const got = readEditable(
      area(
        '<div data-align="right"><b>Đậm</b> <span style="font-weight: normal">thường</span> <font color="#00ff00">xanh</font> <strike>bỏ</strike><sub>2</sub></div>text lẻ<br>',
      ),
    );
    expect(got[0]).toEqual({
      align: "right",
      runs: [
        { t: "Đậm", b: true },
        { t: " " },
        { t: "thường", b: false },
        { t: " " },
        { t: "xanh", color: "#00ff00" },
        { t: " " },
        { t: "bỏ", s: true },
        { t: "2", va: "sub" },
      ],
    });
    expect(got[1]).toEqual({ runs: [{ t: "text lẻ" }] });
  });
  it("tells plain text from formatted text and reads colours", () => {
    expect(isPlain([{ runs: [{ t: "a" }] }, { runs: [] }])).toBe(true);
    expect(isPlain(paras)).toBe(false);
    expect(toHex("rgb(255, 0, 16)")).toBe("#ff0010");
    expect(toHex("#AbC")).toBe("#aabbcc");
    expect(toHex("rgba(0, 0, 0, 0)")).toBeUndefined();
  });
});
