// "Kho bài giảng mẫu": how a sample lesson is written down (book/<grade>c<chapter>.txt), read into plain data.
//   === 16              lesson 16 of the book
//   # Khởi động         an activity          ## Ví dụ 1   a slide
//   [text] [hoi] [nho] [giai] [traloi]   words, a question to the class, what to remember, a worked
//        solution, the answer to an activity (a slide "## HĐ1. …")
//   @3d <model> {extras}  @do {graph}  @tron {unit circle}  @video id  @ggb id  @bang a | b ; c | d
//   @cot model | words ; model | words   models side by side
//   @hinh a plane figure, see figure.ts
//   @bbt -oo | 1 | +oo ; y' : - 0 + ; y : +oo | -1 | +oo   bảng biến thiên (no last row: xét dấu;
//        at "||" the two limits are written "+oo / -oo", an "x" is an interval without values)
//   > a note for the teacher only
//   @bai nhom|canhan <seconds> <title>   work on the phones; @dua: AI NHANH HƠN
//     ? question   A. … *B. …  or  + true / - false  or  = 3,5 ~0.05  or  ~ (own words)
//     ! worked answer            % the same answer computed again (read by the checking script only)
import { z } from "zod";
import type { GameQuestion } from "../game";
import { graphSchema, GRAPH_COLORS, type Graph } from "../graph";
import { trigSchema, type Trig } from "../trig";
import { MARKS, SIGNS, varTableSchema, type Mark, type Sign, type VarTable } from "../var-table";
import { readFigure, type PlaneFigure } from "./figure";
import { solidExtraSchema, type SolidExtra } from "@/lib/solids/extras";

/** "lam" is never written down: the "take your phone" line of an exercise */
export type BlockKind = "text" | "hoi" | "nho" | "giai" | "bang" | "bbt" | "lam";
export interface SampleBlock {
  kind: BlockKind;
  lines: string[];
  rows?: string[][];
  vartable?: VarTable;
}
export type SampleMedia =
  | { kind: "3d"; id: string; solid?: SolidExtra }
  | { kind: "graph"; graph: Graph }
  | { kind: "trig"; trig: Trig }
  | { kind: "hinh"; figure: PlaneFigure }
  | { kind: "video"; id: string }
  | { kind: "ggb"; id: string }
  /** models side by side, each with its own words */
  | { kind: "cot"; cols: { id: string; text: string }[] };
export interface SampleGame {
  kind: "answer" | "race";
  grouping: "team" | "individual";
  seconds: number;
  title: string;
  questions: GameQuestion[];
}
export interface SampleSlide {
  title: string;
  blocks: SampleBlock[];
  media?: SampleMedia;
  notes: string;
  game?: SampleGame;
}
export interface SampleLesson {
  number: number;
  parts: { title: string; slides: SampleSlide[] }[];
}

const num = z.number();
const shortGraph = z.object({
  x: z.tuple([num, num]),
  y: z.tuple([num, num]),
  f: z.array(
    z.union([
      z.string(),
      z.object({
        expr: z.string(),
        from: num.optional(),
        to: num.optional(),
        openFrom: z.boolean().optional(),
        openTo: z.boolean().optional(),
      }),
    ]),
  ),
  p: z.array(z.object({ name: z.string(), min: num, max: num, value: num })).optional(),
  legend: z.boolean().optional(),
});
function readGraph(json: string): Graph {
  const g = shortGraph.parse(JSON.parse(json));
  return graphSchema.parse({
    xMin: g.x[0],
    xMax: g.x[1],
    yMin: g.y[0],
    yMax: g.y[1],
    grid: true,
    legend: g.legend ?? true,
    fns: g.f.map((f, i) => ({
      ...(typeof f === "string" ? { expr: f } : f),
      // the pieces of one function keep one colour
      color: GRAPH_COLORS[typeof f === "string" ? i % GRAPH_COLORS.length : 0],
    })),
    ...(g.p ? { params: g.p } : {}),
  });
}

