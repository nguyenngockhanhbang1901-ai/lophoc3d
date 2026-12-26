import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { checkMix, codeList, keyTable, makePlans, writeMix, type MixOptions } from "./mix";
import { questionsOf, readPaper } from "./paper";

const load = (f: string) =>
  readPaper(new Uint8Array(readFileSync(`src/lib/exam/__fixtures__/${f}.docx`)));
const ALL: MixOptions = {
  questions: true,
  options: true,
  statements: true,
  stay: new Set(),
  keep: new Set(),
};
const CODES = ["101", "102", "103", "104"];

describe("trộn đề", () => {
  it.each([
    "de-mau",
    "de-mathtype",
    "de-co-huong-dan-giai",
    "de-du-bon-dang",
    "de-danh-so-tu-dong",
  ])("%s: mỗi mã đủ câu, đúng đáp án, bản học sinh không lộ đáp án", (f) => {
    const paper = load(f);
    for (const p of makePlans(paper, CODES, ALL))
      expect(checkMix(paper, p, writeMix(paper, [p], false), writeMix(paper, [p], true))).toEqual(
        [],
      );
  });

  it("nhận đủ bốn dạng, đáp án và câu không được đảo", () => {
    const paper = load("de-du-bon-dang");
    const q = questionsOf(paper);
    expect(q.map((x) => x.kind).join()).toBe(
      "mcq,mcq,mcq,mcq,mcq,mcq,mcq,tf,tf,short,short,short,essay,essay",
    );
    expect(q.slice(0, 7).map((x) => x.correct)).toEqual([0, null, 0, 0, 0, 1, 1]);
    expect(q[8]!.truths).toEqual([true, true, false, false]);
    expect(q.slice(9, 12).map((x) => x.answer)).toEqual(["55", "106", "11"]);
    // "Cả A và B đều đúng", "Từ ý a) suy ra…"
    expect([q[6]!.locked !== "", q[8]!.locked !== "", q[0]!.locked]).toEqual([true, true, ""]);
    // pictures above their letters
    expect(q[1]!.options.every((o) => o.text === "[hình]")).toBe(true);
    // "Giải các phương trình" is not a solution
    expect(q[12]!.solution).toBeNull();
    expect(q[13]!.solution).not.toBeNull();
  });

  it("bản học sinh không còn đỏ, gạch chân, đáp án hay lời giải", () => {
    const paper = load("de-du-bon-dang");
    const [plan] = makePlans(paper, ["205"], ALL);
    const s = strFromU8(unzipSync(writeMix(paper, [plan!], false))["word/document.xml"]!);
    expect(s).not.toMatch(/FF0000|<w:u |Đáp án|Lời giải| mix=/);
    expect(s).toContain("205");
  });

  it("câu chung dữ kiện đi liền nhau và số câu ở lời dẫn đổi theo", () => {
    const paper = load("de-du-bon-dang");
    for (const p of makePlans(paper, CODES, ALL)) {
      const text = strFromU8(unzipSync(writeMix(paper, [p], false))["word/document.xml"]!).replace(
        /<[^>]+>/g,
        "",
      );
      const m = /từ câu (\d) đến câu (\d):/.exec(text)!;
      expect(Number(m[2])).toBe(Number(m[1]) + 1);
      expect(text).toMatch(new RegExp(`Câu ${m[1]}\\. Cỡ mẫu là`));
      expect(text).toMatch(new RegExp(`Câu ${m[2]}\\. Nhóm chứa mốt`));
    }
  });

  it("câu giữ nguyên chỗ và phương án giữ nguyên thứ tự", () => {
    const paper = load("de-danh-so-tu-dong");
    const ids = questionsOf(paper).map((q) => q.id);
    const o = { ...ALL, stay: new Set([ids[2]!]), keep: new Set([ids[0]!]) };
    for (const p of makePlans(paper, CODES, o)) {
      expect(p.parts[0]![2]!.questions[0]!.id).toBe(ids[2]);
      expect(p.order.get(ids[0]!)).toEqual([0, 1, 2, 3]);
    }
  });

  it("các mã không trùng nhau, đáp án rải đều", () => {
    const paper = load("de-danh-so-tu-dong");
    const rows = keyTable(paper, makePlans(paper, CODES, ALL));
    const columns = CODES.map((_, i) => rows.map((r) => r.keys[i]).join(""));
    expect(new Set(columns).size).toBe(4);
    for (const c of columns)
      for (const l of "ABCD") expect(c.split(l).length - 1).toBeLessThanOrEqual(2);
  });

  it("nhiều mã trong một file: mỗi mã đánh số trang lại từ đầu", () => {
    const paper = load("de-mathtype");
    const files = unzipSync(writeMix(paper, makePlans(paper, CODES, ALL), false));
    const s = strFromU8(files["word/document.xml"]!);
    expect(s.match(/<w:pgNumType w:start="1"/g)).toHaveLength(4);
    const shapes = [...s.matchAll(/ShapeID="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(shapes).size).toBe(shapes.length);
    for (const c of CODES) expect(s).toContain(`Mã đề: ${c}`);
  });

  it("tên mã đề", () => {
    expect(codeList("101", 3)).toEqual(["101", "102", "103"]);
    expect(codeList("0099", 2)).toEqual(["0099", "0100"]);
    expect(codeList("132, 209, 357", 9)).toEqual(["132", "209", "357"]);
    expect(codeList("A", 2)).toEqual(["A1", "A2"]);
  });
});
