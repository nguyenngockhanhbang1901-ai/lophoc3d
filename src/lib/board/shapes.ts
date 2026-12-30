// Figures for the board: a rough line held still becomes the figure meant (recognise), and the
// ready figures of the toolbar (figure). Both give points of ordinary strokes. Pure.
import { freeWay, isWords, wordsSize, type BoardStroke } from "./board";
import { refit, solidIn } from "./solids";

export type Piece = Pick<BoardStroke, "p" | "s" | "d" | "a" | "t" | "o">;
type P = [number, number];

const flat = (l: P[]) => l.flat().map((v) => Math.round(v * 10) / 10);
const pairs = (p: readonly number[]): P[] => {
  const out: P[] = [];
  for (let i = 0; i + 1 < p.length; i += 2) out.push([p[i]!, p[i + 1]!]);
  return out;
};
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function off(p: P, a: P, b: P): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l = dx * dx + dy * dy;
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function arcPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  turn = 0,
): P[] {
  const n = Math.max(8, Math.ceil((Math.abs(to - from) / (2 * Math.PI)) * 48));
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    const [x, y] = [rx * Math.cos(a), ry * Math.sin(a)];
    return [cx + x * c - y * s, cy + x * s + y * c];
  });
}
const round = (cx: number, cy: number, rx: number, ry: number, turn = 0): Piece => ({
  p: flat(arcPoints(cx, cy, rx, ry, 0, 2 * Math.PI, turn)),
});

function corners(l: P[], keep: number): P[] {
  const on = new Set([0, l.length - 1]);
  const stack: [number, number][] = [[0, l.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = off(l[i]!, l[a]!, l[b]!);
      if (d > far) [far, at] = [d, i];
    }
    if (far > keep) {
      on.add(at);
      stack.push([a, at], [at, b]);
    }
  }
  return [...on].sort((a, b) => a - b).map((i) => l[i]!);
}
/** Corners that hardly turn, or sit almost on top of the next, are the hand's shaking. */
function tidy(c: P[], closed: boolean, size: number): P[] {
  const l = [...c];
  for (let again = true; again && l.length > (closed ? 3 : 2);) {
    again = false;
    for (let i = closed ? 0 : 1; i < l.length - (closed ? 0 : 1); i++) {
      const a = l[(i - 1 + l.length) % l.length]!;
      const b = l[i]!;
      const d = l[(i + 1) % l.length]!;
      const [u, v] = [
        [b[0] - a[0], b[1] - a[1]],
        [d[0] - b[0], d[1] - b[1]],
      ] as [P, P];
      const [lu, lv] = [Math.hypot(...u), Math.hypot(...v)];
      const cos = (u[0] * v[0] + u[1] * v[1]) / (lu * lv || 1);
      if (cos > Math.cos((24 * Math.PI) / 180) || Math.min(lu, lv) < size * 0.09) {
        l.splice(i, 1);
        again = true;
        break;
      }
    }
  }
  return l;
}

/** How far the points are from an ellipse: spread of their distance to the centre, made round. */
function roundness(l: P[], turn: number) {
  const [c, s] = [Math.cos(-turn), Math.sin(-turn)];
  const q = l.map(([x, y]): P => [x * c - y * s, x * s + y * c]);
  const xs = q.map((p) => p[0]);
  const ys = q.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [rx, ry] = [(x1 - x0) / 2 || 1, (y1 - y0) / 2 || 1];
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const r = q.map((p) => Math.hypot((p[0] - mx) / rx, (p[1] - my) / ry));
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const spread = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / r.length) / mean;
  const [bc, bs] = [Math.cos(turn), Math.sin(turn)];
  return { spread, rx, ry, cx: mx * bc - my * bs, cy: mx * bs + my * bc };
}
/** Points at even steps along the line, so slow parts do not count more. */
function evenly(l: P[], n: number): P[] {
  const total = l.reduce((s, p, i) => (i ? s + dist(p, l[i - 1]!) : 0), 0);
  const step = total / (n - 1) || 1;
  const out: P[] = [l[0]!];
  let left = step;
  for (let i = 1; i < l.length; i++) {
    let a = l[i - 1]!;
    const b = l[i]!;
    let d = dist(a, b);
    while (d >= left && out.length < n) {
      const t = left / d;
      a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      out.push(a);
      d -= left;
      left = step;
    }
    left -= d;
  }
  while (out.length < n) out.push(l[l.length - 1]!);
  return out;
}

