// What the teacher writes over a slide while presenting. Points are in a 1600 × 900 box laid over
// the slide, so the writing stays in place at any screen size. Kept only while the show is open.
export const INK_W = 1600;
export const INK_H = 900;
export interface Stroke {
  points: [number, number][];
  color: string;
  width: number;
  /** highlighter */
  wide?: boolean;
}

/** A smooth path through the points (curves between midpoints); one tap is a dot. */
export function strokePath(points: Stroke["points"]): string {
  const n = (v: number) => Math.round(v * 10) / 10;
  const [first, ...rest] = points;
  if (!first) return "";
  const at = ([x, y]: [number, number]) => `${n(x)} ${n(y)}`;
  if (!rest.length) return `M${at(first)}l0.1 0`;
  let d = `M${at(first)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]!;
    const [u, v] = points[i + 1]!;
    d += `Q${at([x, y])} ${at([(x + u) / 2, (y + v) / 2])}`;
  }
  return `${d}L${at(points[points.length - 1]!)}`;
}

function distance(p: [number, number], a: [number, number], b: [number, number]): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = dx * dx + dy * dy;
  const t = len ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
/** The eraser takes away whole strokes it touches. */
export function eraseAt(strokes: Stroke[], p: [number, number], reach = 16): Stroke[] {
  const left = strokes.filter(
    (s) => !s.points.some((a, i) => distance(p, a, s.points[i + 1] ?? a) <= reach + s.width / 2),
  );
  return left.length === strokes.length ? strokes : left;
}

/** m:ss */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Someone not called yet; when all have been, a new round starts (never the same one twice running). */
export function pickName<T extends { id: string }>(
  list: T[],
  called: string[],
  random: () => number = Math.random,
): { who: T; called: string[] } | null {
  if (!list.length) return null;
  const done = new Set(called);
  let free = list.filter((s) => !done.has(s.id));
  let round = called;
  if (!free.length) {
    round = [];
    const last = called[called.length - 1];
    free = list.length > 1 ? list.filter((s) => s.id !== last) : list;
  }
  const who = free[Math.floor(random() * free.length)]!;
  return { who, called: [...round, who.id] };
}
