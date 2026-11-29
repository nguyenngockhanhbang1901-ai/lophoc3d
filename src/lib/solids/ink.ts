// Pen input on a 3D solid (graphics tablet, interactive board, touch or mouse). Pure parts:
// recognising a held stroke as a segment, polygon or circle (like "quick shape" in drawing apps),
// snapping stroke ends to points of the figure, and turning a snapped shape into exact geometry.
// Screen coordinates are CSS pixels of the model's canvas, y down.
import type { PointSpec, SolidExtra } from "./extras";

export type P2 = readonly [number, number];
export type Shape =
  | { kind: "segment"; a: P2; b: P2 }
  | { kind: "polygon"; vertices: P2[] }
  | { kind: "circle"; center: P2; r: number }
  | { kind: "free"; points: P2[] };

const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Distance from p to segment ab, and where along it (0..1) the nearest point is. */
export function toSegment(p: P2, a: P2, b: P2): { d: number; t: number } {
  const vx = b[0] - a[0],
    vy = b[1] - a[1];
  const l2 = vx * vx + vy * vy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2)) : 0;
  return { d: dist(p, [a[0] + t * vx, a[1] + t * vy]), t };
}
function pathLength(ps: readonly P2[]) {
  let l = 0;
  for (let i = 1; i < ps.length; i++) l += dist(ps[i - 1]!, ps[i]!);
  return l;
}
/** Ramer–Douglas–Peucker simplification of an open path. */
function simplify(ps: readonly P2[], eps: number): P2[] {
  if (ps.length < 3) return [...ps];
  let best = 0,
    idx = 0;
  for (let i = 1; i < ps.length - 1; i++) {
    const d = toSegment(ps[i]!, ps[0]!, ps[ps.length - 1]!).d;
    if (d > best) [best, idx] = [d, i];
  }
  if (best <= eps) return [ps[0]!, ps[ps.length - 1]!];
  return [...simplify(ps.slice(0, idx + 1), eps).slice(0, -1), ...simplify(ps.slice(idx), eps)];
}

/**
 * The clean shape a held stroke stands for. Straight enough → segment; closed and evenly round →
 * circle; closed with 3–8 clear corners → polygon; otherwise the stroke stays free-hand.
 */
export function recognizeStroke(points: readonly P2[]): Shape {
  const ps = points.filter((p, i) => i === 0 || dist(p, points[i - 1]!) > 0.5);
  if (ps.length < 2) return { kind: "free", points: [...points] };
  const first = ps[0]!,
    last = ps[ps.length - 1]!;
  const length = pathLength(ps);
  const xs = ps.map((p) => p[0]),
    ys = ps.map((p) => p[1]);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (length < 12) return { kind: "free", points: ps };

  const closed = dist(first, last) < Math.max(18, 0.18 * length) && length > 2.2 * diag * 0.9;
  if (!closed) {
    const worst = Math.max(...ps.map((p) => toSegment(p, first, last).d));
    if (worst < Math.max(6, 0.06 * dist(first, last)))
      return { kind: "segment", a: first, b: last };
    return { kind: "free", points: ps };
  }
  const cx = xs.reduce((s, x) => s + x, 0) / ps.length,
    cy = ys.reduce((s, y) => s + y, 0) / ps.length;
  const radii = ps.map((p) => dist(p, [cx, cy]));
  const r = radii.reduce((s, x) => s + x, 0) / radii.length;
  const spread = Math.sqrt(radii.reduce((s, x) => s + (x - r) ** 2, 0) / radii.length) / (r || 1);

  // corners of the closed path: simplify the loop from its farthest point so no corner is lost
  const far = radii.indexOf(Math.max(...radii));
  const loop = [...ps.slice(far), ...ps.slice(0, far + 1)];
  const corners = simplify(loop, Math.max(6, 0.07 * diag)).slice(0, -1);
  if (spread < 0.09 || corners.length > 8)
    return spread < 0.16 ? { kind: "circle", center: [cx, cy], r } : { kind: "free", points: ps };
  if (corners.length >= 3) return { kind: "polygon", vertices: corners };
  return spread < 0.16 ? { kind: "circle", center: [cx, cy], r } : { kind: "free", points: ps };
}

/** Where a pen position lands on the figure. */
export type Snap =
  | { kind: "point"; name: string }
  | { kind: "mid"; a: string; b: string }
  | { kind: "edge"; a: string; b: string; t: number };
export type ScreenFigure = {
  points: Record<string, P2>;
  /** the figure's segments by endpoint names */
  segments: readonly { from: string; to: string }[];
};

/** Vertices win over midpoints, midpoints over a point on an edge; `reach` is the radius in px. */
export function snapAt(p: P2, fig: ScreenFigure, reach: number): Snap | null {
  let best: { name: string; d: number } | null = null;
  for (const [name, q] of Object.entries(fig.points)) {
    const d = dist(p, q);
    if (d <= reach && (!best || d < best.d)) best = { name, d };
  }
  if (best) return { kind: "point", name: best.name };
  let mid: { a: string; b: string; d: number } | null = null;
  let edge: { a: string; b: string; d: number; t: number } | null = null;
  for (const s of fig.segments) {
    const a = fig.points[s.from],
      b = fig.points[s.to];
    if (!a || !b) continue;
    const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const dm = dist(p, m);
    if (dm <= reach * 0.8 && (!mid || dm < mid.d)) mid = { a: s.from, b: s.to, d: dm };
    const { d, t } = toSegment(p, a, b);
    if (d <= reach * 0.7 && t > 0.04 && t < 0.96 && (!edge || d < edge.d))
      edge = { a: s.from, b: s.to, d, t };
  }
  if (mid) return { kind: "mid", a: mid.a, b: mid.b };
  if (edge) return { kind: "edge", a: edge.a, b: edge.b, t: edge.t };
  return null;
}

