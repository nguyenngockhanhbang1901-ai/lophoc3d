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
} from "../types";
import type { ArtName } from "./art";
import {
  TITLE_FONT,
  lookAt,
  panel,
  picture,
  sheet,
  topicOf,
  type Box,
  type Kind,
  type Look,
  type Part,
} from "./design";
import { drawFigure } from "./figure";
import { badge, contents, cover, homework, section, sizeFor, thanks, welcome } from "./pages";
import type { SampleBlock, SampleGame, SampleLesson, SampleMedia, SampleSlide } from "./read";

export interface SampleOptions {
  /** as written, or all the exercises the same way */
  grouping: "mixed" | "team" | "individual";
  /** how students working alone come in */
  entry: SlideGame["entry"];
}
export const SAMPLE_DEFAULTS: SampleOptions = { grouping: "mixed", entry: "code_name" };
export interface SampleAbout {
  /** "Bài 12: …" */
  title: string;
  /** "11-4" */
  chapterId: string;
  /** its place in the chapter, and among all the lessons of the three books */
  nth: number;
  place: number;
  chapter: string;
  about: string;
  /** the lesson after this one in the same chapter */
  next?: string | undefined;
  look?: Look | undefined;
}

const GAP = 2;
const SIZES = [38, 36, 34, 32, 30, 28, 26, 24, 22, 20, 19, 18, 17];
/** px of the 1280 × 720 slide → percent of its height */
const high = (px: number) => px / 7.2;

type Placed = Exclude<SampleMedia, { kind: "hinh" } | { kind: "cot" }>;
function mediaParts(m: Exclude<SampleMedia, { kind: "cot" }>, box: Box): Part[] {
  if (m.kind === "hinh") return drawFigure(m.figure, box);
  return [mediaPart(m, box)];
}
function mediaPart(m: Placed, box: Box): Part {
  const base = { ...box, text: "", anim: "immediate" as const };
  if (m.kind === "3d")
    return { ...base, type: "model3d", modelId: m.id, ...(m.solid ? { solid: m.solid } : {}) };
  if (m.kind === "graph") return { ...base, type: "graph", graph: m.graph };
  if (m.kind === "trig") return { ...base, type: "trig", trig: m.trig };
  if (m.kind === "video") return { ...base, type: "video", video: { id: m.id } };
  return { ...base, type: "geogebra", geogebra: { id: m.id } };
}

