// Corners that can be pulled on figures already on the board (pure): an edge made longer or
// shorter, another angle. A solid stays a solid (it still turns), its broken lines are found anew;
// what "Dựng hình" hung on its sides follows through settle(). Only the strokes on the board
// change: the ready figure itself is made fresh every time.
import { isWords, type BoardStroke } from "./board";
import { isLetter } from "./shapes";
import { pullCorner, refit, solidCorners } from "./solids";

export interface Corner {
  x: number;
  y: number;
  /** the strokes of its figure */
  ids: string[];
  /** which corner of a solid; −1 on a flat figure */
  i: number;
}
const MOST = 14;
const same = (x: number, y: number, p: readonly number[], i: number) =>
  Math.abs(p[i]! - x) < 1.6 && Math.abs(p[i + 1]! - y) < 1.6;
const straight = (s: BoardStroke) => !!s.s && !s.e && !s.o && !isWords(s) && s.p.length >= 4;

export function cornersIn(strokes: readonly BoardStroke[]): Corner[] {
  const figures = new Map<string, BoardStroke[]>();
  for (const s of strokes) {
    if (s.e) continue;
    const key = s.o ? `o${s.o.n}` : s.g ? `g${s.g}` : s.id;
    if (figures.has(key)) figures.get(key)!.push(s);
    else figures.set(key, [s]);
  }
  return [...figures.values()].flatMap((l): Corner[] => {
    const ids = l.map((s) => s.id);
    if (l[0]!.o) return solidCorners(l[0]!.o).map(([x, y], i) => ({ x, y, ids, i }));
    const out: Corner[] = [];
    for (const s of l) {
      if (!straight(s)) continue;
      for (let k = 0; k < s.p.length; k += 2) {
        const [x, y] = [s.p[k]!, s.p[k + 1]!];
        if (!out.some((c) => same(c.x, c.y, [x, y], 0))) out.push({ x, y, ids, i: -1 });
        // a table, a graph: not a figure with corners
        if (out.length > MOST) return [];
      }
    }
    return out;
  });
}
export function cornerNear(all: readonly Corner[], x: number, y: number, reach = 24) {
  let best: Corner | null = null;
  for (const c of all) {
    const d = Math.hypot(c.x - x, c.y - y);
    if (d <= reach) [reach, best] = [d, c];
  }
  return best;
}
/** The strokes changed when this corner is pulled to (x, y). */
export function pull(
  strokes: readonly BoardStroke[],
  c: Corner,
  x: number,
  y: number,
): BoardStroke[] {
  const mine = strokes.filter((s) => c.ids.includes(s.id));
  if (c.i >= 0) return mine.flatMap((s) => (s.o ? [refit(s, pullCorner(s.o, c.i, x, y))] : []));
  // along a side it belongs to: that side only grows or shrinks
  let near = 9;
  const goal = [x, y] as const;
  for (const s of mine) {
    if (!straight(s)) continue;
    for (let k = 0; k < s.p.length; k += 2) {
      if (!same(c.x, c.y, s.p, k)) continue;
      for (const j of [k - 2, k + 2]) {
        const [u, v] = [s.p[j], s.p[j + 1]];
        if (u === undefined || v === undefined) continue;
        const l = Math.hypot(c.x - u, c.y - v);
        if (l < 8) continue;
        const [ux, uy] = [(c.x - u) / l, (c.y - v) / l];
        const t = (goal[0] - u) * ux + (goal[1] - v) * uy;
        const away = Math.abs((goal[0] - u) * uy - (goal[1] - v) * ux);
        if (t < 10 || away >= near) continue;
        [near, x, y] = [away, u + ux * t, v + uy * t];
      }
    }
  }
  [x, y] = [Math.round(x * 2) / 2, Math.round(y * 2) / 2];
  const [dx, dy] = [x - c.x, y - c.y];
  /** the letter that stands at this corner */
  const letter = mine
    .filter((s) => isLetter(s.t))
    .map((s) => ({
      s,
      d: Math.hypot(s.p[0]! + 7.5 * s.t!.length - c.x, s.p[1]! + 17 - c.y),
    }))
    .sort((a, b) => a.d - b.d)[0];
  return mine.flatMap((s) => {
    if (letter && s === letter.s && letter.d < 40)
      return [{ ...s, p: [s.p[0]! + dx, s.p[1]! + dy] }];
    if (!straight(s)) return [];
    let any = false;
    const p = [...s.p];
    for (let k = 0; k < p.length; k += 2)
      if (same(c.x, c.y, s.p, k)) [any, p[k], p[k + 1]] = [true, x, y];
    return any ? [{ ...s, p }] : [];
  });
}