/** Textbook-friendly ratios: a point dropped near a third or a quarter of an edge lands on it. */
export function niceRatio(t: number): number {
  for (const f of [1 / 4, 1 / 3, 2 / 3, 3 / 4, 1 / 5, 2 / 5, 3 / 5, 4 / 5])
    if (Math.abs(t - f) < 0.025) return f;
  return Math.round(t * 100) / 100;
}

/** An SVG path for free ink. */
export function inkPath(points: readonly P2[]): string {
  return points.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
}

/** The pen is "held" when it stayed within `still` px for `ms` milliseconds. */
export function isHeld(
  samples: readonly { p: P2; at: number }[],
  now: number,
  ms = 1000,
  still = 6,
): boolean {
  if (!samples.length) return false;
  const last = samples[samples.length - 1]!;
  if (now - samples[0]!.at < ms) return false;
  for (let i = samples.length - 1; i >= 0; i--) {
    const s = samples[i]!;
    if (dist(s.p, last.p) > still)
      return now - samples[Math.min(i + 1, samples.length - 1)]!.at >= ms;
  }
  return now - samples[0]!.at >= ms;
}

/** Geometry to add to the solid for one recognised, snapped shape. */
export type Build = Pick<SolidExtra, "points" | "segments" | "planes" | "unlabeled">;
const NAME_POOL = [
  "M",
  "N",
  "P",
  "Q",
  "I",
  "J",
  "K",
  "H",
  "E",
  "F",
  "G",
  "O",
  "R",
  "T",
  "X",
  "Y",
  "Z",
  "U",
  "V",
];

/**
 * Exact geometry for a shape drawn on the model: both ends of a segment on points of the figure →
 * that segment; a straight stroke passing two points but ending off the figure → the line through
 * them, drawn as far as the stroke went; a polygon whose corners all snap → its sides, shaded when
 * it has 3 or 4 corners. Anything else (circles, loose strokes) stays as ink on the screen: null.
 * `edgeT` gives the true position along a 3D edge under a screen point (perspective-correct).
 */
export function shapeGeometry(
  shape: Shape,
  fig: ScreenFigure,
  reach: number,
  edgeT: (a: string, b: string, p: P2) => number,
): Build | null {
  const taken = new Set(Object.keys(fig.points));
  const out: Build = { points: [], segments: [], planes: [], unlabeled: [] };
  const fresh = () => {
    const n = NAME_POOL.find((x) => !taken.has(x)) ?? `M${taken.size}`;
    taken.add(n);
    return n;
  };
  const made = new Map<string, string>();
  const nameFor = (p: P2): string | null => {
    const s = snapAt(p, fig, reach);
    if (!s) return null;
    if (s.kind === "point") return s.name;
    const key =
      s.kind === "mid"
        ? `mid:${[s.a, s.b].sort().join("")}`
        : `edge:${s.a}${s.b}:${niceRatio(edgeT(s.a, s.b, p))}`;
    const known = made.get(key);
    if (known) return known;
    const name = fresh();
    const spec: PointSpec =
      s.kind === "mid"
        ? { kind: "mid", name, a: s.a, b: s.b }
        : (() => {
            const t = niceRatio(edgeT(s.a, s.b, p));
            return t === 0.5
              ? { kind: "mid", name, a: s.a, b: s.b }
              : { kind: "ratio", name, a: s.a, b: s.b, t };
          })();
    out.points.push(spec);
    made.set(key, name);
    return name;
  };

  if (shape.kind === "segment") {
    const a = nameFor(shape.a),
      b = nameFor(shape.b);
    if (a && b && a !== b) {
      out.segments.push({ from: a, to: b, tone: "second" });
      return out;
    }
    // a line: the stroke runs along two points of the figure and goes on past them
    out.points = [];
    made.clear();
    for (const n of [...taken]) if (!fig.points[n]) taken.delete(n);
    const along = Object.entries(fig.points)
      .map(([n, q]) => ({ n, q, ...toSegment(q, shape.a, shape.b) }))
      .filter((x) => x.d <= reach && x.t > 0 && x.t < 1)
      .sort((x, y) => x.t - y.t);
    if (along.length < 2) return null;
    const P = along[0]!,
      Q = along[along.length - 1]!;
    if (dist(P.q, Q.q) < reach) return null;
    // the stroke's ends as multiples of PQ, measured on the screen
    const at = (p: P2) => {
      const vx = Q.q[0] - P.q[0],
        vy = Q.q[1] - P.q[1];
      return ((p[0] - P.q[0]) * vx + (p[1] - P.q[1]) * vy) / (vx * vx + vy * vy);
    };
    const ta = Math.max(-4, Math.min(at(shape.a), 0)),
      tb = Math.min(5, Math.max(at(shape.b), 1));
    const e1 = fresh(),
      e2 = fresh();
    out.points.push(
      { kind: "ratio", name: e1, a: P.n, b: Q.n, t: +ta.toFixed(3) },
      { kind: "ratio", name: e2, a: P.n, b: Q.n, t: +tb.toFixed(3) },
    );
    out.unlabeled.push(e1, e2);
    out.segments.push({ from: e1, to: e2, tone: "second" });
    return out;
  }
  if (shape.kind === "polygon") {
    const names = shape.vertices.map(nameFor);
    if (names.some((n) => !n) || new Set(names).size !== names.length) return null;
    const ns = names as string[];
    ns.forEach((n, i) =>
      out.segments.push({ from: n, to: ns[(i + 1) % ns.length]!, tone: "second" }),
    );
    if (ns.length <= 4) out.planes.push({ points: ns, tone: "second" });
    return out;
  }
  return null;
}