const LEVEL = (7 * Math.PI) / 180;
/** Four corners with nearly right angles: a true rectangle, level when nearly level. */
function squared(c: P[]): P[] | null {
  for (let i = 0; i < 4; i++) {
    const [a, b, d] = [c[(i + 3) % 4]!, c[i]!, c[(i + 1) % 4]!];
    const cos =
      ((a[0] - b[0]) * (d[0] - b[0]) + (a[1] - b[1]) * (d[1] - b[1])) /
      (dist(a, b) * dist(d, b) || 1);
    if (Math.abs(cos) > Math.sin((17 * Math.PI) / 180)) return null;
  }
  let turn = Math.atan2(c[1]![1] - c[0]![1], c[1]![0] - c[0]![0]);
  const near = Math.round(turn / (Math.PI / 2)) * (Math.PI / 2);
  if (Math.abs(turn - near) < LEVEL) turn = near;
  const [m, n] = [c.reduce((s, p) => s + p[0], 0) / 4, c.reduce((s, p) => s + p[1], 0) / 4];
  let w = (dist(c[0]!, c[1]!) + dist(c[2]!, c[3]!)) / 4;
  let h = (dist(c[1]!, c[2]!) + dist(c[3]!, c[0]!)) / 4;
  if (Math.abs(w - h) < 0.08 * Math.max(w, h)) w = h = (w + h) / 2;
  const [co, si] = [Math.cos(turn), Math.sin(turn)];
  return (
    [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ] as P[]
  ).map(([x, y]) => [m + x * co - y * si, n + x * si + y * co]);
}
/** A side nearly level or upright is made so. */
function levelled(c: P[]): P[] {
  const l = c.map((p): P => [...p]);
  for (let i = 0; i < l.length; i++) {
    const a = l[i]!;
    const b = l[(i + 1) % l.length]!;
    const t = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]));
    if (t < LEVEL * 0.7 || Math.PI - t < LEVEL * 0.7) a[1] = b[1] = (a[1] + b[1]) / 2;
  }
  return l;
}

/**
 * Without the tails where the end runs across the beginning. Only a real crossing is cut: near a
 * narrow corner the two sides are close to each other as well.
 */
function trimmed(l: P[]): P[] {
  const n = l.length;
  const part = Math.floor(n * 0.16);
  for (let i = part; i > 0; i--)
    for (let j = n - 1 - part; j < n - 1; j++) {
      const [a, b, c, d] = [l[i - 1]!, l[i]!, l[j]!, l[j + 1]!];
      const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
      const det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-9) continue;
      const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / det;
      const u = ((c[0] - a[0]) * uy - (c[1] - a[1]) * ux) / det;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      return [[a[0] + ux * t, a[1] + uy * t], ...l.slice(i, j + 1)];
    }
  // ended in the middle of a side, going on along where it began: the overlap counts once
  const way = (a: P, b: P) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const turn = way(l[n - 8]!, l[n - 1]!) - way(l[0]!, l[7]!);
  if (Math.cos(turn) < 0.75) return l;
  let to = n - 1;
  for (let j = n - 1 - part; j < n; j++) if (dist(l[0]!, l[j]!) < dist(l[0]!, l[to]!)) to = j;
  return l.slice(0, to + 1);
}
/** How sharply a closed line turns at each point, looking a little way back and ahead. */
function turns(q: P[], reach: number): number[] {
  const n = q.length;
  return q.map((p, i) => {
    const [a, b] = [q[(i - reach + n) % n]!, q[(i + reach) % n]!];
    const d = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]);
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  });
}
/** The straight line that goes best through points: a point on it and its direction. */
function through(l: P[]): [P, P] {
  const m: P = [
    l.reduce((s, p) => s + p[0], 0) / l.length,
    l.reduce((s, p) => s + p[1], 0) / l.length,
  ];
  let [xx, xy, yy] = [0, 0, 0];
  for (const [x, y] of l) {
    xx += (x - m[0]) ** 2;
    xy += (x - m[0]) * (y - m[1]);
    yy += (y - m[1]) ** 2;
  }
  const t = Math.atan2(2 * xy, xx - yy) / 2;
  return [m, [Math.cos(t), Math.sin(t)]];
}
/**
 * The polygon with k corners that a closed line comes nearest to, corners among its points, and how
 * far off it is (root mean square, share of the size). All sides count alike, so a bowed side does
 * not make a corner of its own.
 */
