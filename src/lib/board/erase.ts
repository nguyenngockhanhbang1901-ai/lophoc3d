// Rubbing out part of a line (pure): what the eraser passed over goes, the rest stays as lines of
// their own.
import { isWords, off, thinPen, wordsSize, type BoardStroke } from "./board";

const STEP = 2.5;
/**
 * The stroke after an eraser of radius r went along `way` (x, y, x, y…); null when not touched.
 * Words and formulas go whole.
 */
export function cutStroke(
  s: BoardStroke,
  way: readonly number[],
  r: number,
  newId: () => string,
): BoardStroke[] | null {
  const under = (x: number, y: number, more = 0) => {
    if (way.length < 4) return Math.hypot(x - way[0]!, y - way[1]!) <= r + more;
    for (let i = 0; i + 3 < way.length; i += 2)
      if (off(x, y, way[i]!, way[i + 1]!, way[i + 2]!, way[i + 3]!) <= r + more) return true;
    return false;
  };
  if (isWords(s)) {
    const [w, h] = wordsSize(s);
    const [x, y] = [s.p[0]!, s.p[1]!];
    for (let i = 0; i + 1 < way.length; i += 2)
      if (way[i]! > x && way[i]! < x + w && way[i + 1]! > y && way[i + 1]! < y + h) return [];
    return null;
  }
  const n = s.p.length / 2;
  const edge = s.w * 0.3;
  if (n < 2) return under(s.p[0]!, s.p[1]!, edge) ? [] : null;
  // far away: nothing to look at closely
  let near = false;
  for (let i = 0; !near && i + 3 < s.p.length; i += 2) {
    const long = Math.hypot(s.p[i + 2]! - s.p[i]!, s.p[i + 3]! - s.p[i + 1]!);
    near = under((s.p[i]! + s.p[i + 2]!) / 2, (s.p[i + 1]! + s.p[i + 3]!) / 2, long / 2 + edge);
  }
  if (!near) return null;

  type Run = { p: number[]; f: number[]; first: boolean; last: boolean };
  const runs: Run[] = [];
  let now: Run | null = null;
  let hit = false;
  const put = (x: number, y: number, f: number, first: boolean, last: boolean) => {
    if (under(x, y, edge)) {
      hit = true;
      now = null;
      return;
    }
    if (!now) runs.push((now = { p: [], f: [], first, last: false }));
    now.p.push(x, y);
    now.f.push(f);
    now.last = last;
  };
  const f = (i: number) => s.f?.[i] ?? 100;
  put(s.p[0]!, s.p[1]!, f(0), true, false);
  for (let i = 1; i < n; i++) {
    const [x0, y0, x1, y1] = [s.p[i * 2 - 2]!, s.p[i * 2 - 1]!, s.p[i * 2]!, s.p[i * 2 + 1]!];
    const k = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / STEP));
    for (let j = 1; j <= k; j++) {
      const t = j / k;
      put(
        x0 + (x1 - x0) * t,
        y0 + (y1 - y0) * t,
        Math.round(f(i - 1) + (f(i) - f(i - 1)) * t),
        false,
        i === n - 1 && j === k,
      );
    }
  }
  if (!hit) return null;
  const { f: _f, a, e: _e, o: _o, id: _id, p: _p, ...look } = s;
  void [_f, _e, _o, _id, _p];
  return runs.flatMap((x): BoardStroke[] => {
    let long = 0;
    for (let i = 2; i < x.p.length; i += 2)
      long += Math.hypot(x.p[i]! - x.p[i - 2]!, x.p[i + 1]! - x.p[i - 1]!);
    if (long < 3) return [];
    const t = thinPen(x.p, s.f ? x.f : undefined);
    // an arrow head stays with the end it was on
    const head = a && x.last ? (a === 2 && x.first ? 2 : 1) : undefined;
    return [
      { ...look, id: newId(), p: t.p, ...(t.f ? { f: t.f } : {}), ...(head ? { a: head } : {}) },
    ];
  });
}

/** Which strokes a loop drawn by hand takes: those mostly inside it. */
export function insideLoop(strokes: readonly BoardStroke[], loop: readonly number[]): string[] {
  const n = loop.length / 2;
  const has = (x: number, y: number) => {
    let on = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [xi, yi, xj, yj] = [loop[i * 2]!, loop[i * 2 + 1]!, loop[j * 2]!, loop[j * 2 + 1]!];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
    }
    return on;
  };
  return strokes
    .filter((s) => {
      if (isWords(s)) {
        const [w, h] = wordsSize(s);
        return has(s.p[0]! + w / 2, s.p[1]! + h / 2);
      }
      let [all, inside] = [0, 0];
      const look = (x: number, y: number) => {
        all++;
        if (has(x, y)) inside++;
      };
      look(s.p[0]!, s.p[1]!);
      for (let i = 2; i + 1 < s.p.length; i += 2) {
        const [x0, y0, x1, y1] = [s.p[i - 2]!, s.p[i - 1]!, s.p[i]!, s.p[i + 1]!];
        const k = Math.max(1, Math.min(20, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 12)));
        for (let j = 1; j <= k; j++) look(x0 + ((x1 - x0) * j) / k, y0 + ((y1 - y0) * j) / k);
      }
      return inside / all >= 0.65;
    })
    .map((s) => s.id);
}
/** Dragged from corner to corner, not round something: the old way, a frame. */
export function isDiagonal(way: readonly number[]): boolean {
  let long = 0;
  for (let i = 2; i < way.length; i += 2)
    long += Math.hypot(way[i]! - way[i - 2]!, way[i + 1]! - way[i - 1]!);
  const far = Math.hypot(way[way.length - 2]! - way[0]!, way[way.length - 1]! - way[1]!);
  return long < far * 1.25;
}