function readVarTable(text: string): VarTable {
  const [head = "", ...rows] = text.split(" ; ").map((r) => r.trim());
  const cells = (t: string) => t.split(" | ").map((c) => c.trim());
  const xs = cells(head);
  const out: VarTable = { xs, rows: [] };
  for (const row of rows) {
    const cut = row.indexOf(" : ");
    const label = row.slice(0, cut);
    const rest = row.slice(cut + 3).trim();
    const tokens = rest.split(/\s+/);
    const isSigns = tokens.every((t) => [...SIGNS, ...MARKS].includes(t as Sign) && t !== "");
    if (isSigns && !rest.includes(" | ")) {
      // sign, mark, sign, mark … ; a mark at either end only when it is written
      const signs = tokens.filter((t) => t === "+" || t === "-" || t === "x") as Sign[];
      const marks: Mark[] = [];
      let open = false;
      for (const t of tokens) {
        const sign = t === "+" || t === "-" || t === "x";
        if (sign && !open) marks.push("");
        if (!sign) marks.push(t as Mark);
        open = !sign;
      }
      if (!open) marks.push("");
      if (signs.length !== xs.length - 1 || marks.length !== xs.length)
        throw new Error(`bảng dấu lệch: ${row}`);
      out.rows.push({ label, signs, marks });
    } else {
      const values = cells(rest).map((c) => {
        const [v = "", side] = c.split(" / ");
        return side === undefined ? { v } : { v, r: side };
      });
      if (values.length !== xs.length) throw new Error(`bảng biến thiên lệch: ${row}`);
      out.fn = { label, values };
    }
  }
  return varTableSchema.parse(out);
}

function closeQuestion(q: Draft, id: string): GameQuestion {
  const base = { id, stem: q.stem, media: null, optionMedia: null, explanation: q.explanation };
  const wrong = () => new Error(`Câu hỏi viết chưa đủ: ${q.stem}`);
  if (q.options.length) {
    if (q.options.length !== 4 || q.correct < 0) throw wrong();
    return {
      ...base,
      data: {
        kind: "mcq",
        options: q.options as [string, string, string, string],
        correct: q.correct,
      },
    };
  }
  if (q.statements.length) {
    if (q.statements.length !== 4) throw wrong();
    return {
      ...base,
      data: {
        kind: "tf",
        statements: q.statements.map((s) => s.t) as [string, string, string, string],
        correct: q.statements.map((s) => s.ok) as [boolean, boolean, boolean, boolean],
      },
    };
  }
  if (q.answer)
    return {
      ...base,
      data: { kind: "short", mode: "number", answers: [q.answer], tolerance: q.tolerance },
    };
  if (q.essay) return { ...base, data: { kind: "essay" } };
  throw wrong();
}
interface Draft {
  stem: string;
  options: string[];
  correct: number;
  statements: { t: string; ok: boolean }[];
  answer: string;
  tolerance: number | null;
  essay: boolean;
  explanation: string;
}

