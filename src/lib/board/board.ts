// "Sửa bài": an exam's questions beside a whiteboard, every question with its own writing. Pure.
import { z } from "zod";
import { questionBodySchema, type QuestionBody } from "@/lib/exam/questions";

/** The question's sheet and the whiteboard keep their own widths, so a wider column is a zoom. */
export const PANE_W = { q: 620, b: 1000 } as const;
export type Pane = keyof typeof PANE_W;
/** The rough sheet after the last question. */
/** The board without a question: beside the questions of an exam, or all there is ("Bảng trắng"). */
export const SCRATCH = "nhap";
export const MAX_ITEMS = 150;

export const SOLIDS = [
  "tetra",
  "pyramid",
  "pyra",
  "pyrq",
  "pyrt",
  "prism",
  "box",
  "cube",
  "cylinder",
  "cone",
  "sphere",
] as const;
export type SolidKind = (typeof SOLIDS)[number];
export const GEO_KINDS = [
  // points: free, on a line or circle, in the middle, where two lines meet
  "pt",
  "on",
  "mid",
  "meet",
  // lines
  "seg",
  "line",
  "par",
  "perp",
  "circ",
  // what goes with them: a point's name, the mark of a right angle
  "name",
  "right",
] as const;
export type GeoKind = (typeof GEO_KINDS)[number];

export const strokeSchema = z.object({
  id: z.string().min(1).max(24),
  /** x, y, x, y… */
  p: z.array(z.number().finite()).min(2).max(8000),
  c: z.string().regex(/^#[0-9a-f]{6}$/i),
  w: z.number().min(1).max(60),
  /** highlighter */
  m: z.literal(1).optional(),
  /** straight between its points (figures); otherwise a curve through them */
  s: z.literal(1).optional(),
  /** broken line (hidden edges) */
  d: z.literal(1).optional(),
  /** arrow head at the end; 2: at both ends */
  a: z.union([z.literal(1), z.literal(2)]).optional(),
  /** pieces of one figure move together */
  g: z.string().max(24).optional(),
  /** words, their top left corner at p, letters w high */
  t: z.string().min(1).max(300).optional(),
  /** a formula, words with TeX between dollars, letters w high; `t` says it plainly */
  x: z.string().min(1).max(800).optional(),
  /** width and height of the formula, as measured when it was put down */
  b: z.tuple([z.number().min(1).max(4000), z.number().min(1).max(4000)]).optional(),
  /** the pen's pressure at each point, percent of w */
  f: z.array(z.number().int().min(5).max(300)).max(4000).optional(),
  /** "Dựng hình": what this piece is and what it hangs on (geo.ts) */
  e: z
    .object({
      k: z.enum(GEO_KINDS),
      of: z.array(z.string().max(24)).max(3),
      v: z.array(z.number().finite()).max(4).optional(),
    })
    .optional(),
  /** one piece of a solid that can still be turned (solids.ts) */
  o: z
    .object({
      /** the same for every piece of the solid */
      n: z.string().max(24),
      k: z.enum(SOLIDS),
      i: z.number().int().min(0).max(80),
      /** turned about its axis, looked at from this height, turned on the board */
      a: z.number().finite(),
      b: z.number().min(-1.6).max(1.6),
      z: z.number().finite(),
      /** its middle, and the size of base and height */
      c: z.tuple([z.number().finite(), z.number().finite()]),
      r: z.tuple([z.number().min(0).max(5000), z.number().min(0).max(5000)]),
      /** with height and diagonals of the base */
      x: z.literal(1).optional(),
      /** corners pulled by hand: all of them, in the units of solids.ts */
      v: z
        .array(z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]))
        .max(8)
        .optional(),
    })
    .optional(),
});
export type BoardStroke = z.infer<typeof strokeSchema>;
export type ItemInk = Partial<Record<Pane, BoardStroke[]>>;

const picture = z
  .string()
  .max(400_000)
  .regex(/^(https:\/\/|data:image\/(png|jpeg|webp|gif);base64,)/);
