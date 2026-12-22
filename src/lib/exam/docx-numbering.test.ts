import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readDocx } from "./docx-reader";
import { splitQuestions } from "./word-import";

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

/** A paragraph that Word numbers itself (the letters are not in its text). */
const listP = (numId: number, text: string, marked = false) =>
  `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>` +
  `<w:r>${marked ? '<w:rPr><w:u w:val="single"/></w:rPr>' : ""}<w:t>${text}</w:t></w:r></w:p>`;
const plainP = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;

const numbering = `<w:numbering ${NS}>
<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1)"/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Câu %1."/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>
<w:num w:numId="3"><w:abstractNumId w:val="1"/></w:num>
<w:num w:numId="4"><w:abstractNumId w:val="2"/></w:num>
</w:numbering>`;

function docx(body: string, withNumbering = true): Uint8Array {
  return zipSync({
    "word/document.xml": strToU8(`<w:document ${NS}><w:body>${body}</w:body></w:document>`),
    ...(withNumbering ? { "word/numbering.xml": strToU8(numbering) } : {}),
  });
}

const text = (p: ReturnType<typeof readDocx>["paragraphs"][number]) =>
  p.map((t) => (t.kind === "text" ? t.text : "")).join("");

describe("Word's automatic list labels", () => {
  it("puts a) b) c) d) in front of numbered statements, restarting for each question", () => {
    const body =
      plainP("PHẦN II. Câu trắc nghiệm đúng sai.") +
      plainP("Câu 1. Cho hàm số.") +
      listP(1, "Ý một") +
      listP(1, "Ý hai", true) +
      listP(1, "Ý ba") +
      listP(1, "Ý bốn", true) +
      plainP("Câu 2. Xét các dãy số.") +
      listP(2, "Ý một", true) +
      listP(2, "Ý hai") +
      listP(2, "Ý ba") +
      listP(2, "Ý bốn");
    const doc = readDocx(docx(body));
    expect(doc.paragraphs.map(text).slice(2, 6)).toEqual([
      "a) Ý một",
      "b) Ý hai",
      "c) Ý ba",
      "d) Ý bốn",
    ]);
    expect(text(doc.paragraphs[7]!)).toBe("a) Ý một");
    const qs = splitQuestions(doc.paragraphs);
    expect(qs.map((q) => q.body.data.kind)).toEqual(["tf", "tf"]);
    expect(qs.map((q) => q.issues)).toEqual([[], []]);
    expect(qs[0]!.body.data).toMatchObject({ correct: [false, true, false, true] });
    expect(qs[1]!.body.data).toMatchObject({ correct: [true, false, false, false] });
  });

  it("numbers the questions themselves, skips bullets and works without a numbering part", () => {
    const body =
      listP(3, "Hai cộng hai bằng mấy?") +
      plainP("A. 3\tB. 4\tC. 5\tD. 6") +
      listP(3, "Ba cộng ba?") +
      listP(4, "một chấm tròn");
    const paras = readDocx(docx(body)).paragraphs.map(text);
    expect(paras[0]).toBe("Câu 1. Hai cộng hai bằng mấy?");
    expect(paras[2]).toBe("Câu 2. Ba cộng ba?");
    expect(paras[3]).toBe("một chấm tròn");
    expect(readDocx(docx(body, false)).paragraphs.map(text)[0]).toBe("Hai cộng hai bằng mấy?");
  });
});