function nearest(q: P[], most: number): { c: number[]; miss: number }[] {
  const n = q.length;
  // cost[i][len]: what a straight side from i over len points misses
  const cost = q.map((a, i) =>
    Array.from({ length: n + 1 }, (_, len) => {
      if (len < 3) return Infinity;
      const b = q[(i + len) % n]!;
      let sum = 0;
      for (let k = 1; k < len; k++) sum += off(q[(i + k) % n]!, a, b) ** 2;
      return sum;
    }),
  );
  const best = Array.from({ length: most + 1 }, () => ({ c: [] as number[], miss: Infinity }));
  // one corner of a figure lies within its longest side of any point: try them as the first
  for (let s = 0; s < Math.ceil(n / 3) + 2; s++) {
    // at[k][j]: the best way from s over j points with k sides
    let at = Array.from({ length: n + 1 }, (_, j) => (j ? cost[s]![j]! : Infinity));
    const from: number[][] = [];
    for (let k = 2; k <= most; k++) {
      const next = new Array<number>(n + 1).fill(Infinity);
      const back = new Array<number>(n + 1).fill(0);
      for (let j = 3 * k; j <= n; j++)
        for (let i = 3 * (k - 1); i <= j - 3; i++) {
          const v = at[i]! + cost[(s + i) % n]![j - i]!;
          if (v < next[j]!) [next[j], back[j]] = [v, i];
        }
      from[k] = back;
      at = next;
      if (k >= 3 && at[n]! < best[k]!.miss) {
        const c = [s];
        for (let m = k, j = n; m > 1; m--) c.push((s + (j = from[m]![j]!)) % n);
        best[k] = { c: c.sort((x, y) => x - y), miss: at[n]! };
      }
    }
  }
  return best;
}
/** Corners where the sides meet, not where a hurried hand went round them. */
function sharpened(q: P[], at: number[], size: number): P[] {
  const n = q.length;
  const sides = at.map((i, k) => {
    const len = (at[(k + 1) % at.length]! - i + n) % n || n;
    // away from the ends, where the hand was turning
    const cut = Math.max(1, Math.round(len * 0.14));
    return through(Array.from({ length: len + 1 - 2 * cut }, (_, m) => q[(i + cut + m) % n]!));
  });
  const mid: P = [q.reduce((m, p) => m + p[0], 0) / n, q.reduce((m, p) => m + p[1], 0) / n];
  return at.map((i, k) => {
    const drawn = q[i]!;
    const [[a, u], [b, v]] = [sides[(k + at.length - 1) % at.length]!, sides[k]!];
    const det = u[0] * v[1] - u[1] * v[0];
    if (Math.abs(det) < 0.2) return drawn;
    const t = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / det;
    const meet: P = [a[0] + u[0] * t, a[1] + u[1] * t];
    if (dist(meet, drawn) > size * 0.14) return drawn;
    // sides bent inwards meet too early: there the hand was right. A corner cut round is not.
    const out = dist(drawn, mid) > dist(meet, mid) ? 0.8 : 0.5;
    return [drawn[0] * out + meet[0] * (1 - out), drawn[1] * out + meet[1] * (1 - out)];
  });
}
/** A closed line: circle, ellipse or polygon, whichever the hand was after. */
function closedFigure(raw: P[], size: number): (Piece & { kind: string }) | null {
  const n = 64;
  const cut = trimmed(evenly(raw, 100));
  // round it closed; n points without the first again
  const ring = evenly([...cut, cut[0]!], n + 1).slice(0, n);
  // the shaking of the hand out, the corners kept
  const q = ring.map((p, i): P => {
    const [a, b] = [ring[(i + n - 1) % n]!, ring[(i + 1) % n]!];
    return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
  });
  let round_ = { ...roundness(q, 0), turn: 0 };
  for (let k = 1; k < 12; k++) {
    const turn = (k * Math.PI) / 12;
    const r = roundness(q, turn);
    if (r.spread < round_.spread - 0.015) round_ = { ...r, turn };
  }
  // corners: places that turn sharply, the sharpest of their neighbourhood
  const reach = 5;
  const t = turns(q, reach);
  const sharp = t.filter(
    (v, i) =>
      v > 0.78 &&
      Array.from({ length: 2 * reach + 1 }, (_, k) => t[(i + k - reach + n) % n]!).every(
        (o, k) => o < v || (o === v && k >= reach),
      ),
  ).length;
  const ways = nearest(q, 6);
  const miss = (k: number) => Math.sqrt(ways[k]!.miss / n) / size;
  const oval = round_.spread * (Math.min(round_.rx, round_.ry) / size);
  // as few corners as will do: one more has to make it much better
  let k = 3;
  for (let m = 4; m <= 6; m++) if (miss(m) < miss(k) * 0.52 && miss(k) > 0.016) k = m;
  // corners that are really there count for more than sides that are not quite straight
  if (sharp >= 3 && sharp <= 6 && miss(sharp) < 0.1) {
    k = sharp;
    // one corner taken too gently to be counted
    if (k < 6 && miss(k + 1) < miss(k) * 0.4 && miss(k) > 0.03) k++;
  }
  const isRound = round_.spread < 0.13 && sharp < 3 && oval < miss(k) * 1.15;
  if (isRound || round_.spread < (sharp < 3 ? 0.045 : 0.03)) {
    const { rx, ry, cx, cy, turn } = round_;
    if (rx / ry > 0.8 && rx / ry < 1.25)
      return { kind: "circle", ...round(cx, cy, (rx + ry) / 2, (rx + ry) / 2) };
    return { kind: "ellipse", ...round(cx, cy, rx, ry, turn) };
  }
  if (miss(k) > (sharp >= 3 ? 0.1 : 0.06)) return null;
  const c = sharpened(ring, ways[k]!.c, size);
  const shape = c.length === 4 ? (squared(c) ?? levelled(c)) : levelled(c);
  return {
    kind: k === 3 ? "triangle" : k === 4 ? "quad" : "polygon",
    p: flat([...shape, shape[0]!]),
    s: 1,
  };
}

