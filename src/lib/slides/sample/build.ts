// A sample lesson as slides of the editor: every piece is an ordinary element, so the teacher can
// change all of it. Pure; the height of words comes from the page (measure), like in fit.ts.
import type { SlideGame } from "../game";
import type { Measure } from "../fit";
import {
  SLIDE_CONTENT_VERSION,
  randomId,
  type IdFactory,
  type Slide,
  type SlideContent,
  type SlideElement,
} from "../types";
import { newSlide } from "../model";
import { drawFigure } from "./figure";
import type { SampleBlock, SampleGame, SampleLesson, SampleMedia, SampleSlide } from "./read";

export interface SampleOptions {
  /** as written, or all the exercises the same way */
  grouping: "mixed" | "team" | "individual";
  /** how students working alone come in */
  entry: SlideGame["entry"];
}
export const SAMPLE_DEFAULTS: SampleOptions = { grouping: "mixed", entry: "code_name" };

const TOP = 19;
const BOTTOM = 96;
const GAP = 2;
const SIZES = [36, 34, 32, 30, 28, 26, 24, 22, 20, 19, 18, 17];
/** px of the 1280 × 720 slide → percent of its height */
const high = (px: number) => px / 7.2;
type Part = Omit<SlideElement, "id">;

function mediaParts(m: SampleMedia, box: { x: number; y: number; w: number; h: number }): Part[] {
  if (m.kind === "hinh") return drawFigure(m.figure, box);
  return [mediaPart(m, box)];
}
function mediaPart(
  m: Exclude<SampleMedia, { kind: "hinh" }>,
  box: { x: number; y: number; w: number; h: number },
): Part {
  const base = { ...box, text: "", anim: "immediate" as const };
  if (m.kind === "3d")
    return { ...base, type: "model3d", modelId: m.id, ...(m.solid ? { solid: m.solid } : {}) };
  if (m.kind === "graph") return { ...base, type: "graph", graph: m.graph };
  if (m.kind === "trig") return { ...base, type: "trig", trig: m.trig };
  if (m.kind === "video") return { ...base, type: "video", video: { id: m.id } };
  return { ...base, type: "geogebra", geogebra: { id: m.id } };
}

const tall = (line: string) => line.includes("\\dfrac");
function blockPart(b: SampleBlock, first: boolean, size: number): Part {
  const anim = first ? ("immediate" as const) : ("enter" as const);
  const base: Omit<Part, "type"> = {
    x: 0,
    y: 0,
    w: 1,
    h: 5,
    text: b.lines.join("\n"),
    fontSize: size,
    anim,
  };
  if (b.kind === "bang") {
    const rows = b.rows!;
    const wide = rows[0]!.map((_, c) => {
      const len = Math.max(...rows.map((r) => r[c]!.replace(/\$|\\[a-z]+|[{}^_\\]/gi, "").length));
      return Math.min(30, Math.max(5, len + 2));
    });
    return {
      ...base,
      type: "table",
      text: "",
      table: {
        cols: wide,
        border: "#94a3b8",
        borderW: 1,
        rows: rows.map((r, i) => ({
          h: r.some((c) => /frac/.test(c)) ? 1.7 : 1,
          cells: r.map((c, k) => ({
            text: c,
            valign: "middle" as const,
            fill: i === 0 || k === 0 ? "#dbeafe" : "#ffffff",
          })),
        })),
      },
      align: "center",
      color: "#0f172a",
    };
  }
  if (b.kind === "bbt")
    return { ...base, type: "vartable", text: "", vartable: b.vartable!, color: "#0f172a" };
  // a little air above every line, so that fractions of two lines do not touch
  if (b.kind !== "giai" && (b.lines.length > 1 || b.lines.some(tall)))
    base.rich = b.lines.map((t, i) => ({
      runs: [{ t }],
      ...(tall(t) ? { lh: 1.35 } : {}),
      ...(i ? { before: Math.round(size * (tall(t) && tall(b.lines[i - 1]!) ? 0.55 : 0.3)) } : {}),
    }));
  if (b.kind === "nho")
    return {
      ...base,
      type: "text",
      anim: "enter",
      byParagraph: true,
      fill: "#fef9c3",
      stroke: "#eab308",
      strokeW: 2,
      color: "#1c1917",
    };
  if (b.kind === "hoi")
    return {
      ...base,
      type: "text",
      anim: "enter",
      byParagraph: true,
      italic: true,
      fill: "#e0f2fe",
      stroke: "#0284c7",
      strokeW: 2,
      color: "#0c4a6e",
    };
  if (b.kind === "lam")
    return {
      ...base,
      type: "text",
      fill: "#ffedd5",
      stroke: "#ea580c",
      strokeW: 2,
      color: "#7c2d12",
    };
  if (b.kind === "giai")
    return { ...base, type: "text", anim: "enter", byParagraph: true, aligned: true };
  return { ...base, type: "text" };
}