export const boardItemSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  label: z.string().trim().min(1).max(60),
  /** a question read as text; otherwise pictures cut from the file */
  body: questionBodySchema.nullable(),
  pictures: z.array(picture).max(12),
  solution: z.array(picture).max(12),
  /** share of the class that got it wrong, 0–100 (an exam already given) */
  wrong: z.number().min(0).max(100).nullable(),
});
export type BoardItem = z.infer<typeof boardItemSchema>;

export const PAPERS = ["trang", "oli", "xanh"] as const;
export type Paper = (typeof PAPERS)[number];
export const boardStateSchema = z.object({
  ink: z.record(
    z.string().max(40),
    z.object({
      q: z.array(strokeSchema).max(4000).optional(),
      b: z.array(strokeSchema).max(4000).optional(),
    }),
  ),
  /** questions whose key and solution the class may see */
  shown: z.array(z.string().max(40)).max(MAX_ITEMS + 1),
  current: z.string().max(40),
  paper: z.enum(PAPERS),
  /** sheets of a question's whiteboard when more than one; the others are kept as pageKey() */
  pages: z.record(z.string().max(40), z.number().int().min(1).max(60)).optional(),
  /** the sheet open now */
  page: z.number().int().min(1).max(60).optional(),
  /** public key the live messages are signed with (live.ts) */
  pub: z.string().max(400).optional(),
});
export type BoardState = z.infer<typeof boardStateSchema>;
export const MAX_PAGES = 60;
/** Sheet 1 is kept under the question itself, so boards from before there were sheets still open. */
export const pageKey = (q: string, page: number) => (page <= 1 ? q : `${q}~${page}`);
export const pagesOf = (s: Pick<BoardState, "pages">, q: string) => s.pages?.[q] ?? 1;
/** Every sheet of a question's whiteboard that has something on it. */
export const sheetsOf = (s: Pick<BoardState, "pages" | "ink">, q: string): BoardStroke[][] =>
  Array.from({ length: pagesOf(s, q) }, (_, i) => s.ink[pageKey(q, i + 1)]?.b ?? []).filter(
    (l) => l.length,
  );
export const emptyState = (current: string): BoardState => ({
  ink: {},
  shown: [],
  current,
  paper: "trang",
});

export interface BoardSummary {
  id: string;
  title: string;
  at: number;
  count: number;
  /** questions with writing */
  written: number;
  /** link key while students may watch */
  share: string | null;
  /** classes that also find it in their accounts */
  classes?: string[];
}

export const writtenCount = (s: Pick<BoardState, "ink">) =>
  new Set(
    Object.entries(s.ink)
      .filter(([, i]) => i.q?.length || i.b?.length)
      .map(([k]) => k.split("~")[0]!)
      .filter((k) => k !== SCRATCH),
  ).size;

/** What a student may have of a question before the teacher shows the key. */
export function forStudent(item: BoardItem, shown: boolean): BoardItem {
  if (shown) return { ...item, wrong: null };
  return {
    ...item,
    wrong: null,
    solution: [],
    body: item.body && { ...item.body, explanation: "", data: withoutKey(item.body) },
  };
}
function withoutKey(body: QuestionBody): QuestionBody["data"] {
  const d = body.data;
  if (d.kind === "mcq") return { ...d, correct: null };
  if (d.kind === "tf") return { ...d, correct: [null, null, null, null] };
  return { ...d, answers: [] };
}
export const hasKey = (i: BoardItem) => {
  if (i.solution.length || i.body?.explanation.trim()) return true;
  const d = i.body?.data;
  return !d
    ? false
    : d.kind === "mcq"
      ? d.correct !== null
      : d.kind === "tf"
        ? d.correct.some((c) => c !== null)
        : d.answers.some((a) => a.trim());
};