/** The figure a rough stroke was meant to be; null when it is writing. */
export function recognise(raw: readonly number[]): (Piece & { kind: string }) | null {
  const l = pairs(raw);
  if (l.length < 3) return null;
  const length = l.reduce((s, p, i) => (i ? s + dist(p, l[i - 1]!) : 0), 0);
  const xs = l.map((p) => p[0]);
  const ys = l.map((p) => p[1]);
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (size < 24) return null;
  const [a, b] = [l[0]!, l[l.length - 1]!];
  const gap = dist(a, b);
  const q = evenly(l, 72);
  const bend = Math.max(...q.map((p) => off(p, a, b)));
  if (gap > size * 0.9 && bend < size * 0.085 && length < gap * 1.3) {
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const near = Math.round(t / (Math.PI / 2)) * (Math.PI / 2);
    const end: P =
      Math.abs(t - near) < LEVEL * 0.7
        ? Math.abs(Math.cos(near)) > 0.5
          ? [b[0], a[1]]
          : [a[0], b[1]]
        : b;
    return { kind: "line", p: flat([a, end]), s: 1 };
  }
  if (gap < Math.max(size * 0.32, 14) && length > size * 1.6 && length < size * 5) {
    const g = closedFigure(l, size);
    if (g) return g;
  }
  const c = tidy(corners(q, size * 0.05), false, size);
  // an arc: all points the same distance from one centre
  const arc = circleThrough(q);
  if (arc && arc.r < size * 4 && arc.spread < 0.035 && length < size * 3) {
    const at = (p: P) => Math.atan2(p[1] - arc.y, p[0] - arc.x);
    let sweep = 0;
    for (let i = 1; i < q.length; i++) {
      let d = at(q[i]!) - at(q[i - 1]!);
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      sweep += d;
    }
    if (Math.abs(sweep) > 0.5)
      return {
        kind: "arc",
        p: flat(arcPoints(arc.x, arc.y, arc.r, arc.r, at(q[0]!), at(q[0]!) + sweep)),
      };
  }
  if (c.length >= 3 && c.length <= 5) {
    // straight sides only: a curve between two corners is writing
    const straight = q.every((p) => c.some((x, i) => i > 0 && off(p, c[i - 1]!, x) < size * 0.06));
    if (straight && c.every((x, i) => !i || dist(x, c[i - 1]!) > size * 0.18))
      return { kind: "path", p: flat(c), s: 1 };
  }
  return null;
}
/** Least-squares circle (Kåsa). */
function circleThrough(l: P[]): { x: number; y: number; r: number; spread: number } | null {
  const n = l.length;
  const mx = l.reduce((s, p) => s + p[0], 0) / n;
  const my = l.reduce((s, p) => s + p[1], 0) / n;
  let [uu, uv, vv, uz, vz] = [0, 0, 0, 0, 0];
  for (const [x, y] of l) {
    const [u, v] = [x - mx, y - my];
    const z = u * u + v * v;
    uu += u * u;
    uv += u * v;
    vv += v * v;
    uz += u * z;
    vz += v * z;
  }
  const det = uu * vv - uv * uv;
  if (Math.abs(det) < 1e-6) return null;
  const [a, b] = [(uz * vv - vz * uv) / det / 2, (vz * uu - uz * uv) / det / 2];
  const [x, y] = [mx + a, my + b];
  const d = l.map((p) => dist(p, [x, y]));
  const r = d.reduce((s, v) => s + v, 0) / n;
  return { x, y, r, spread: Math.sqrt(d.reduce((s, v) => s + (v - r) ** 2, 0) / n) / r };
}