const chip = (text: string, x: number, y: number, w: number, fill: string, size: number): Part => ({
  type: "shape",
  shape: "roundRect",
  radius: 50,
  x,
  y,
  w,
  h: high(size * 1.7),
  text,
  fontSize: size,
  bold: true,
  align: "center",
  color: "#ffffff",
  fill,
  anim: "immediate",
});
/** What kind of slide it is, said in a word at the top right. */
function kindOf(s: SampleSlide, part: string): [string, string] {
  if (s.game?.kind === "race") return ["Trò chơi", "#be123c"];
  if (s.game) return ["Làm trên điện thoại", "#c2410c"];
  if (s.title.startsWith("Ví dụ") || s.blocks.some((b) => b.kind === "giai"))
    return part === "Vận dụng" ? ["Vận dụng", "#7e22ce"] : ["Ví dụ", "#047857"];
  if (["Khởi động", "Vận dụng", "Tổng kết"].includes(part)) return [part, "#7e22ce"];
  return ["Kiến thức", "#1d4ed8"];
}
const STEPS: Record<SampleGame["kind"], [string, string][]> = {
  answer: [
    ["1", "Mở điện thoại, vào lớp"],
    ["2", "Đọc kĩ đề, chọn hoặc gõ đáp án"],
    ["3", "Gửi bài trước khi hết giờ"],
  ],
  race: [
    ["1", "Mở điện thoại, vào lớp"],
    ["2", "Chọn đáp án thật nhanh"],
    ["3", "Đúng nhiều nhất, nhanh nhất thì thắng"],
  ],
};
/** An exercise slide without words of its own: three cards saying what to do. */
const cards = (kind: SampleGame["kind"]): Part[] =>
  STEPS[kind].flatMap(([n, words], i): Part[] => {
    const x = 5 + i * 31;
    return [
      {
        type: "shape",
        shape: "roundRect",
        radius: 8,
        x,
        y: 32,
        w: 28,
        h: 42,
        text: words,
        fontSize: 32,
        align: "center",
        color: "#0f172a",
        fill: "#ffffff",
        stroke: kind === "race" ? "#fda4af" : "#fdba74",
        strokeW: 3,
        anim: "immediate",
      },
      {
        type: "shape",
        shape: "ellipse",
        x: x + 11,
        y: 26,
        w: 6,
        h: 10.7,
        text: n,
        fontSize: 34,
        bold: true,
        align: "center",
        color: "#ffffff",
        fill: kind === "race" ? "#be123c" : "#c2410c",
        anim: "immediate",
      },
    ];
  });

/** The blocks one under another at one text size. */
function stack(
  blocks: SampleBlock[],
  size: number,
  x: number,
  w: number,
  measure: Measure,
): { parts: Part[]; end: number } {
  let y = TOP;
  const parts = blocks.flatMap((given, i): Part[] => {
    // "c)" stays on the line of its formula
    let b = { ...given, lines: given.lines.map((l) => l.replace(/\b([a-d]\)) \$/g, "$1\u00a0$")) };
    const out: Part[] = [];
    if (b.kind === "giai" && b.lines[0] === "Lời giải") {
      b = { ...b, lines: b.lines.slice(1) };
      const head = chip("Lời giải", x, y, Math.max(10, size * 0.42), "#047857", size * 0.8);
      out.push({ ...head, anim: "enter" });
      y += head.h + 1;
    }
    const p = { ...blockPart(b, i === 0, size), x, w, y };
    const h = p.vartable
      ? // one line for x and each row of signs, the arrows need about three
        (1 + p.vartable.rows.length + (p.vartable.fn ? 3.2 : 0)) * high(size * 1.75)
      : p.table
        ? p.table.rows.reduce((s, r) => s + r.h, 0) * high(size * 1.95)
        : Math.max(high(size * 1.6), measure({ ...p, id: "do", w: p.stroke ? w - 1.4 : w }) + 0.8);
    y += h + GAP;
    // the first line of a solution comes together with its heading
    return [
      ...out,
      { ...p, h: Math.round(h * 100) / 100, ...(out.length ? { anim: "with" } : {}) },
    ];
  });
  return { parts, end: y - GAP };
}

