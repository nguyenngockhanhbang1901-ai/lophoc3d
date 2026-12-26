import katex from "katex";
import { describe, expect, it } from "vitest";
import { katexReady } from "@/lib/katex-text";
import { shortAnswerMatches } from "@/lib/exam/grading";
import { solidFigure } from "@/lib/solids/catalog";
import { applyExtras } from "@/lib/solids/extras";
import { gameIssues, stripGames } from "../game";
import { parseFormula } from "../graph";
import { isKnownModel, SOLID_PREFIX } from "../model-library";
import { slideContentSchema } from "../types";
import { SAMPLE_CHAPTERS, loadSamples, sampleAbout } from ".";
import { applyTheme, THEMES } from "../theme";
import { ART_NAMES, art } from "./art";
import { sampleContent, sampleStats } from "./build";
import { LOOKS, lookAt, topicOf } from "./design";
import { drawFigure, readFigure } from "./figure";
import { readSamples } from "./read";

const measure = () => 10;
const check = (text: string) => {
  const parts = text.split("$");
  expect(parts.length % 2, text).toBe(1);
  parts.forEach((tex, i) => {
    if (!(i % 2)) return expect(/\\[a-z]|[_^]/i.test(tex), text).toBe(false);
    expect(
      () =>
        katex.renderToString(katexReady(tex), {
          throwOnError: true,
          strict: false,
          macros: { "\\ss": "\\mathrel{/\\mkern-5mu/}" },
        }),
      text,
    ).not.toThrow();
  });
};

describe.each(SAMPLE_CHAPTERS)("Toán $grade $title", (chapter) => {
  const { id, grade, from, to } = chapter;
  it("every lesson is complete and every formula can be set", async () => {
    const lessons = await loadSamples(id);
    expect(lessons.map((l) => l.number)).toEqual(
      Array.from({ length: to - from + 1 }, (_, i) => from + i),
    );
    for (const l of lessons) {
      const where = `Toán ${grade} Bài ${l.number}`;
      const names = l.parts.map((p) => p.title);
      expect(
        l.parts.flatMap((p) => p.slides).filter((s) => s.title.startsWith("HĐ")).length,
        where,
      ).toBeGreaterThanOrEqual(2);
      for (const n of ["Khởi động", "Bài tập trọng tâm", "Vận dụng", "Tổng kết"])
        expect(names, where).toContain(n);
      const stats = sampleStats(l);
      expect(stats.games, where).toBeGreaterThanOrEqual(3);
      expect(stats.questions, where).toBeGreaterThanOrEqual(8);
      const content = sampleContent(l, sampleAbout(chapter, l.number), measure);
      expect(slideContentSchema.safeParse(content).success, where).toBe(true);
      expect(JSON.stringify(stripGames(content))).not.toContain('"correct"');
      for (const s of content.activities.flatMap((a) => a.slides)) {
        for (const e of s.elements) {
          if (e.aligned)
            e.text.split("\n").forEach((line) => {
              if (line.includes("$")) check(line.replace(/^.* \/\/ /, ""));
            });
          else if (e.type === "text" || e.type === "title") check(e.text);
          e.table?.rows.forEach((r) => r.cells.forEach((c) => check(c.text)));
          if (e.type === "model3d") {
            expect(isKnownModel(e.modelId), `${where} ${e.modelId}`).toBe(true);
            if (e.solid)
              expect(
                applyExtras(solidFigure(e.modelId!.slice(SOLID_PREFIX.length))!, e.solid).errors,
              ).toEqual([]);
          }
          e.graph?.fns.forEach((f) => expect(parseFormula(f.expr).ok, f.expr).toBe(true));
        }
        if (!s.game) continue;
        expect(gameIssues(s.game), where).toEqual([]);
        for (const q of s.game.questions) {
          [q.stem, q.explanation].forEach(check);
          expect(q.explanation, q.stem).not.toBe("");
          if (q.data.kind === "mcq") {
            q.data.options.forEach(check);
            expect(new Set(q.data.options).size, q.stem).toBe(4);
          }
          if (q.data.kind === "tf") {
            q.data.statements.forEach(check);
            expect(new Set(q.data.correct).size, q.stem).toBe(2);
          }
          if (q.data.kind === "short")
            expect(shortAnswerMatches(q.data, q.data.answers[0]!), q.stem).toBe(true);
        }
      }
    }
  });
});