export function readSamples(text: string): SampleLesson[] {
  const lessons: SampleLesson[] = [];
  let slide: SampleSlide | null = null;
  let block: SampleBlock | null = null;
  let draft: Draft | null = null;
  const endQuestion = () => {
    if (draft && slide?.game)
      slide.game.questions.push(closeQuestion(draft, `q${slide.game.questions.length + 1}`));
    draft = null;
  };
  text
    .normalize("NFC")
    .split("\n")
    .forEach((raw, i) => {
      const line = raw.trimEnd();
      const fail = (why: string) => new Error(`Dòng ${i + 1}: ${why}: ${line}`);
      if (!line.trim() || line.startsWith("% ")) return;
      let m: RegExpExecArray | null;
      if ((m = /^=== (\d+)$/.exec(line))) {
        endQuestion();
        lessons.push({ number: Number(m[1]), parts: [] });
        slide = block = null;
        return;
      }
      if ((m = /^# (.+)$/.exec(line))) {
        endQuestion();
        lessons.at(-1)!.parts.push({ title: m[1]!, slides: [] });
        slide = block = null;
        return;
      }
      if ((m = /^## (.+)$/.exec(line))) {
        endQuestion();
        slide = { title: m[1]!, blocks: [], notes: "" };
        block = null;
        lessons.at(-1)!.parts.at(-1)!.slides.push(slide);
        return;
      }
      if (!slide) throw fail("chưa có slide");
      const s: SampleSlide = slide;
      if (line.startsWith("> ")) {
        s.notes = [s.notes, line.slice(2)].filter(Boolean).join("\n");
        return;
      }
      if ((m = /^\[(text|hoi|nho|giai|traloi)\]$/.exec(line))) {
        block =
          m[1] === "traloi"
            ? { kind: "giai", lines: ["Trả lời"] }
            : { kind: m[1] as BlockKind, lines: [] };
        s.blocks.push(block);
        return;
      }
      if ((m = /^@(\S+) ?(.*)$/.exec(line))) {
        const [, what, rest = ""] = m;
        if (what === "3d") {
          const [id = "", ...more] = rest.split(" ");
          s.media = {
            kind: "3d",
            id: /^(line-|pair-|goal$)/.test(id) ? id : `solid:${id}`,
            ...(more.length ? { solid: solidExtraSchema.parse(JSON.parse(more.join(" "))) } : {}),
          };
        } else if (what === "do") s.media = { kind: "graph", graph: readGraph(rest) };
        else if (what === "tron")
          s.media = {
            kind: "trig",
            trig: trigSchema.parse({ rad: true, snap: true, ...JSON.parse(rest) }),
          };
        else if (what === "hinh") s.media = { kind: "hinh", figure: readFigure(rest) };
        else if (what === "cot")
          s.media = {
            kind: "cot",
            cols: rest.split(" ; ").map((c) => {
              const [id = "", words = ""] = c.split(" | ");
              return { id: /^(line-|pair-|goal$)/.test(id) ? id : `solid:${id}`, text: words };
            }),
          };
        else if (what === "bbt") {
          s.blocks.push({ kind: "bbt", lines: [], vartable: readVarTable(rest) });
          block = null;
        } else if (what === "video") s.media = { kind: "video", id: rest };
        else if (what === "ggb") s.media = { kind: "ggb", id: rest };
        else if (what === "bang") {
          const rows = rest.split(" ; ").map((r) => ` ${r}`.split(" | ").map((c) => c.trim()));
          if (rows.some((r) => r.length !== rows[0]!.length)) throw fail("bảng lệch cột");
          s.blocks.push({ kind: "bang", lines: [], rows });
          block = null;
        } else if ((what === "bai" || what === "dua") && !s.game) {
          const g = /^(nhom|canhan) (\d+) (.+)$/.exec(rest);
          if (!g) throw fail("bài tập viết sai");
          s.game = {
            kind: what === "dua" ? "race" : "answer",
            grouping: g[1] === "nhom" ? "team" : "individual",
            seconds: Number(g[2]),
            title: g[3]!,
            questions: [],
          };
          block = null;
        } else throw fail("không hiểu");
        return;
      }
      if (s.game && line.startsWith("? ")) {
        endQuestion();
        draft = {
          stem: line.slice(2),
          options: [],
          correct: -1,
          statements: [],
          answer: "",
          tolerance: null,
          essay: false,
          explanation: "",
        };
        return;
      }
      if (draft) {
        const q: Draft = draft;
        if ((m = /^(\*?)([A-D])\. (.+)$/.exec(line))) {
          if ("ABCD".indexOf(m[2]!) !== q.options.length) throw fail("sai thứ tự phương án");
          if (m[1]) q.correct = q.options.length;
          q.options.push(m[3]!);
        } else if ((m = /^([+-]) (.+)$/.exec(line)))
          q.statements.push({ t: m[2]!, ok: m[1] === "+" });
        else if ((m = /^= (\S+)(?: ~(\S+))?$/.exec(line))) {
          q.answer = m[1]!;
          q.tolerance = m[2] ? Number(m[2]) : null;
        } else if (line === "~") q.essay = true;
        else if (line.startsWith("! ")) q.explanation = line.slice(2);
        else throw fail("không hiểu");
        return;
      }
      if (!block) {
        block = { kind: "text", lines: [] };
        s.blocks.push(block);
      }
      block.lines.push(line);
    });
  endQuestion();
  return lessons;
}