/** A copy with ids of its own; what its pieces hang on is kept only when it was copied too. */
export function cloneStrokes(
  list: readonly BoardStroke[],
  newId: () => string,
  dx = 0,
  dy = 0,
): BoardStroke[] {
  const ids = new Map<string, string>();
  const as = (id: string) => ids.get(id) ?? ids.set(id, newId()).get(id)!;
  const mine = new Set(list.map((s) => s.id));
  // "id#2": the third side of a figure
  const part = (x: string) => x.split("#") as [string, string?];
  return list.map((s) => {
    const { g, e, o, ...rest } = s;
    return {
      ...rest,
      id: as(s.id),
      p: s.p.map((v, i) => v + (i % 2 ? dy : dx)),
      ...(g ? { g: as(`g${g}`) } : {}),
      ...(e && e.of.every((x) => mine.has(part(x)[0]))
        ? {
            e: {
              ...e,
              of: e.of.map((x) => {
                const [id, side] = part(x);
                return side === undefined ? as(id) : `${as(id)}#${side}`;
              }),
            },
          }
        : {}),
      ...(o
        ? { o: { ...o, n: as(`o${o.n}`), c: [o.c[0] + dx, o.c[1] + dy] as [number, number] } }
        : {}),
    };
  });
}

/** "Hình của tôi": a piece of a board kept to be used again, its top left corner at 0, 0. */
export const keptSchema = z.object({
  id: z.string().min(1).max(24),
  name: z.string().trim().min(1).max(60),
  s: z.array(strokeSchema).min(1).max(600),
});
export type Kept = z.infer<typeof keptSchema>;
export const MAX_KEPT = 60;

/** What happens on the board, for the undo list, saving and the students watching. */
export type BoardOp =
  | { k: "add"; q: string; pane: Pane; s: BoardStroke[] }
  | { k: "del"; q: string; pane: Pane; ids: string[] }
  /** strokes changed in place (moved, stretched, another colour) */
  | { k: "set"; q: string; pane: Pane; s: BoardStroke[] };

export function applyOp(ink: BoardState["ink"], op: BoardOp): BoardState["ink"] {
  const item = ink[op.q] ?? {};
  const now = item[op.pane] ?? [];
  let next: BoardStroke[];
  if (op.k === "add") {
    const have = new Set(now.map((s) => s.id));
    const fresh = op.s.filter((s) => !have.has(s.id));
    if (!fresh.length) return ink;
    next = [...now, ...fresh];
  } else if (op.k === "set") {
    const to = new Map(op.s.map((s) => [s.id, s]));
    if (!now.some((s) => to.has(s.id))) return ink;
    next = now.map((s) => to.get(s.id) ?? s);
  } else {
    const gone = new Set(op.ids);
    next = now.filter((s) => !gone.has(s.id));
    if (next.length === now.length) return ink;
  }
  return { ...ink, [op.q]: { ...item, [op.pane]: next } };
}