it("gives every lesson a design of its own, neighbours never the same ground", () => {
  const looks = SAMPLE_CHAPTERS.flatMap((c) =>
    c.lessons.map((_, i) => lookAt(sampleAbout(c, c.from + i).place)),
  );
  expect(new Set(looks.map((l) => l.id)).size).toBe(79);
  looks.forEach((l, i) => expect(looks[i + 1]?.name, l.id).not.toBe(l.name));
  for (const c of SAMPLE_CHAPTERS)
    c.lessons.forEach((_, i) => expect(topicOf(c.id, i)).toHaveLength(2));
  for (const src of [...ART_NAMES.map(art), ...LOOKS.map((l) => l.bg.image!)]) {
    expect(src).toMatch(/^data:image\/svg\+xml,[^"\\<>#]+$/);
    const svg = decodeURIComponent(src.slice(src.indexOf(",") + 1));
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(doc.querySelector("parsererror"), svg.slice(0, 200)).toBeNull();
  }
});

it("wraps a lesson as the teacher does: greeting, name, contents, sections, homework, thanks", async () => {
  const chapter = SAMPLE_CHAPTERS.find((c) => c.id === "11-4")!;
  const lesson = (await loadSamples("11-4"))[2]!;
  const content = sampleContent(lesson, sampleAbout(chapter, 12), measure);
  expect(content.theme?.id).toBe("mau-goc-hoc-tap-bien");
  const slides = content.activities.flatMap((a) => a.slides);
  const said = (i: number) =>
    slides
      .at(i)!
      .elements.map((e) => e.text)
      .join(" ");
  expect(sampleStats(lesson).slides).toBe(slides.length);
  expect(said(0)).toContain("CHÀO MỪNG");
  expect(said(1)).toContain("ĐƯỜNG THẲNG VÀ MẶT PHẲNG SONG SONG");
  expect(said(3)).toContain("Nội dung bài học");
  expect(said(-2)).toContain("Đọc trước Bài 13: Hai mặt phẳng song song");
  expect(said(-1)).toContain("CẢM ƠN");
  expect(slides.some((s) => s.elements.filter((e) => e.type === "model3d").length === 3)).toBe(
    true,
  );
  // a dark "Bộ màu" of the editor darkens the sheets too, so light words stay readable
  const dark = applyTheme(
    content,
    THEMES.find((t) => t.id === "bang-den")!,
  );
  const papers = dark.activities
    .flatMap((a) => a.slides.flatMap((s) => s.elements))
    .filter((e) => e.slot === "giay");
  expect(papers.length).toBeGreaterThan(10);
  expect(new Set(papers.map((e) => e.fill))).toEqual(new Set(["#0f2720"]));
});

it("draws a plane figure as ordinary elements inside its box, one unit as long both ways", () => {
  const box = { x: 50, y: 20, w: 40, h: 70 };
  const parts = drawFigure(
    readFigure(
      "-2 4 -2 4 truc ; A 0 0 b ; B 3 0 t ; C 0 3 - ; doan A B do ; doan A C dut ; vt B C ; nua 1 1 3 la ; tron A 2 ; ham x^2 ; hypebol 1 1",
    ),
    box,
  );
  for (const p of parts) {
    if (p.type === "text") continue;
    expect(p.x).toBeGreaterThanOrEqual(box.x - 0.5);
    expect(p.x + p.w).toBeLessThanOrEqual(box.x + box.w + 0.5);
    expect(p.y + p.h).toBeLessThanOrEqual(box.y + box.h + 0.6);
  }
  const ab = parts.find((p) => p.stroke === "#dc2626")!;
  const ac = parts.find((p) => p.dash)!;
  expect(ab.w * 12.8).toBeCloseTo(ac.h * 7.2, 0);
  expect(() => readFigure("1 2 3")).toThrow("sai khung");
  expect(() => drawFigure(readFigure("0 1 0 1 ; doan A B"), box)).toThrow("chưa có điểm A");
});

it("reads variation and sign tables, and says when they do not fit", () => {
  const table = (t: string) =>
    readSamples(`=== 1\n# A\n## B\n@bbt ${t}`)[0]!.parts[0]!.slides[0]!.blocks[0]!.vartable;
  expect(table("-oo | 1 | +oo ; y' : - || + ; y : 0 | -oo / +oo | 0")).toEqual({
    xs: ["-oo", "1", "+oo"],
    rows: [{ label: "y'", signs: ["-", "+"], marks: ["", "||", ""] }],
    fn: { label: "y", values: [{ v: "0" }, { v: "-oo", r: "+oo" }, { v: "0" }] },
  });
  expect(table("0 | 2 ; y' : || +")!.rows[0]).toMatchObject({ signs: ["+"], marks: ["||", ""] });
  expect(() => table("-oo | 1 | +oo ; y' : -")).toThrow("bảng dấu lệch");
});

it("says where a lesson is written wrongly", () => {
  const head = "=== 1\n# A\n## B\n@bai nhom 60 T\n";
  expect(() => readSamples(`${head}? Hỏi\nA. 1\n*B. 2`)).toThrow("Câu hỏi viết chưa đủ");
  expect(() => readSamples(`${head}? Hỏi\nB. 1`)).toThrow("sai thứ tự");
  expect(() => readSamples("=== 1\n# A\n## B\n@bang a | b ; c")).toThrow("bảng lệch cột");
  const [l] = readSamples(`${head}Đề chung\n? Hỏi\n= 3,5 ~0.05\n! vì\n% 1==1`);
  expect(l!.parts[0]!.slides[0]!).toMatchObject({
    blocks: [{ kind: "text", lines: ["Đề chung"] }],
    game: { grouping: "team", questions: [{ data: { answers: ["3,5"], tolerance: 0.05 } }] },
  });
});
