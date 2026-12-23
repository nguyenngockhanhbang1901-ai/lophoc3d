// Figures for the board: a rough line held still becomes the figure meant (recognise), and the
// ready figures of the toolbar (figure). Both give points of ordinary strokes. Pure.
import type { BoardStroke } from "./board";

export type Piece = Pick<BoardStroke, "p" | "s" | "d" | "a" | "t">;
type P = [number, number];

const flat = (l: P[]) => l.flat().map((v) => Math.round(v * 2) / 2);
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
    if (Math.abs(cos) > Math.sin((14 * Math.PI) / 180)) return null;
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
  if (gap > size * 0.9 && bend < size * 0.07 && length < gap * 1.3) {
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
  if (gap < Math.max(size * 0.28, 14) && length > size * 1.6 && length < size * 5) {
    let best = { ...roundness(q, 0), turn: 0 };
    for (let k = 1; k < 12; k++) {
      const turn = (k * Math.PI) / 12;
      const r = roundness(q, turn);
      if (r.spread < best.spread - 0.015) best = { ...r, turn };
    }
    if (best.spread < 0.08) {
      const ratio = best.rx / best.ry;
      if (ratio > 0.8 && ratio < 1.25) {
        const r = (best.rx + best.ry) / 2;
        return { kind: "circle", ...round(best.cx, best.cy, r, r) };
      }
      return { kind: "ellipse", ...round(best.cx, best.cy, best.rx, best.ry, best.turn) };
    }
    // start the search at a real corner: the point farthest from the middle
    const mid: P = [
      xs.reduce((s, x) => s + x, 0) / xs.length,
      ys.reduce((s, y) => s + y, 0) / ys.length,
    ];
    const start = q.reduce((m, p, i) => (dist(p, mid) > dist(q[m]!, mid) ? i : m), 0);
    const loop = [...q.slice(start), ...q.slice(1, start + 1)];
    const c = tidy(corners(loop, size * 0.055).slice(0, -1), true, size);
    if (c.length < 3 || c.length > 6) return null;
    const shape = c.length === 4 ? (squared(c) ?? levelled(c)) : levelled(c);
    return {
      kind: c.length === 3 ? "triangle" : c.length === 4 ? "quad" : "polygon",
      p: flat([...shape, shape[0]!]),
      s: 1,
    };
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
  ["pyramid", "Chóp S.ABCD", "khoi"],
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
const KEEP_SQUARE: FigureKind[] = ["circle", "square", "cube", "sphere", "unit"];

/** A ready figure in the box from (x0, y0) to (x1, y1); `names` puts letters at the vertices. */
export function figure(
  kind: FigureKind,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  names = true,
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
  const hidden = (...c: P[]): Piece => ({ p: flat(c), s: 1, d: 1 });
  const name = (text: string, p: P, dx: number, dy: number): Piece[] =>
    names ? [{ t: text, p: flat([[p[0] + dx, p[1] + dy]]) }] : [];
  /** the same solid labels: below-left, below-right… measured from the vertex */
  const [L, R, U, D] = [-24, 8, -30, 6];
  switch (kind) {
    case "circle":
    case "ellipse":
      return [round(l + w / 2, t + h / 2, w / 2, h / 2)];
    case "rect":
    case "square":
      return [loop(at(0, 0), at(1, 0), at(1, 1), at(0, 1))];
    case "triangle":
      return [loop(at(0.35, 0), at(1, 1), at(0, 1))];
    case "right": {
      const k = Math.min(w, h) * 0.1;
      const [x, y] = at(0, 1);
      return [loop(at(0, 0), at(1, 1), at(0, 1)), path([x, y - k], [x + k, y - k], [x + k, y])];
    }
    case "para":
      return [loop(at(0.25, 0), at(1, 0), at(0.75, 1), at(0, 1))];
    case "trap":
      return [loop(at(0.25, 0), at(0.75, 0), at(1, 1), at(0, 1))];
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
    case "tetra": {
      const [S, A, B, C] = [at(0.42, 0), at(0, 0.72), at(0.4, 1), at(1, 0.72)];
      return [
        path(S, A, B, C, S),
        path(S, B),
        hidden(A, C),
        ...name("S", S, -8, U),
        ...name("A", A, L, -12),
        ...name("B", B, -8, D),
        ...name("C", C, R, -12),
      ];
    }
    case "pyramid": {
      const [S, A, B, C, E] = [at(0.38, 0), at(0.28, 0.68), at(0, 1), at(0.72, 1), at(1, 0.68)];
      return [
        path(S, B, C, E, S),
        path(S, C),
        hidden(B, A, E),
        hidden(S, A),
        ...name("S", S, -8, U),
        ...name("A", A, 6, -28),
        ...name("B", B, L, D),
        ...name("C", C, 0, D),
        ...name("D", E, R, -12),
      ];
    }
    case "prism": {
      const [A, B, C] = [at(0, 0.82), at(0.42, 1), at(1, 0.82)];
      const [A1, B1, C1] = [at(0, 0), at(0.42, 0.18), at(1, 0)];
      return [
        loop(A1, B1, C1),
        path(A1, A, B, C, C1),
        path(B1, B),
        hidden(A, C),
        ...name("A", A, L, -6),
        ...name("B", B, -8, D),
        ...name("C", C, R, -6),
        ...name("A'", A1, L - 4, U),
        ...name("B'", B1, 8, 2),
        ...name("C'", C1, R, U),
      ];
    }
    case "box":
    case "cube": {
      const k = 0.28;
      const [A, B, C, E] = [at(k, 1 - k), at(0, 1), at(1 - k, 1), at(1, 1 - k)];
      const [A1, B1, C1, E1] = [at(k, 0), at(0, k), at(1 - k, k), at(1, 0)];
      return [
        loop(A1, B1, C1, E1),
        path(B1, B, C, E, E1),
        path(C1, C),
        hidden(B, A, E),
        hidden(A1, A),
        ...name("A", A, 6, -28),
        ...name("B", B, L, D),
        ...name("C", C, 0, D),
        ...name("D", E, R, -8),
        ...name("A'", A1, -16, U),
        ...name("B'", B1, L - 6, -16),
        ...name("C'", C1, 6, 2),
        ...name("D'", E1, R, U),
      ];
    }
    case "cylinder": {
      const ry = Math.min(h * 0.14, w * 0.22);
      const [cx, rx, y0b] = [l + w / 2, w / 2, t + h - ry];
      return [
        round(cx, t + ry, rx, ry),
        path([l, t + ry], [l, y0b]),
        path([l + w, t + ry], [l + w, y0b]),
        { p: flat(arcPoints(cx, y0b, rx, ry, 0, Math.PI)) },
        { p: flat(arcPoints(cx, y0b, rx, ry, Math.PI, 2 * Math.PI)), d: 1 },
        hidden([cx, t + ry], [cx, y0b]),
        ...name("O'", [cx, t + ry], 6, -28),
        ...name("O", [cx, y0b], 6, -28),
      ];
    }
    case "cone": {
      const ry = Math.min(h * 0.14, w * 0.22);
      const [cx, rx, by] = [l + w / 2, w / 2, t + h - ry];
      return [
        path([l, by], [cx, t], [l + w, by]),
        { p: flat(arcPoints(cx, by, rx, ry, 0, Math.PI)) },
        { p: flat(arcPoints(cx, by, rx, ry, Math.PI, 2 * Math.PI)), d: 1 },
        hidden([cx, t], [cx, by], [l + w, by]),
        ...name("S", [cx, t], -8, U),
        ...name("O", [cx, by], L, -12),
      ];
    }
    case "sphere": {
      const [cx, cy, r] = [l + w / 2, t + h / 2, w / 2];
      return [
        round(cx, cy, r, r),
        { p: flat(arcPoints(cx, cy, r, r * 0.3, 0, Math.PI)) },
        { p: flat(arcPoints(cx, cy, r, r * 0.3, Math.PI, 2 * Math.PI)), d: 1 },
        ...name("O", [cx, cy], 6, -26),
      ];
    }
  }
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
    if (!s.s || s.t !== undefined) continue;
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
    if (s.t !== undefined) {
      const [x, y] = [s.p[0]!, s.p[1]!];
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + textWidth(s));
      y1 = Math.max(y1, y + s.w * 1.3);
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
export const textWidth = (s: Pick<BoardStroke, "t" | "w">) => (s.t?.length ?? 0) * s.w * 0.56 + 4;

/** Moved, stretched about the box's top left corner, or turned about its middle. */
export function reshape(
  s: BoardStroke,
  o: { dx?: number; dy?: number; sx?: number; sy?: number; turn?: number; box: Box },
): BoardStroke {
  const { dx = 0, dy = 0, sx = 1, sy = 1, turn = 0, box } = o;
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  const [co, si] = [Math.cos(turn), Math.sin(turn)];
  const p = pairs(s.p).map(([x, y]): P => {
    // words turn with their middle, their letters stay upright
    const [ox, oy] = s.t !== undefined ? [textWidth(s) / 2, s.w * 0.65] : [0, 0];
    let [u, v] = [box.x + (x - box.x) * sx, box.y + (y - box.y) * sy];
    if (turn) {
      const [a, b] = [u + ox - cx, v + oy - cy];
      [u, v] = [cx + a * co - b * si - ox, cy + a * si + b * co - oy];
    }
    return [u + dx, v + dy];
  });
  return { ...s, p: flat(p) };
}
