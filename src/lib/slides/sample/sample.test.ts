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
import { SAMPLE_CHAPTERS, loadSamples } from ".";
import { sampleContent, sampleStats } from "./build";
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

describe.each(SAMPLE_CHAPTERS)("$title", ({ id, from, to }) => {
  it("every lesson is complete and every formula can be set", async () => {
    const lessons = await loadSamples(id);
    expect(lessons.map((l) => l.number)).toEqual(
      Array.from({ length: to - from + 1 }, (_, i) => from + i),
    );
    for (const l of lessons) {
      const where = `Bài ${l.number}`;
      const names = l.parts.map((p) => p.title);
      for (const n of ["Khởi động", "Bài tập trọng tâm", "Vận dụng", "Tổng kết"])
        expect(names, where).toContain(n);
      const stats = sampleStats(l);
      expect(stats.games, where).toBeGreaterThanOrEqual(3);
      expect(stats.questions, where).toBeGreaterThanOrEqual(8);
      const content = sampleContent(l, where, "Toán 11", measure);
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