export function gameOf(g: SampleGame, figure: boolean, o: SampleOptions): SlideGame {
  return {
    kind: g.kind,
    title: g.title,
    cover: "figure",
    grouping: o.grouping === "mixed" ? g.grouping : o.grouping,
    entry: o.entry,
    seconds: g.seconds,
    essayMode: "text",
    showFigure: figure,
    questions: g.questions,
  };
}
/** One slide; `fits` is false when even the smallest words run past the bottom. */
export function sampleSlide(
  s: SampleSlide,
  part: string,
  measure: Measure,
  o: SampleOptions,
  id: IdFactory = randomId,
): { slide: Slide; fits: boolean; size: number } {
  const blocks = [...s.blocks];
  let notes = s.notes;
  const alone = !!s.game && !s.media && !blocks.length;
  if (s.game) {
    if (!alone) blocks.push({ kind: "lam", lines: ["Mở điện thoại, vào lớp để làm bài."] });
    notes = [
      notes,
      "Bấm F1 để giao bài xuống điện thoại, F2 để hiện đáp án và lời giải. Đổi theo tổ/cá nhân, thời gian, câu hỏi: nút Bài tập của slide.",
    ]
      .filter(Boolean)
      .join("\n");
  }
  const side = !!s.media;
  // films and GeoGebra are wide, the rest nearly square
  const flat = s.media?.kind === "video" || s.media?.kind === "ggb";
  const left = !side ? 92 : flat ? 42 : 51;
  let best = { ...stack(blocks, SIZES[0]!, 4, left, measure), size: SIZES[0]! };
  for (const size of SIZES.slice(1)) {
    if (best.end <= BOTTOM) break;
    best = { ...stack(blocks, size, 4, left, measure), size };
  }
  const title: Part = {
    type: "title",
    x: 4,
    y: 5,
    w: 71,
    h: 11,
    // "Luyện tập 2" alone says nothing: add what it is about
    text: s.game && /^Luyện tập \d+$/.test(s.title) ? `${s.title}. ${s.game.title}` : s.title,
    fontSize: 38,
    bold: true,
    anim: "immediate",
  };
  const [word, tone] = kindOf(s, part);
  const wide = 6 + word.length * 0.85;
  const parts: Part[] = [
    {
      type: "shape",
      shape: "rect",
      x: 0,
      y: 0,
      w: 100,
      h: 1.8,
      text: "",
      fill: tone,
      anim: "immediate",
    },
    title,
    chip(word, 96 - wide, 6.5, wide, tone, 20),
  ];
  if (s.media)
    parts.push(
      ...mediaParts(
        s.media,
        flat
          ? { x: 48, y: 20, w: 48, h: 50 }
          : s.media.kind === "trig"
            ? { x: 61, y: TOP, w: s.media.trig.show.length > 2 ? 29 : 32, h: 77 }
            : { x: 56.5, y: TOP, w: 39.5, h: 71 },
      ),
    );
  parts.push(...(alone ? cards(s.game!.kind) : best.parts));
  const elements = parts.map((p): SlideElement => ({ ...p, id: id() }));
  return {
    slide: {
      id: id(),
      layout: "blank",
      elements,
      order: elements.map((e) => e.id),
      ...(notes ? { notes } : {}),
      ...(s.game ? { game: gameOf(s.game, side || s.blocks.length > 0, o) } : {}),
    },
    fits: best.end <= BOTTOM + 0.5,
    size: best.size,
  };
}

export function sampleContent(
  lesson: SampleLesson,
  title: string,
  about: string,
  measure: Measure,
  o: SampleOptions = SAMPLE_DEFAULTS,
  id: IdFactory = randomId,
): SlideContent {
  const cover = newSlide("cover", id);
  cover.elements = cover.elements.map((e) =>
    e.type === "title"
      ? { ...e, text: title, ...(title.length > 62 ? { fontSize: 44 } : {}) }
      : e.type === "text"
        ? { ...e, text: about }
        : e,
  );
  return {
    kind: "slides",
    version: SLIDE_CONTENT_VERSION,
    activities: lesson.parts.map((p, i) => ({
      id: id(),
      title: p.title,
      slides: [
        ...(i === 0 ? [cover] : []),
        ...p.slides.map((s) => sampleSlide(s, p.title, measure, o, id).slide),
      ],
    })),
  };
}

export function sampleStats(lesson: SampleLesson) {
  const slides = lesson.parts.flatMap((p) => p.slides);
  return {
    slides: slides.length + 1,
    games: slides.filter((s) => s.game).length,
    questions: slides.reduce((n, s) => n + (s.game?.questions.length ?? 0), 0),
    models: slides.filter((s) => s.media?.kind === "3d").length,
    live: slides.filter((s) => s.media?.kind === "graph" || s.media?.kind === "trig").length,
    films: slides.filter((s) => s.media?.kind === "video" || s.media?.kind === "ggb").length,
  };
}