export const FIGURES = [
  ["line", "Đoạn thẳng", "phang"],
  ["dash", "Nét đứt", "phang"],
  ["arrow", "Mũi tên, vectơ", "phang"],
  ["circle", "Đường tròn", "phang"],
  ["ellipse", "Elip", "phang"],
  ["rect", "Hình chữ nhật", "phang"],
  ["square", "Hình vuông", "phang"],
  ["triangle", "Tam giác", "phang"],
  ["right", "Tam giác vuông", "phang"],
  ["para", "Hình bình hành", "phang"],
  ["trap", "Hình thang", "phang"],
  ["axes", "Hệ trục Oxy", "phang"],
  ["axis", "Trục số", "phang"],
  ["unit", "Đường tròn lượng giác", "phang"],
  ["tetra", "Tứ diện, chóp S.ABC", "khoi"],
  ["pyramid", "Chóp đều S.ABCD", "khoi"],
  ["pyra", "Chóp S.ABCD, SA ⊥ đáy", "khoi"],
  ["pyrq", "Chóp S.ABCD, đáy tứ giác thường", "khoi"],
  ["pyrt", "Chóp S.ABCD, đáy hình thang", "khoi"],
  ["prism", "Lăng trụ tam giác", "khoi"],
  ["box", "Hình hộp chữ nhật", "khoi"],
  ["cube", "Hình lập phương", "khoi"],
  ["cylinder", "Hình trụ", "khoi"],
  ["cone", "Hình nón", "khoi"],
  ["sphere", "Mặt cầu", "khoi"],
] as const;
export type FigureKind = (typeof FIGURES)[number][0];
/** Drawn from a point to a point; the others fill the box dragged. */
export const isLinear = (k: FigureKind) => k === "line" || k === "dash" || k === "arrow";
const KEEP_SQUARE: FigureKind[] = ["circle", "square", "sphere", "unit"];

