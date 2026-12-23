import { expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { readDocx } from "@/lib/exam/docx-reader";
import { lessonFromWord } from "./from-word";
import { allSlides, slideContentCheck } from "./model";

const W =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const p = (t: string, o: { style?: string; bold?: boolean; more?: string } = {}) =>
  `<w:p>${o.style ? `<w:pPr><w:pStyle w:val="${o.style}"/></w:pPr>` : ""}<w:r>${o.bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t>${t}</w:t></w:r>${o.more ?? ""}</w:p>`;
const docx = (body: string) =>
  zipSync({
    "word/document.xml": strToU8(`<w:document ${W}><w:body>${body}</w:body></w:document>`),
    "word/styles.xml": strToU8(
      `<w:styles ${W}><w:style w:styleId="u1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="u2"><w:name w:val="heading 2"/></w:style></w:styles>`,
    ),
    "word/_rels/document.xml.rels": strToU8(
      '<Relationships><Relationship Id="r1" Target="media/a.png"/></Relationships>',
    ),
    "word/media/a.png": new Uint8Array([1]),
  });
const measure = (e: { text: string }) =>
  e.text.split("\n").reduce((n, l) => n + 6 * Math.ceil(l.length / 60), 0);
const read = (body: string) => lessonFromWord(readDocx(docx(body)), "Giáo án.docx", measure);

it("turns headings into activities and slides, keeps equations and pictures", () => {
  const eq = "<m:oMath><m:r><m:t>x+1</m:t></m:r></m:oMath>";
  const pic = '<w:r><w:drawing><a:blip r:embed="r1"/></w:drawing></w:r>';
  const l = read(
    p("Bài 17: Hàm số liên tục", { bold: true }) +
      p("Khởi động", { style: "u1" }) +
      p("Câu hỏi mở đầu.") +
      p("Hoạt động 2: Hình thành kiến thức", { bold: true }) +
      p("1. Hàm số liên tục tại một điểm", { style: "u2" }) +
      p("Cho hàm số ", { more: eq }) +
      p("Dòng hai") +
      p("Ví dụ 1.", { bold: true }) +
      p("Xem hình", { more: pic }),
  );
  expect(l.title).toBe("Bài 17: Hàm số liên tục");
  expect(l.content.activities.map((a) => a.title)).toEqual([
    "Khởi động",
    "Hoạt động 2: Hình thành kiến thức",
  ]);
  const titles = allSlides(l.content).map((s) => s.elements.find((e) => e.type === "title")?.text);
  expect(titles).toEqual([
    "Bài 17: Hàm số liên tục",
    "Khởi động",
    "Hoạt động 2: Hình thành kiến thức",
    "1. Hàm số liên tục tại một điểm",
    "Ví dụ 1.",
  ]);
  const body = allSlides(l.content)[3]!.elements.find((e) => e.type === "text")!;
  expect(body.text).toMatch(/^Cho hàm số \$x\+1\$\nDòng hai$/);
  expect(allSlides(l.content)[4]!.elements.find((e) => e.type === "image")!.src).toBe(
    "word:word/media/a.png",
  );
  expect(l.pictures).toEqual(["word/media/a.png"]);
  expect(slideContentCheck(l.content)).toBe(true);
});
it("runs long text on to more slides without losing a line", () => {
  const l = read(
    p("Lý thuyết", { style: "u2" }) +
      Array.from({ length: 30 }, (_, i) => p(`Dòng ${i + 1}`)).join(""),
  );
  const s = allSlides(l.content).slice(1);
  expect(s.length).toBeGreaterThan(2);
  expect(
    s.flatMap((x) => x.elements.find((e) => e.type === "text")!.text.split("\n")),
  ).toHaveLength(30);
  expect(s[1]!.elements[0]!.text).toBe("Lý thuyết (tiếp)");
  expect(() => read("")).toThrow("không có nội dung");
});