const round = (v: number) => Math.round(v * 2) / 2;
/** How far a point is from a piece of a line. */
export function off(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const [dx, dy] = [bx - ax, by - ay];
  const len = dx * dx + dy * dy;
  const t = len ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
/** Drops points that do not change the look of a line (a pen gives hundreds a second). */
export const thin = (p: number[], keep = 0.5): number[] => thinPen(p, undefined, keep).p;
/** The same for a line with pressure: points where the width changes stay too. */
export function thinPen(
  p: readonly number[],
  f?: readonly number[],
  keep = 0.5,
): { p: number[]; f?: number[] } {
  const n = p.length / 2;
  if (n <= 2) return { p: p.map(round), ...(f ? { f: [...f] } : {}) };
  const on = new Uint8Array(n);
  on[0] = on[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      let d = off(p[i * 2]!, p[i * 2 + 1]!, p[a * 2]!, p[a * 2 + 1]!, p[b * 2]!, p[b * 2 + 1]!);
      if (f)
        d = Math.max(
          d,
          (Math.abs(f[i]! - f[a]! - ((f[b]! - f[a]!) * (i - a)) / (b - a)) / 5) * keep,
        );
      if (d > far) [far, at] = [d, i];
    }
    if (far > keep) {
      on[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out: number[] = [];
  const w: number[] = [];
  for (let i = 0; i < n && out.length < 8000; i++)
    if (on[i]) {
      out.push(round(p[i * 2]!), round(p[i * 2 + 1]!));
      if (f) w.push(f[i]!);
    }
  return { p: out, ...(f ? { f: w } : {}) };
}

/** The way from a corner that is farthest from the lines meeting there: for the corner's name. */
export function freeWay(lines: readonly number[], like = -Math.PI / 4): number {
  let best = like;
  let most = -Infinity;
  for (let i = 0; i < 24; i++) {
    const a = like + (i * Math.PI) / 12;
    let gap = Math.PI;
    for (const l of lines) gap = Math.min(gap, Math.acos(Math.cos(a - l)));
    // beyond a right angle more room does not help; then the usual side
    const worth = Math.min(gap, 1.4) + 0.12 * Math.cos(a - like);
    if (worth > most + 1e-9) [most, best] = [worth, a];
  }
  return best;
}

export const isWords = (s: BoardStroke) => s.t !== undefined || s.x !== undefined;
/** Width and height of words or a formula. */
export const wordsSize = (s: BoardStroke): [number, number] =>
  s.x !== undefined
    ? (s.b ?? [s.w * 4, s.w * 1.4])
    : [(s.t?.length ?? 0) * s.w * 0.56 + 4, s.w * 1.3];

export function touched(strokes: readonly BoardStroke[], x: number, y: number, reach = 10) {
  return strokes
    .filter((s) => {
      if (isWords(s)) {
        const [w, h] = wordsSize(s);
        return x > s.p[0]! - 6 && x < s.p[0]! + w + 2 && y > s.p[1]! - 4 && y < s.p[1]! + h;
      }
      const r = reach + s.w / 2;
      if (s.p.length === 2) return Math.hypot(x - s.p[0]!, y - s.p[1]!) <= r;
      for (let i = 0; i + 3 < s.p.length; i += 2)
        if (off(x, y, s.p[i]!, s.p[i + 1]!, s.p[i + 2]!, s.p[i + 3]!) <= r) return true;
      return false;
    })
    .map((s) => s.id);
}

/** The pieces of a curve through every point, sharp corners kept: a line to x, y or a curve to it. */
function pieces(p: readonly number[]): number[][] {
  const n = p.length / 2;
  const f = (v: number) => Math.round(v * 10) / 10;
  /** the direction of the line at point i, zero at a corner */
  const lean = (i: number): [number, number] => {
    if (i === 0 || i === n - 1) return [0, 0];
    const [ax, ay] = [p[i * 2]! - p[i * 2 - 2]!, p[i * 2 + 1]! - p[i * 2 - 1]!];
    const [bx, by] = [p[i * 2 + 2]! - p[i * 2]!, p[i * 2 + 3]! - p[i * 2 + 1]!];
    const [la, lb] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
    if (!la || !lb || (ax * bx + ay * by) / (la * lb) < 0.3) return [0, 0];
    const [tx, ty] = [ax / la + bx / lb, ay / la + by / lb];
    const l = Math.hypot(tx, ty) || 1;
    return [tx / l, ty / l];
  };
  const out: number[][] = [];
  let from = lean(0);
  for (let i = 1; i < n; i++) {
    const [x0, y0, x1, y1] = [p[i * 2 - 2]!, p[i * 2 - 1]!, p[i * 2]!, p[i * 2 + 1]!];
    const to = lean(i);
    const k = Math.hypot(x1 - x0, y1 - y0) / 3;
    if (!from[0] && !from[1] && !to[0] && !to[1]) out.push([x1, y1]);
    else
      out.push([
        f(x0 + from[0] * k),
        f(y0 + from[1] * k),
        f(x1 - to[0] * k),
        f(y1 - to[1] * k),
        x1,
        y1,
      ]);
    from = to;
  }
  return out;
}
const said = (c: readonly number[]) =>
  c.length === 2 ? `L${c[0]} ${c[1]}` : `C${c[0]} ${c[1]} ${c[2]} ${c[3]} ${c[4]} ${c[5]}`;
/** A piece from (x, y) cut at t: the part before and the part after. */
function cutPiece(x: number, y: number, c: readonly number[], t: number): [number[], number[]] {
  const f = (v: number) => Math.round(v * 100) / 100;
  const mix = (a: readonly number[], b: readonly number[]) => [
    f(a[0]! + (b[0]! - a[0]!) * t),
    f(a[1]! + (b[1]! - a[1]!) * t),
  ];
  if (c.length === 2) return [mix([x, y], c), [...c]];
  const [a, b, d] = [c.slice(0, 2), c.slice(2, 4), c.slice(4)];
  const [q, r, s] = [mix([x, y], a), mix(a, b), mix(b, d)];
  const [u, v] = [mix(q, r), mix(r, s)];
  const m = mix(u, v);
  return [
    [...q, ...u, ...m],
    [...v, ...s, ...d],
  ];
}
/** A curve through every point, sharp corners kept; two points are a straight line. */
export function pathOf(p: readonly number[], straight = false): string {
  const n = p.length / 2;
  if (n < 2) return `M${p[0]} ${p[1]}l0.1 0`;
  if (straight) {
    let d = `M${p[0]} ${p[1]}`;
    for (let i = 2; i + 1 < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`;
    return p[0] === p[p.length - 2] && p[1] === p[p.length - 1] ? `${d}Z` : d;
  }
  return `M${p[0]} ${p[1]}${pieces(p).map(said).join("")}`;
}
/** A line with pressure as paths of one width each; their round ends hide the seams. */
export function runsOf(s: Pick<BoardStroke, "p" | "f" | "w">): { d: string; w: number }[] {
  const f = s.f ?? [];
  const at = (i: number) => f[i] ?? 100;
  if (s.p.length < 4) return [{ d: pathOf(s.p), w: (s.w * at(0)) / 100 }];
  const out: { d: string; w: number }[] = [];
  let last = 0;
  let [x, y] = [s.p[0]!, s.p[1]!];
  pieces(s.p).forEach((whole, i) => {
    // cut fine enough that one width goes over into the next unseen
    const n = Math.max(1, Math.min(24, Math.ceil(Math.abs(at(i + 1) - at(i)) / 5)));
    let rest = whole;
    for (let k = 0; k < n; k++) {
      const [c, after] = k === n - 1 ? [rest, rest] : cutPiece(x, y, rest, 1 / (n - k));
      const w = at(i) + ((at(i + 1) - at(i)) * (k + 0.5)) / n;
      const step = Math.max(1, Math.round(w / 4));
      if (step === last) out[out.length - 1]!.d += said(c);
      else out.push({ d: `M${x} ${y}${said(c)}`, w: Math.round(s.w * step * 4) / 100 });
      last = step;
      [x, y] = [c[c.length - 2]!, c[c.length - 1]!];
      rest = after;
    }
  });
  return out;
}

export function lowest(strokes: readonly BoardStroke[]): number {
  let y = 0;
  for (const s of strokes) {
    if (isWords(s)) y = Math.max(y, s.p[1]! + wordsSize(s)[1]);
    else for (let i = 1; i < s.p.length; i += 2) y = Math.max(y, s.p[i]!);
  }
  return y;
}
/** The two sides of an arrow head at the end (or the start) of a line. */
export function headOf(p: readonly number[], w: number, start = false): string {
  const n = p.length;
  const [tx, ty] = start ? [p[0]!, p[1]!] : [p[n - 2]!, p[n - 1]!];
  const [fx, fy] = start ? [p[2]!, p[3]!] : [p[n - 4]!, p[n - 3]!];
  const a = Math.atan2(ty - fy, tx - fx);
  const l = 9 + w * 2.2;
  const side = (t: number) =>
    `${Math.round((tx - l * Math.cos(a + t)) * 10) / 10} ${Math.round((ty - l * Math.sin(a + t)) * 10) / 10}`;
  return `M${side(0.42)}L${tx} ${ty}L${side(-0.42)}`;
}

/** A ruled line nearly level or upright is made so. */
export function ruled(x0: number, y0: number, x1: number, y1: number): number[] {
  const slope = Math.abs(Math.atan2(y1 - y0, x1 - x0));
  const near = 0.05;
  if (slope < near || Math.PI - slope < near) return [x0, y0, x1, y0];
  if (Math.abs(slope - Math.PI / 2) < near) return [x0, y0, x0, y1];
  return [x0, y0, x1, y1];
}

/** Dark ink on the green board is drawn in chalk colours; what is saved stays the same. */
const CHALK: Record<string, string> = {
  "#0f172a": "#ffffff",
  "#1d4ed8": "#93c5fd",
  "#dc2626": "#fda4af",
  "#15803d": "#fde047",
};
export const inkColor = (c: string, paper: Paper) => (paper === "xanh" ? (CHALK[c] ?? c) : c);
