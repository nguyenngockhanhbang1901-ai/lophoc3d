// The graph of a function as strokes of the board: axes, ticks and one curve. Pure.
import { curveOf, parseFormula, ticks } from "@/lib/slides/graph";
import { thin } from "./board";
import type { Piece } from "./shapes";

export interface GraphAsk {
  expr: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}
/** Drawn in a box w wide at (x, y); null when the formula cannot be read. */
export function graphPieces(
  g: GraphAsk,
  x: number,
  y: number,
  w: number,
  axes = true,
): { pieces: Piece[]; curve: Piece[] } | string {
  const f = parseFormula(g.expr);
  if (!f.ok) return f.error;
  if (f.params.length) return `Chưa biết ${f.params.join(", ")}: hãy thay bằng số`;
  if (!(g.xMax > g.xMin && g.yMax > g.yMin)) return "Khoảng x hoặc y chưa đúng";
  const k = w / (g.xMax - g.xMin);
  const h = Math.min(1600, k * (g.yMax - g.yMin));
  const ky = h / (g.yMax - g.yMin);
  const X = (v: number) => Math.round((x + (v - g.xMin) * k) * 2) / 2;
  const Y = (v: number) => Math.round((y + (g.yMax - v) * ky) * 2) / 2;
  const pieces: Piece[] = [];
  if (axes) {
    const ox = X(Math.min(g.xMax, Math.max(g.xMin, 0)));
    const oy = Y(Math.min(g.yMax, Math.max(g.yMin, 0)));
    pieces.push(
      { p: [x, oy, x + w + 14, oy], s: 1, a: 1 },
      { p: [ox, y + h, ox, y - 14], s: 1, a: 1 },
      { t: "x", p: [x + w, oy + 8] },
      { t: "y", p: [ox + 10, y - 22] },
      { t: "O", p: [ox - 24, oy + 2] },
    );
    for (const v of ticks(g.xMin, g.xMax)) {
      if (!v || v >= g.xMax || v <= g.xMin) continue;
      pieces.push({ p: [X(v), oy - 5, X(v), oy + 5], s: 1 });
      pieces.push({ t: String(v).replace(".", ","), p: [X(v) - 8, oy + 6] });
    }
    for (const v of ticks(g.yMin, g.yMax)) {
      if (!v || v >= g.yMax || v <= g.yMin) continue;
      pieces.push({ p: [ox - 5, Y(v), ox + 5, Y(v)], s: 1 });
      pieces.push({ t: String(v).replace(".", ","), p: [ox - 30, Y(v) - 13] });
    }
  }
  const curve = curveOf(f.at, {}, g, {})
    .pieces.flatMap((l) => inside(l, g.yMin, g.yMax))
    .filter((l) => l.length > 1)
    .map((l): Piece => ({
      p: thin(
        l.flatMap(([a, b]) => [X(a), Y(b)]),
        0.4,
      ),
    }));
  if (!curve.length) return "Đồ thị không có phần nào trong khoảng này";
  return { pieces, curve };
}

/** The parts of a curve between two heights, cut exactly where it leaves. */
function inside(l: [number, number][], lo: number, hi: number): [number, number][][] {
  const out: [number, number][][] = [];
  let now: [number, number][] = [];
  const end = () => {
    if (now.length) out.push(now);
    now = [];
  };
  l.forEach((p, i) => {
    const q = l[i - 1];
    const ok = p[1] >= lo && p[1] <= hi;
    const was = q && q[1] >= lo && q[1] <= hi;
    if (q && ok !== was) {
      const y = (ok ? q[1] : p[1]) > hi ? hi : lo;
      now.push([q[0] + ((p[0] - q[0]) * (y - q[1])) / (p[1] - q[1]), y]);
    }
    if (ok) now.push(p);
    else end();
  });
  end();
  return out;
}
