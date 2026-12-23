// "Sửa bài": an exam's questions beside a whiteboard, every question with its own writing. Pure.
import { z } from "zod";
import { questionBodySchema, type QuestionBody } from "@/lib/exam/questions";

/** The question's sheet and the whiteboard keep their own widths, so a wider column is a zoom. */
export const PANE_W = { q: 620, b: 1000 } as const;
export type Pane = keyof typeof PANE_W;
/** The rough sheet after the last question. */
export const SCRATCH = "nhap";
export const MAX_ITEMS = 150;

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
  pages: z.record(z.string().max(40), z.number().int().min(1).max(20)).optional(),
  /** the sheet open now */
  page: z.number().int().min(1).max(20).optional(),
  /** public key the live messages are signed with (live.ts) */
  pub: z.string().max(400).optional(),
});
export type BoardState = z.infer<typeof boardStateSchema>;
export const MAX_PAGES = 20;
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
function off(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const [dx, dy] = [bx - ax, by - ay];
  const len = dx * dx + dy * dy;
  const t = len ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
/** Drops points that do not change the look of a line (a pen gives hundreds a second). */
export function thin(p: number[], keep = 0.5): number[] {
  const n = p.length / 2;
  if (n <= 2) return p.map(round);
  const on = new Uint8Array(n);
  on[0] = on[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = off(p[i * 2]!, p[i * 2 + 1]!, p[a * 2]!, p[a * 2 + 1]!, p[b * 2]!, p[b * 2 + 1]!);
      if (d > far) [far, at] = [d, i];
    }
    if (far > keep) {
      on[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (on[i]) out.push(round(p[i * 2]!), round(p[i * 2 + 1]!));
  return out.slice(0, 8000);
}

export function touched(strokes: readonly BoardStroke[], x: number, y: number, reach = 10) {
  return strokes
    .filter((s) => {
      if (s.t !== undefined)
        return (
          x > s.p[0]! - 6 &&
          x < s.p[0]! + s.t.length * s.w * 0.56 + 6 &&
          y > s.p[1]! - 4 &&
          y < s.p[1]! + s.w * 1.3
        );
      const r = reach + s.w / 2;
      if (s.p.length === 2) return Math.hypot(x - s.p[0]!, y - s.p[1]!) <= r;
      for (let i = 0; i + 3 < s.p.length; i += 2)
        if (off(x, y, s.p[i]!, s.p[i + 1]!, s.p[i + 2]!, s.p[i + 3]!) <= r) return true;
      return false;
    })
    .map((s) => s.id);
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
  let d = `M${p[0]} ${p[1]}`;
  let from = lean(0);
  for (let i = 1; i < n; i++) {
    const [x0, y0, x1, y1] = [p[i * 2 - 2]!, p[i * 2 - 1]!, p[i * 2]!, p[i * 2 + 1]!];
    const to = lean(i);
    const k = Math.hypot(x1 - x0, y1 - y0) / 3;
    if (!from[0] && !from[1] && !to[0] && !to[1]) d += `L${x1} ${y1}`;
    else
      d += `C${f(x0 + from[0] * k)} ${f(y0 + from[1] * k)} ${f(x1 - to[0] * k)} ${f(y1 - to[1] * k)} ${x1} ${y1}`;
    from = to;
  }
  return d;
}

export function lowest(strokes: readonly BoardStroke[]): number {
  let y = 0;
  for (const s of strokes) {
    if (s.t !== undefined) y = Math.max(y, s.p[1]! + s.w * 1.3);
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