const tall = (line: string) => line.includes("\\dfrac");
const NOTE = { fill: "#fff4c9", stroke: "#e3a917", color: "#292014", radius: 9 };
const ASK = { fill: "#e3f3fd", stroke: "#3b91c9", color: "#0c3f5e", radius: 9 };
function blockPart(b: SampleBlock, first: boolean, size: number, w: number): Part {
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
    const plain = (c: string) => c.replace(/\$|\\[a-z]+|[{}^_\\]/gi, "").length;
    const wide = rows[0]!.map((_, c) => {
      const len = Math.max(...rows.map((r) => plain(r[c]!)));
      return Math.min(30, Math.max(7, len + 2));
    });
    const px = (w * 12.8) / wide.reduce((a, c) => a + c, 0);
    // words that do not fit their column take a second line
    const lines = (r: string[]) =>
      Math.max(...r.map((c, k) => Math.ceil((plain(c) * size * 0.62 + 18) / (px * wide[k]!))));
    return {
      ...base,
      type: "table",
      text: "",
      table: {
        cols: wide,
        border: "#94a3b8",
        borderW: 1,
        rows: rows.map((r, i) => ({
          h: Math.max(r.some((c) => /frac/.test(c)) ? 1.7 : 1, 0.35 + 0.65 * lines(r)),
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
    return { ...base, type: "text", anim: "enter", byParagraph: true, ...NOTE, strokeW: 3 };
  if (b.kind === "hoi")
    return {
      ...base,
      type: "text",
      anim: "enter",
      byParagraph: true,
      italic: true,
      ...ASK,
      strokeW: 3,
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
/** What a slide is for: said in a word at its top, and by its colour and pictures. */
function kindOf(s: SampleSlide, part: string): [Kind, string] {
  if (s.game?.kind === "race") return ["race", "Trò chơi"];
  if (s.game) return ["work", "Luyện tập"];
  if (s.title.startsWith("HĐ")) return ["act", "Hoạt động"];
  if (part === "Vận dụng") return ["apply", "Vận dụng"];
  if (s.title.startsWith("Ví dụ") || s.blocks.some((b) => b.kind === "giai"))
    return ["example", "Ví dụ"];
  if (part === "Khởi động") return ["start", "Khởi động"];
  if (part === "Tổng kết") return ["end", "Tổng kết"];
  return ["know", "Kiến thức"];
}
/** the small picture of the heading, then the larger ones beside words */
const ARTS: Record<Kind, [ArtName, ...ArtName[]]> = {
  start: ["bulb", "boy", "girl", "ask"],
  act: ["lens", "team", "ask", "girl", "bulb", "boy"],
  know: ["book", "teacher", "compasses", "star"],
  example: ["pencil", "girl", "calc", "teacher", "boy"],
  work: ["phone", "team", "clock"],
  race: ["trophy", "rocket"],
  apply: ["rocket", "flag", "target", "team"],
  end: ["star", "bag", "flag"],
};

/** The heading, set in the way of the design. */
function heading(look: Look, kind: Kind, word: string, title: string, measure: Measure): Part[] {
  const tone = look.tones[kind];
  const wide = 5 + word.length * 0.95;
  const { frame, body } = look;
  // words with a ground of their own keep their colour when a "Bộ màu" is put on
  const onTone = frame === "sheet" || frame === "tab" || frame === "band";
  const x = body.x + (frame === "clip" ? 4 : 0);
  const y = { sheet: 4.6, open: 5.2, card: 5, tab: 5.4, band: 3, clip: 6.4 }[frame];
  const box = { x, y, w: 88.5 - wide - x, h: 9.4 };
  const size = sizeFor(title, { ...box, h: 9 }, [42, 40, 38, 36, 34, 32, 30, 28, 26], measure);
  const name: Part = {
    type: "title",
    ...box,
    // a tab is only as wide as its words
    ...(frame === "tab" ? { w: Math.min(box.w, title.length * size * 0.047 + 3) } : {}),
    text: title,
    fontSize: size,
    bold: true,
    font: TITLE_FONT,
    valign: "middle",
    anim: "immediate",
    ...(onTone ? { color: "#ffffff", fill: tone } : { color: look.title }),
  };
  const icon = picture(ARTS[kind][0], 90, frame === "band" ? 0.6 : frame === "sheet" ? 1.4 : 3, 8);
  const light = frame === "sheet" || frame === "band";
  const label: Part = {
    ...chip(word, 89 - wide, y + 2, wide, light ? "#ffffff" : tone, 21),
    ...(light ? { color: tone } : {}),
  };
  const under = { x: 3.2, y: 17.6, w: 93.6, h: 79.2 };
  const pen: Part = {
    type: "shape",
    shape: "path",
    d: "M8 420C220 180 640 300 992 120L996 620C640 760 300 640 12 900Z",
    x: x + 0.4,
    y: y + 8.6,
    w: Math.min(box.w, 8 + title.length * 1.15),
    h: 1.8,
    text: "",
    fill: tone,
    anim: "immediate",
  };
  switch (frame) {
    case "sheet":
      return [
        panel({ x: 2.2, y: 3.4, w: 95.6, h: 40 }, { fill: tone, radius: 9 }),
        sheet(look, { x: 2.2, y: 15.6, w: 95.6, h: 81 }, { stroke: tone, strokeW: 4, radius: 3 }),
        name,
        label,
        icon,
      ];
    case "tab":
      return [
        panel({ x: x - 2.3, y: 4, w: name.w + 4, h: 24 }, { fill: tone, radius: 14 }),
        sheet(look, under, { stroke: tone, strokeW: 5, radius: 3 }),
        name,
        label,
        icon,
      ];
    case "band":
      return [
        {
          ...pen,
          d: "M0 0H1000V820C860 1040 740 700 600 860C420 1060 300 720 160 880C100 940 40 940 0 880Z",
          x: 0,
          y: 0,
          w: 100,
          h: 16.4,
        },
        sheet(look, under, { stroke: tone, strokeW: 3, radius: 5 }),
        name,
        label,
        icon,
      ];
    case "clip":
      return [
        sheet(look, { x: 3, y: 3.6, w: 94, h: 93 }, { strokeW: 4, radius: 3 }),
        panel({ x: body.x - 0.4, y: y + 0.7, w: 3.4, h: 8 }, { fill: tone, radius: 20 }),
        panel(
          { x: body.x - 0.4, y: y + 10.4, w: body.w + 0.8, h: 0.6 },
          { fill: tone, radius: 50 },
        ),
        name,
        label,
        icon,
      ];
    case "card":
      return [sheet(look, under, { stroke: tone, strokeW: 3, radius: 5 }), pen, name, label, icon];
    default:
      return [pen, name, label, icon];
  }
}

/** What to remember, as numbered cards side by side. */
function cardRow(lines: string[], size: number, box: Omit<Box, "h">, look: Look, measure: Measure) {
  const gap = 2;
  const w = (box.w - gap * (lines.length - 1)) / lines.length;
  const text = (t: string): Part => ({
    type: "text",
    x: 0,
    y: 0,
    w: w - 2,
    h: 5,
    text: t,
    fontSize: size,
    align: "center",
    color: "#1f2328",
    anim: "with",
    // set line by line, so that fractions keep a little air
    rich: [{ runs: [{ t }], align: "center", ...(tall(t) ? { lh: 1.35 } : {}) }],
  });
  const tones = [look.tones.know, look.tones.example, look.tones.work, look.tones.apply];
  const h = Math.max(...lines.map((t) => measure({ ...text(t), id: "do" }))) + 1.5;
  const parts = lines.flatMap((t, i): Part[] => {
    const x = box.x + i * (w + gap);
    const tone = tones[i % 4]!;
    return [
      panel(
        { x, y: box.y + 5, w, h: h + 8.5 },
        { fill: "#ffffff", stroke: tone, strokeW: 4, anim: "enter" },
      ),
      { ...badge(`${i + 1}`, x + w / 2 - 3, box.y, 6, tone), anim: "with" },
      { ...text(t), x: x + 1, y: box.y + 11.5, h },
    ];
  });
  return { parts, h: h + 13.5 };
}

type Stack = { parts: Part[]; end: number; size: number };
interface Way {
  size: number;
  box: Box;
  /** notes as cards side by side */
  cards?: boolean;
  /** more air between the blocks, percent */
  air?: number;
  top?: number;
}
/** The blocks one under another at one text size. */
function stack(blocks: SampleBlock[], way: Way, look: Look, measure: Measure): Stack {
  const { size, box } = way;
  const gap = GAP + (way.air ?? 0);
  let y = box.y + (way.top ?? 0);
  const parts = blocks.flatMap((given, i): Part[] => {
    // "c)" stays on the line of its formula
    let b = { ...given, lines: given.lines.map((l) => l.replace(/\b([a-d]\)) \$/g, "$1\u00a0$")) };
    let { x, w } = box;
    const out: Part[] = [];
    if (b.kind === "nho" && way.cards && b.lines.length > 1) {
      const row = cardRow(b.lines, size, { x, y, w }, look, measure);
      y += row.h + gap;
      return row.parts;
    }
    const label = b.kind === "giai" && ["Lời giải", "Trả lời"].find((l) => l === b.lines[0]);
    if (label) {
      b = { ...b, lines: b.lines.slice(1) };
      const wide = Math.max(10, size * 0.42);
      const top = chip(label, x, y, wide, look.tones.example, size * 0.8);
      out.push({ ...top, anim: "enter" });
      y += top.h + 1;
    }
    // a question comes out of a mouth, a note has a coloured edge
    const lead = b.kind === "hoi" && w > 45 ? 8.5 : b.kind === "nho" ? 0.9 : 0;
    x += lead;
    w -= lead;
    const p = { ...blockPart(b, i === 0, size, w), x, w, y };
    if (look.dark && p.type === "text" && !p.fill) p.color = look.text;
    const h = p.vartable
      ? // one line for x and each row of signs, the arrows need about three
        (1 + p.vartable.rows.length + (p.vartable.fn ? 3.2 : 0)) * high(size * 1.75)
      : p.table
        ? p.table.rows.reduce((s, r) => s + r.h, 0) * high(size * 1.95)
        : Math.max(high(size * 1.6), measure({ ...p, id: "do", w: p.stroke ? w - 1.4 : w }) + 0.8);
    const own = { ...p, h: Math.round(h * 100) / 100 };
    const around: Part[] = [];
    if (b.kind === "hoi" && lead)
      around.push({ ...picture("ask", x - 8.5, y + Math.max(0, h / 2 - 7), 7.5), anim: "with" });
    if (b.kind === "nho")
      around.push(
        panel({ x: x - 0.9, y, w: 1.3, h: own.h }, { fill: NOTE.stroke, radius: 30, anim: "with" }),
      );
    if (p.vartable && look.dark) out.push(panel({ x, y, w, h: own.h }, { fill: "#ffffff" }));
    y += h + gap;
    // the first line of a solution comes together with its heading
    return [...out, { ...own, ...(out.length && !p.vartable ? { anim: "with" } : {}) }, ...around];
  });
  return { parts, end: y - gap, size };
}
/** The largest words that fit the box, with the room left over spread out. */
function fill(blocks: SampleBlock[], box: Box, look: Look, measure: Measure, cards = false): Stack {
  let best: Stack | null = null;
  for (const size of SIZES) {
    best = stack(blocks, { size, box, cards }, look, measure);
    if (best.end <= box.y + box.h) break;
  }
  const spare = box.y + box.h - best!.end;
  if (spare < 2 || !blocks.length) return best!;
  const air = Math.min(4, (spare * 0.55) / blocks.length);
  const top = Math.min(15, (spare - air * (blocks.length - 1)) * 0.4);
  return stack(blocks, { size: best!.size, box, cards, air, top }, look, measure);
}

const LETTERS = ["A", "B", "C", "D"];
/** An exercise without words of its own: its first question stands on the slide. */
function askOnSlide(
  g: SampleGame,
  look: Look,
  measure: Measure,
  wide: 1 | 2,
): { parts: Part[]; ok: boolean; size: number } {
  const { x, y, w, h } = look.body;
  const q = g.questions[0]!;
  const choice = q.data.kind === "mcq" ? q.data.options : null;
  const list = q.data.kind === "tf" ? q.data.statements : null;
  const tones = [look.tones.know, look.tones.example, look.tones.work, look.tones.apply];
  const room = h - (g.questions.length > 1 ? 10 : 2);
  for (const size of [36, 34, 32, 30, 28, 26, 24, 22, 20]) {
    const text = (t: string, wide: number): Part => ({
      type: "text",
      x: 0,
      y: 0,
      w: wide,
      h: 5,
      text: t,
      fontSize: size,
      anim: "immediate",
      ...(tall(t) ? { rich: [{ runs: [{ t }], lh: 1.35 }] } : {}),
    });
    const tallness = (p: Part) => measure({ ...p, id: "do" });
    const stem = { ...text(`Câu 1. ${q.stem}`, w - 3), color: "#1f2328" };
    const hs = tallness(stem) + 1;
    const cols = choice ? wide : 1;
    const cw = (w - 2 * (cols - 1)) / cols;
    const items = choice ?? list ?? [];
    const hi = items.length
      ? Math.max(high(size * 2), ...items.map((t) => tallness(text(t, cw - 7)) + 1.6))
      : 0;
    const rows = Math.ceil(items.length / cols);
    const total = hs + 4 + rows * (hi + 1.8) + (items.length ? 2 : 12);
    if (total > room && size > 20) continue;
    const spare = Math.max(0, room - total);
    // room left over makes the answers larger, then the gaps
    const more = rows ? Math.min(6, (spare * 0.55) / rows) : 0;
    const air = Math.min(2.5, (spare - more * rows) / (rows + 3));
    const top = y + (items.length ? Math.min(3, spare * 0.1) : Math.min(7, spare * 0.3));
    const tallBox = hi + more;
    const y1 = top + hs + 6 + air;
    const parts: Part[] = [
      panel({ x, y: top, w, h: hs + 3 }, { fill: "#ffffff", stroke: look.tones.work, strokeW: 4 }),
      { ...stem, x: x + 1.5, y: top + 1.5, h: hs },
      ...items.flatMap((t, i): Part[] => {
        const bx = x + (i % cols) * (cw + 2);
        const by = y1 + Math.floor(i / cols) * (tallBox + 1.8 + air);
        const tone = tones[i % 4]!;
        return [
          panel(
            { x: bx, y: by, w: cw, h: tallBox },
            { fill: "#ffffff", stroke: tone, strokeW: 3, radius: 18 },
          ),
          badge(choice ? LETTERS[i]! : "abcd"[i]!, bx + 0.8, by + tallBox / 2 - 4.4, 5, tone),
          {
            ...text(t, cw - 7),
            x: bx + 6,
            y: by + 0.4,
            h: tallBox - 0.8,
            valign: "middle",
            color: "#1f2328",
          },
        ];
      }),
      ...(items.length
        ? []
        : [
            panel(
              { x, y: y1, w: 52, h: 11 },
              { fill: "#ffffff", stroke: look.tones.know, strokeW: 3, dash: "dash", radius: 20 },
            ),
            {
              ...text("Đáp án: ………………", 48),
              x: x + 2,
              y: y1 + 2,
              h: 7,
              valign: "middle",
              color: "#64748b",
            } as Part,
            picture("calc", 72, y1 - 2, Math.min(20, Math.max(9, (y + room - y1 + 2) / 1.8))),
          ]),
    ];
    if (g.questions.length > 1)
      parts.push(
        chip(
          `Còn ${g.questions.length - 1} câu nữa trên điện thoại`,
          x,
          y + h - 7.4,
          42,
          look.tones.work,
          24,
        ),
      );
    return { parts, ok: total <= room + 0.5, size };
  }
  return { parts: [], ok: false, size: 0 };
}
/** answers two by two, or one under another when that lets the words be larger */
function firstQuestion(g: SampleGame, look: Look, measure: Measure) {
  const two = askOnSlide(g, look, measure, 2);
  if (two.ok && two.size >= 28) return two;
  const one = askOnSlide(g, look, measure, 1);
  return one.ok && (!two.ok || one.size > two.size) ? one : two;
}
/** The game: a cup and three rules. */
function race(g: SampleGame, look: Look): Part[] {
  const { x, y, w } = look.body;
  const rules = [
    "Mở điện thoại, vào lớp",
    `${g.questions.length} câu, chọn đáp án thật nhanh`,
    "Đúng nhiều nhất, nhanh nhất thì thắng",
  ];
  const tones = [look.tones.know, look.tones.example, look.tones.race];
  return [
    panel({ x: x + 1, y: y + 6, w: 32, h: 62 }, { fill: look.tones.race, radius: 10 }),
    picture("trophy", x + 5, y + 11, 24),
    {
      type: "text",
      x: x + 2,
      y: y + 55,
      w: 30,
      h: 10,
      text: "AI NHANH HƠN?",
      fontSize: 34,
      bold: true,
      font: TITLE_FONT,
      align: "center",
      color: "#ffffff",
      fill: look.tones.race,
      anim: "immediate",
    },
    ...rules.flatMap((t, i): Part[] => {
      const by = y + 7 + i * 21;
      return [
        panel(
          { x: x + 41, y: by, w: w - 42, h: 17 },
          { fill: "#ffffff", stroke: tones[i]!, strokeW: 4, radius: 25 },
        ),
        badge(`${i + 1}`, x + 37, by + 1.4, 8, tones[i]!),
        {
          type: "text",
          x: x + 46,
          y: by + 1,
          w: w - 48,
          h: 15,
          text: t,
          fontSize: 32,
          bold: true,
          valign: "middle",
          color: "#1f2328",
          anim: "immediate",
        },
      ];
    }),
  ];
}
/** Beside a figure: take the phone, how many questions, how long, together or alone. */
function ticket(g: SlideGame, box: Box, look: Look): Part[] {
  const h = Math.min(32, box.h);
  const tone = look.tones.work;
  const long = g.seconds ? `, mỗi câu ${g.seconds} giây` : "";
  const art = Math.min(11, h / 2.1);
  return [
    panel({ ...box, h }, { fill: "#fff0e2", stroke: tone, strokeW: 3, dash: "dash" }),
    picture(
      g.grouping === "team" ? "team" : "phone",
      box.x + 1.5,
      box.y + h / 2 - (art * 8) / 9,
      art,
    ),
    {
      type: "text",
      x: box.x + art + 3,
      y: box.y + 0.6,
      w: box.w - art - 4,
      h: h - 1.2,
      text: `Mở điện thoại, vào lớp làm bài\n${g.questions.length} câu${long}\n${g.grouping === "team" ? "Làm theo tổ" : "Làm cá nhân"}`,
      fontSize: box.w > 60 ? 30 : h > 25 ? 26 : 24,
      valign: "middle",
      color: "#6b2f12",
      anim: "immediate",
    },
  ];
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
interface Scene {
  look: Look;
  topic: ArtName[];
  /** place of the slide in its lesson: sides and pictures take turns */
  at: number;
}
/** One slide; `fits` is false when even the smallest words run past the bottom. */
export function sampleSlide(
  s: SampleSlide,
  part: string,
  measure: Measure,
  o: SampleOptions,
  id: IdFactory = randomId,
  scene: Scene = { look: lookAt(0), topic: topicOf(""), at: 0 },
): { slide: Slide; fits: boolean; size: number } {
  const { look, topic, at } = scene;
  const { body } = look;
  let notes = s.notes;
  if (s.game)
    notes = [
      notes,
      "Bấm F1 để giao bài xuống điện thoại, F2 để hiện đáp án và lời giải. Đổi theo tổ/cá nhân, thời gian, câu hỏi: nút Bài tập của slide.",
    ]
      .filter(Boolean)
      .join("\n");
  const [kind, word] = kindOf(s, part);
  // "Luyện tập 2" alone says nothing: add what it is about
  const name = s.game && /^Luyện tập \d+$/.test(s.title) ? `${s.title}. ${s.game.title}` : s.title;
  const parts = heading(look, kind, word, name, measure);
  const game = s.game && gameOf(s.game, !!s.media || s.blocks.length > 0, o);
  let size = SIZES[0]!;
  let fits = true;
  const take = (r: Stack, box: Box) => {
    size = r.size;
    fits = r.end <= box.y + box.h + 0.5;
    parts.push(...r.parts);
    return r.end;
  };
  if (s.media?.kind === "cot") {
    // figures side by side, each with its own words, one after another
    const top = s.blocks.length
      ? take(fill(s.blocks, { ...body, h: 16 }, look, measure), { ...body, h: 16 }) + 1.5
      : body.y;
    const { cols } = s.media;
    const w = (body.w - 2 * (cols.length - 1)) / cols.length;
    const h = body.y + body.h - top;
    const text = { w: w - 2, h: h * 0.36 };
    size = Math.min(
      size,
      ...cols.map((c) =>
        sizeFor(c.text, text, [30, 28, 26, 24, 22, 20], measure, { type: "text", bold: false }),
      ),
    );
    cols.forEach((c, i) => {
      const x = body.x + i * (w + 2);
      const tone = [look.tones.know, look.tones.work, look.tones.example, look.tones.apply][i % 4]!;
      parts.push(
        panel({ x, y: top, w, h }, { fill: "#ffffff", stroke: tone, strokeW: 4, radius: 5 }),
        mediaPart({ kind: "3d", id: c.id }, { x: x + 1, y: top + 1.5, w: w - 2, h: h * 0.57 }),
        panel({ x: x + 2, y: top + h * 0.6, w: w - 4, h: 0.8 }, { fill: tone, radius: 50 }),
        {
          type: "text",
          x: x + 1,
          y: top + h * 0.62,
          ...text,
          text: c.text,
          fontSize: size,
          align: "center",
          valign: "middle",
          color: "#1f2328",
          anim: "enter",
        },
      );
    });
  } else if (s.media) {
    const m = s.media;
    // films and GeoGebra are wide, the rest nearly square
    const flat = m.kind === "video" || m.kind === "ggb";
    const trig = m.kind === "trig";
    const w = flat ? 47 : trig ? (m.trig.show.length > 2 ? 30 : 33) : 40;
    const h = flat ? 49 : body.h;
    // every other figure stands on the left
    const left = at % 2 === 1;
    const frame = { x: left ? body.x : body.x + body.w - w, y: body.y, w, h };
    const side = {
      ...body,
      x: left ? body.x + w + 2 : body.x,
      w: body.w - w - 2,
    };
    parts.push(
      panel(frame, { fill: "#ffffff", stroke: look.tones[kind], strokeW: 4, radius: 4 }),
      ...mediaParts(m, { x: frame.x + 0.8, y: frame.y + 1.4, w: w - 1.6, h: h - 2.8 }),
    );
    if (flat)
      parts.push(
        picture(ARTS[kind][1 + (at % (ARTS[kind].length - 1))]!, frame.x + w / 2 - 6, 71, 12),
      );
    if (game) {
      const rest = s.blocks.length ? 28 : 0;
      const room = { ...side, h: side.h - rest };
      if (s.blocks.length) {
        const end = take(fill(s.blocks, room, look, measure), room);
        parts.push(
          ...ticket(game, { ...side, y: Math.max(end + 2, side.y + side.h - 28), h: 26 }, look),
        );
      } else {
        parts.push(
          picture(at % 4 < 2 ? "girl" : "boy", side.x + side.w / 2 - 10, side.y + 2, 20),
          ...ticket(game, { ...side, y: side.y + 41, h: 32 }, look),
        );
      }
    } else take(fill(s.blocks, side, look, measure), side);
  } else if (s.game && !s.blocks.length) {
    if (s.game.kind === "race") parts.push(...race(s.game, look));
    else {
      const q = firstQuestion(s.game, look, measure);
      parts.push(...q.parts);
      fits = q.ok;
    }
  } else {
    const rest = game ? 24 : 0;
    const room = { ...body, h: body.h - rest };
    const notes = s.blocks.filter((b) => b.kind === "nho");
    const row = notes.some((b) => b.lines.length > 1 && b.lines.length < 5);
    const cards = row ? fill(s.blocks, room, look, measure, true) : null;
    const narrow = { ...room, w: body.w - 23 };
    const broad = s.blocks.some((b) => b.rows && b.rows[0]!.length > 6);
    const beside = fill(s.blocks, narrow, look, measure);
    if (cards && cards.end <= room.y + room.h && cards.size >= 28) take(cards, room);
    else if (!game && !broad && beside.end <= room.y + room.h && beside.size >= 28) {
      take(beside, narrow);
      // people and things in turn, now and then the picture of the topic
      const list = [...ARTS[kind].slice(1), topic[at % topic.length]!];
      const pic = list[at % list.length]!;
      const px = body.x + body.w - 21;
      if (look.dark && !["boy", "girl", "teacher", "team"].includes(pic))
        parts.push(panel({ x: px - 0.5, y: 45, w: 22, h: 40 }, { fill: "#ffffff" }));
      parts.push(picture(pic, px, 46.5, 21));
    } else {
      const one = fill(s.blocks, room, look, measure);
      const cut = s.blocks.findIndex((b) => b.kind === "giai");
      const half = { ...room, w: (room.w - 3) / 2 };
      const right = { ...half, x: room.x + half.w + 3 };
      const [q, a] =
        !game && cut > 0 && one.size < 28
          ? [s.blocks.slice(0, cut), s.blocks.slice(cut)].map((b, i) =>
              fill(b, i ? right : half, look, measure),
            )
          : [];
      // a long problem: the question on the left, its solution on the right
      if (
        q &&
        a &&
        Math.min(q.size, a.size) > one.size &&
        q.end <= room.y + room.h &&
        a.end <= room.y + room.h
      ) {
        take(q, half);
        parts.push(
          panel(
            { x: right.x - 1.7, y: room.y + 2, w: 0.5, h: room.h - 4 },
            { fill: look.tones[kind], radius: 50 },
          ),
        );
        const left = size;
        take(
          {
            ...a,
            parts: a.parts.map((p, i) =>
              i || p.anim !== "immediate" ? p : { ...p, anim: "enter" },
            ),
          },
          right,
        );
        size = Math.min(size, left);
      } else take(one, room);
    }
    if (game) parts.push(...ticket(game, { ...body, y: body.y + body.h - 22, h: 22 }, look));
  }
  return {
    slide: slideOf(parts, id, { ...(notes ? { notes } : {}), ...(game ? { game } : {}) }),
    fits,
    size,
  };
}
function slideOf(parts: Part[], id: IdFactory, more: Partial<Slide> = {}): Slide {
  const elements = parts.map((p) => ({ ...p, id: id() }));
  return { id: id(), layout: "blank", elements, order: elements.map((e) => e.id), ...more };
}

/** colours of the sections, one after another */
const TURNS: Kind[] = ["know", "example", "work", "apply", "act"];
const HOME = /^Về nhà:?\s*/;
/** "Về nhà: a; b." → the tasks, one a card */
function tasksOf(lesson: SampleLesson, next: string | undefined): string[] {
  const line = lesson.parts
    .flatMap((p) => p.slides.flatMap((s) => s.blocks.flatMap((b) => b.lines)))
    .find((l) => HOME.test(l));
  const own = (line ?? "Về nhà: xem lại bài; làm bài tập SGK.")
    .replace(HOME, "")
    .replace(/\.$/, "")
    .split(/;\s+/)
    .map((t) => t.charAt(0).toLocaleUpperCase("vi") + t.slice(1));
  return [
    ...own,
    ...(own.length < 3 && !own.some((t) => t.startsWith("Đọc trước"))
      ? [next ? `Đọc trước ${next}` : "Ôn lại cả chương"]
      : []),
  ].slice(0, 3);
}

export function sampleContent(
  lesson: SampleLesson,
  about: SampleAbout,
  measure: Measure,
  o: SampleOptions = SAMPLE_DEFAULTS,
  id: IdFactory = randomId,
): SlideContent {
  const look = about.look ?? lookAt(about.place);
  const topic = topicOf(about.chapterId, about.nth);
  const page = (parts: Part[], notes?: string) => slideOf(parts, id, notes ? { notes } : {});
  const sections = lesson.parts.flatMap((p) => p.title.match(/^\d+\. (.*)$/)?.[1] ?? []);
  let at = 0;
  const activities = lesson.parts.map((p) => {
    const slides: Slide[] = [];
    if (p === lesson.parts[0])
      slides.push(
        page(welcome(look)),
        page(cover(look, topic, about.title, about.chapter, about.about, measure)),
      );
    const [, n, title] = p.title.match(/^(\d+)\. (.*)$/) ?? [];
    if (n && title)
      slides.push(
        page(
          section(
            look,
            n,
            title,
            topic[Number(n) % 2 ? 0 : 1] ?? topic[0]!,
            TURNS[(Number(n) - 1) % 5]!,
            measure,
          ),
        ),
      );
    for (const s of p.slides) {
      at += 1;
      // homework has a slide of its own at the end
      const blocks = s.blocks
        .map((b) => ({ ...b, lines: b.lines.filter((l) => !HOME.test(l)) }))
        .filter((b) => b.lines.length || b.rows || b.vartable);
      const own = { ...s, blocks, title: s.title.replace("Ghi nhớ và dặn dò", "Ghi nhớ") };
      slides.push(sampleSlide(own, p.title, measure, o, id, { look, topic, at }).slide);
    }
    if (p.title === "Khởi động" && sections.length > 1)
      slides.push(
        page([
          ...heading(look, "know", "Mục lục", "Nội dung bài học", measure),
          ...contents(look, sections, topic, measure),
        ]),
      );
    if (p.title === "Tổng kết")
      slides.push(
        page([
          ...heading(look, "end", "Về nhà", "Hướng dẫn về nhà", measure),
          ...homework(look, tasksOf(lesson, about.next), look.body.y, measure),
        ]),
        page(thanks(look)),
      );
    return { id: id(), title: p.title, slides };
  });
  return {
    kind: "slides",
    version: SLIDE_CONTENT_VERSION,
    activities: activities.map((a) => ({
      ...a,
      slides: a.slides.map((s) => ({
        ...s,
        bg: look.bg,
        elements: s.elements.map((e) =>
          (e.type === "title" || e.type === "text") && !e.color
            ? { ...e, color: e.type === "title" ? look.title : look.text }
            : e,
        ),
      })),
    })),
    theme: { id: `mau-${look.id}`, bg: look.bg, title: look.title, text: look.text },
  };
}

export function sampleStats(lesson: SampleLesson) {
  const slides = lesson.parts.flatMap((p) => p.slides);
  return {
    slides:
      slides.length +
      (lesson.parts.filter((p) => /^\d+\. /.test(p.title)).length > 1 ? 5 : 4) +
      lesson.parts.filter((p) => /^\d+\. /.test(p.title)).length,
    games: slides.filter((s) => s.game).length,
    questions: slides.reduce((n, s) => n + (s.game?.questions.length ?? 0), 0),
    models: slides.reduce(
      (n, s) =>
        n + (s.media?.kind === "3d" ? 1 : s.media?.kind === "cot" ? s.media.cols.length : 0),
      0,
    ),
    live: slides.filter((s) => s.media?.kind === "graph" || s.media?.kind === "trig").length,
    films: slides.filter((s) => s.media?.kind === "video" || s.media?.kind === "ggb").length,
  };
}