/** A ready figure in the box from (x0, y0) to (x1, y1); `names` puts letters at the vertices. */
export function figure(
  kind: FigureKind,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  names = true,
  /** solids: with the height and the diagonals of the base */
  extra = false,
): Piece[] {
  if (kind === "line") return [{ p: [x0, y0, x1, y1], s: 1 }];
  if (kind === "dash") return [{ p: [x0, y0, x1, y1], s: 1, d: 1 }];
  if (kind === "arrow") return [{ p: [x0, y0, x1, y1], s: 1, a: 1 }];
  if (KEEP_SQUARE.includes(kind)) {
    const m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    x1 = x0 + (x1 < x0 ? -m : m);
    y1 = y0 + (y1 < y0 ? -m : m);
  }
  const [l, t] = [Math.min(x0, x1), Math.min(y0, y1)];
  const [w, h] = [Math.abs(x1 - x0), Math.abs(y1 - y0)];
  const at = (x: number, y: number): P => [l + x * w, t + y * h];
  const loop = (...c: P[]): Piece => ({ p: flat([...c, c[0]!]), s: 1 });
  const path = (...c: P[]): Piece => ({ p: flat(c), s: 1 });
  /** letters at the corners, clear of the sides */
  const called = (letters: string, ...c: P[]): Piece[] =>
    names
      ? c.map(([x, y], i) => {
          const to = [c[(i + 1) % c.length]!, c[(i + c.length - 1) % c.length]!];
          const a = freeWay(to.map((q) => Math.atan2(q[1] - y, q[0] - x)));
          return {
            t: letters[i]!,
            p: flat([[x + 21 * Math.cos(a) - 7.5, y + 21 * Math.sin(a) - 17]]),
          };
        })
      : [];
  const shape = (letters: string, ...c: P[]): Piece[] => [loop(...c), ...called(letters, ...c)];
  switch (kind) {
    case "circle":
    case "ellipse":
      return [round(l + w / 2, t + h / 2, w / 2, h / 2)];
    case "rect":
    case "square":
      return shape("ABCD", at(0, 0), at(1, 0), at(1, 1), at(0, 1));
    case "triangle":
      return shape("ABC", at(0.35, 0), at(0, 1), at(1, 1));
    case "right": {
      const k = Math.min(w, h) * 0.1;
      const [x, y] = at(0, 1);
      return [
        loop(at(0, 0), at(1, 1), at(0, 1)),
        path([x, y - k], [x + k, y - k], [x + k, y]),
        // the right angle at A
        ...called("ABC", at(0, 1), at(0, 0), at(1, 1)),
      ];
    }
    case "para":
      return shape("ABCD", at(0.25, 0), at(1, 0), at(0.75, 1), at(0, 1));
    case "trap":
      return shape("ABCD", at(0.25, 0), at(0.75, 0), at(1, 1), at(0, 1));
    case "axes": {
      const [ox, oy] = at(0.5, 0.5);
      return [
        { p: flat([at(0, 0.5), at(1, 0.5)]), s: 1, a: 1 },
        { p: flat([at(0.5, 1), at(0.5, 0)]), s: 1, a: 1 },
        { t: "O", p: [ox - 24, oy + 4] },
        { t: "x", p: flat([[l + w - 14, oy + 6]]) },
        { t: "y", p: flat([[ox + 10, t - 6]]) },
      ];
    }
    case "axis": {
      const y = t + h / 2;
      const marks = Array.from({ length: 5 }, (_, i): Piece => {
        const x = l + (w * (i + 1)) / 6;
        return path([x, y - 7], [x, y + 7]);
      });
      return [
        {
          p: flat([
            [l, y],
            [l + w, y],
          ]),
          s: 1,
          a: 1,
        },
        ...marks,
        { t: "0", p: flat([[l + w / 2 - 6, y + 10]]) },
      ];
    }
    case "unit": {
      const k = 0.1;
      return [
        round(l + w / 2, t + h / 2, w * (0.5 - k), h * (0.5 - k)),
        { p: flat([at(0, 0.5), at(1, 0.5)]), s: 1, a: 1 },
        { p: flat([at(0.5, 1), at(0.5, 0)]), s: 1, a: 1 },
        { t: "O", p: flat([[l + w / 2 - 24, t + h / 2 + 4]]) },
        { t: "A", p: flat([[l + w * (1 - k) + 4, t + h / 2 + 4]]) },
        { t: "B", p: flat([[l + w / 2 + 6, t + h * k - 30]]) },
      ];
    }
    default:
      return solidIn(kind, l, t, w, h, names, extra);
  }
}

