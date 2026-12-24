// Whole Word files both ways: only the formulas may change.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { convertDocx, type Asked } from "./convert";

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const t = (s: string, pr = "") =>
  `<w:r>${pr && `<w:rPr>${pr}</w:rPr>`}<w:t xml:space="preserve">${s}</w:t></w:r>`;
const math = (s: string) => `<m:oMath><m:r><m:t>${s}</m:t></m:r></m:oMath>`;
const p = (s: string) => `<w:p>${s}</w:p>`;
function docx(body: string, header = ""): Uint8Array {
  return zipSync({
    "[Content_Types].xml": strToU8(
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    ),
    "word/document.xml": strToU8(`${HEAD}<w:document ${NS}><w:body>${body}</w:body></w:document>`),
    ...(header && { "word/header1.xml": strToU8(`${HEAD}<w:hdr ${NS}>${header}</w:hdr>`) }),
  });
}
const draw = async (list: Asked[]) =>
  list.map(() => ({ png: new Uint8Array([137, 80, 78, 71]), w: 30, h: 14, down: 4 }));
const xml = (f: Uint8Array, name = "word/document.xml") => strFromU8(unzipSync(f)[name]!);
const words = (s: string) => [...s.matchAll(/<w:t[ >][^<]*/g)].map((m) => m[0]).join("");
const go = (f: Uint8Array, to: "equation" | "mathtype", latex = true) =>
  convertDocx(f, to, { latex, draw, onProgress: () => undefined });

describe("converting the formulas of a Word file", () => {
  it("turns equations into MathType objects and back", async () => {
    const src = docx(
      p(t("Cho ") + math("x+1") + t(" và ") + math("y")) +
        p(`<m:oMathPara>${math("z=2")}</m:oMathPara>`),
      p(t("Đề ") + math("n")),
    );
    const a = await go(src, "mathtype");
    expect([a.equation, a.failed]).toEqual([4, 0]);
    const files = Object.keys(unzipSync(a.file));
    expect(files.filter((f) => /embeddings\/.+\.bin$/.test(f))).toHaveLength(4);
    expect(xml(a.file)).not.toContain("<m:oMath");
    expect(xml(a.file)).toContain('w:val="center"');
    expect(xml(a.file, "[Content_Types].xml")).toContain('Extension="bin"');
    // every object finds its file
    for (const part of ["document", "header1"]) {
      const rels = xml(a.file, `word/_rels/${part}.xml.rels`);
      for (const [, id] of xml(a.file, `word/${part}.xml`).matchAll(/r:id="([^"]+)"/g)) {
        const target = rels
          .match(new RegExp(`<[^>]*Id="${id}"[^>]*>`))![0]
          .match(/Target="([^"]+)"/)![1];
        expect(files).toContain(`word/${target}`);
      }
    }
    const b = await go(a.file, "equation");
    expect([b.mathtype, b.failed]).toEqual([4, 0]);
    expect(xml(b.file).match(/<m:oMath>/g)).toHaveLength(3);
    expect(words(xml(b.file))).toBe(words(xml(src)));
  });

  it("reads typed formulas, also over several runs, and leaves money alone", async () => {
    const src = docx(
      p(t("Hàm $y=\\frac{1}") + t("{x}$ tại ", "<w:b/>") + t("\\(x=2\\). Giá 5$ và 7$.")),
    );
    const r = await go(src, "equation");
    expect(r.latex).toBe(2);
    expect(xml(r.file)).toContain("<m:f>");
    expect(xml(r.file)).toContain("Giá 5$ và 7$.");
    expect((await go(src, "equation", false)).latex).toBe(0);
  });

  it("converts a real MathType file and leaves the broken formula in it as it was", async () => {
    const src = new Uint8Array(
      readFileSync(join(__dirname, "../exam/__fixtures__/de-mathtype.docx")),
    );
    const r = await go(src, "equation");
    expect([r.mathtype, r.failed]).toEqual([6, 1]);
    expect(xml(r.file).match(/<w:object/g)).toHaveLength(1);
  });

  it("refuses something that is not a Word file", async () => {
    await expect(go(strToU8("không phải"), "equation")).rejects.toThrow();
  });
});

describe("the unknown x", () => {
  it("stays a small x in the MathType object, however Word kept it", async () => {
    for (const x of ["x", "𝑥", "𝒙", "х", "ｘ"]) {
      const r = await go(docx(p(math(x))), "mathtype");
      const { mathTypeOleToLatex } = await import("@/lib/exam/mtef");
      expect(mathTypeOleToLatex(unzipSync(r.file)["word/embeddings/oleObject1.bin"]!)).toBe("x");
    }
  });
});
