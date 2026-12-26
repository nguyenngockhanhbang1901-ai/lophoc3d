import { describe, expect, it } from "vitest";
import { parseLatex } from "@/lib/latex/parse";
import { brokenFormulas } from "./formulas";
import {
  applyFixes,
  blockText,
  compareWords,
  emptyOptions,
  fitBox,
  joinPages,
  pageList,
  pictureBoxes,
  placePictures,
  readFixes,
  readPage,
} from "./pdfword";

describe("PDF sang Word", () => {
  it("khung hình trong bài thành ảnh cắt", () => {
    const p = readPage("```latex\nCâu 1. \\hinh{100}{200}{300}{400} và \\hinh{1,2,3,4}\n```", 2);
    expect(p.tex).toBe("Câu 1. \\includegraphics{p2-1} và");
    const b = p.boxes.get("p2-1")!;
    expect([b.x, b.y, b.w, b.h].map((v) => Math.round(v * 100))).toEqual([20, 10, 20, 20]);
  });
  it("khung lệch được nới ra vừa khít hình", () => {
    const ink = { w: 400, h: 500, dark: new Uint8Array(400 * 500) };
    for (let y = 100; y < 200; y++) for (let x = 100; x < 220; x++) ink.dark[y * 400 + x] = 1;
    const b = fitBox(ink, { x: 0.27, y: 0.21, w: 0.27, h: 0.2 });
    expect(Math.abs(b.x * 400 - 98)).toBeLessThan(2);
    expect(Math.abs((b.y + b.h) * 500 - 202)).toBeLessThan(2);
  });
  it("hình có trong PDF mà AI bỏ sót được trả lại, trang scan thì không tính", () => {
    const a = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
    const b = { x: 0.6, y: 0.6, w: 0.2, h: 0.2 };
    const pics = pictureBoxes([a, b, { x: 0, y: 0, w: 1, h: 1 }]);
    expect(pics).toHaveLength(2);
    const r = placePictures(new Map([["p1-1", { x: 0.12, y: 0.12, w: 0.2, h: 0.2 }]]), pics);
    expect(r.lost).toEqual([b]);
    expect(r.boxes.get("p1-1")!.x).toBe(0.1);
  });
  it("so chữ với PDF, bỏ qua công thức và phông cũ", () => {
    const layer =
      "Câu 1. Tính giá trị của biểu thức sau đây biết rằng hai đường thẳng song song với nhau";
    const copy = (s: string) => blockText(parseLatex(s, {}).blocks);
    const d = compareWords(
      layer,
      copy(
        "Câu 1. Tính giá trị của biểu thức $abc$ sau đây biết rằng hai đường thằng song song với nhau",
      ),
    );
    expect(d).toEqual({ extra: ["thằng"], missing: ["thẳng"] });
    expect(
      compareWords("C©u hái tr¾c nghiÖm kh¸ch quan mét hai ba bèn n¨m s¸u b¶y", layer),
    ).toBeNull();
  });
  it("chỉ tự sửa chỗ chắc chắn", () => {
    const tex = "Rút gọn $\\sqrt{3}$ ta được. Mổi câu một điểm.";
    const fixes = readFixes(
      "### SAI\n$\\sqrt{3}$\n### DUNG\n$\\sqrt{8}$\n### HET\n### SAI\nMổi câu\n### DUNG\nMỗi bài\n### HET\n### SAI\nkhông có\n### DUNG\nx\n### HET",
    );
    const r = applyFixes(tex, fixes, true, "Rút gọn ta được Mỗi câu một điểm");
    expect(r.tex).toContain("\\sqrt{8}");
    expect(r.tex).toContain("Mổi câu");
    expect(r.fixes.map((f) => f.done)).toEqual([true, false]);
    expect(applyFixes(tex, fixes, false, null).tex).toBe(tex);
    // a correction that breaks a formula is not taken
    expect(applyFixes("$a$ b", [{ from: "$a$", to: "$a" }], true, null).tex).toBe("$a$ b");
  });
  it("công thức hỏng, phương án trống, câu qua trang, chọn trang", () => {
    expect(brokenFormulas(parseLatex("$x^2$ và $\\frac{1}$", {}).blocks)).toHaveLength(1);
    expect(emptyOptions(parseLatex("\\choice{1}{}{$x$}{4}", {}).blocks)).toBe(1);
    expect(joinPages(["Tính giá trị", "của biểu thức."])).toBe("Tính giá trị của biểu thức.");
    expect(joinPages(["Hết câu.", "Câu 2."])).toBe("Hết câu.\n\nCâu 2.");
    expect(joinPages(["ý đầu", "b) ý sau"])).toBe("ý đầu\n\nb) ý sau");
    expect(pageList("1-3, 9, 5", 6)).toEqual([1, 2, 3, 5]);
  });
});