/** A corner's name: a letter, perhaps with a number or dashes. */
export const isLetter = (t: string | undefined) =>
  t !== undefined && /^[A-Za-zα-ωΔ][\d'′₀-₉]*$/.test(t);
/** As typed: "A1" → A₁, "a'" stays; no blanks, short enough to stand at a corner. */
export const cornerName = (typed: string) =>
  typed
    .replace(/\s+/g, "")
    .replace(/[’`´]/g, "'")
    .replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]!)
    .slice(0, 6);
/** The letters a ready figure comes with, in their usual order. */
export const usualNames = (kind: FigureKind, extra = false): string[] =>
  figure(kind, 0, 0, 200, 200, true, extra).flatMap((p) => p.t ?? []);
/** The figure with the teacher's own names; an empty one leaves the corner without. */
export function named(pieces: Piece[], own: readonly string[] | undefined): Piece[] {
  if (!own?.length) return pieces;
  let i = 0;
  return pieces.flatMap((x) => {
    if (x.t === undefined) return [x];
    const t = own[i++];
    if (t === undefined || t === x.t) return [x];
    if (!t) return [];
    const wider = 7.5 * (t.length - x.t.length);
    return [{ ...x, t, p: [Math.round((x.p[0]! - wider) * 2) / 2, x.p[1]!] }];
  });
}

/** An end near a corner or the middle of a straight side goes exactly there. */
export function snapPoint(
  strokes: readonly BoardStroke[],
  x: number,
  y: number,
  reach = 11,
): [number, number] {
  let best: P = [x, y];
  let near = reach;
  const tryAt = (p: P, bonus = 0) => {
    const d = dist(p, [x, y]) + bonus;
    if (d < near) [near, best] = [d, p];
  };
  for (const s of strokes) {
    if (isWords(s) || (!s.s && !s.e)) continue;
    if (s.e && s.p.length !== 2 && s.p.length !== 4) continue;
    const l = pairs(s.p);
    l.forEach((p, i) => {
      tryAt(p);
      const o = l[i + 1];
      if (o && dist(p, o) > 50) tryAt([(p[0] + o[0]) / 2, (p[1] + o[1]) / 2], 3);
    });
  }
  return best;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export function boxOf(strokes: readonly BoardStroke[]): Box | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of strokes) {
    if (isWords(s)) {
      const [x, y] = [s.p[0]!, s.p[1]!];
      const [w, h] = wordsSize(s);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + w);
      y1 = Math.max(y1, y + h);
      continue;
    }
    for (let i = 0; i + 1 < s.p.length; i += 2) {
      x0 = Math.min(x0, s.p[i]!);
      x1 = Math.max(x1, s.p[i]!);
      y0 = Math.min(y0, s.p[i + 1]!);
      y1 = Math.max(y1, s.p[i + 1]!);
    }
  }
  return x1 < x0 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Moved, stretched about the box's top left corner, or turned about its middle. */
export function reshape(
  s: BoardStroke,
  o: { dx?: number; dy?: number; sx?: number; sy?: number; turn?: number; box: Box },
): BoardStroke {
  const { dx = 0, dy = 0, sx = 1, sy = 1, turn = 0, box } = o;
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  const [co, si] = [Math.cos(turn), Math.sin(turn)];
  const place = ([x, y]: P, half: P = [0, 0]): P => {
    // words turn with their middle, their letters stay upright
    const [ox, oy] = half;
    let [u, v] = [box.x + (x - box.x) * sx, box.y + (y - box.y) * sy];
    if (turn) {
      const [a, b] = [u + ox - cx, v + oy - cy];
      [u, v] = [cx + a * co - b * si - ox, cy + a * si + b * co - oy];
    }
    return [u + dx, v + dy];
  };
  if (s.o)
    return refit(s, {
      ...s.o,
      c: place(s.o.c),
      r: [s.o.r[0] * sx, s.o.r[1] * sx],
      z: s.o.z + turn,
    });
  const [w, h] = isWords(s) ? wordsSize(s) : [0, 0];
  const p = flat(pairs(s.p).map((q) => place(q, [w / 2, h / 2])));
  // a formula grows with what is around it, letters at the corners of a figure do not
  if (s.x !== undefined && sx !== 1)
    return {
      ...s,
      p,
      w: Math.min(60, Math.max(8, s.w * sx)),
      ...(s.b
        ? { b: [Math.max(1, s.b[0] * sx), Math.max(1, s.b[1] * sx)] as [number, number] }
        : {}),
    };
  return { ...s, p };
}
