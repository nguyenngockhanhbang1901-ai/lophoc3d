// The stage as plain numbers (pure): what the canvas, the picture files and a slide draw. Faces of
// the solid can be opened flat: each turns about the edge it shares with the one before it.
import type { LabFigure } from "./figure-schema";
import { nameTex, norm, num3, type N3, type P3 } from "./num";
import { lineTex, ORIGIN, type Scene, type Tone } from "./scene";

export { labFigureSchema, type LabFigure } from "./figure-schema";
export type LabTone = Tone;

const r6 = (p: N3): [number, number, number] =>
  p.map((x) => Math.round(x * 1e6) / 1e6) as [number, number, number];
const flat = (p: P3) => r6(num3(p));
const AROUND = 48;

export const sub3 = (a: N3, b: N3): N3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add3 = (a: N3, b: N3): N3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul3 = (a: N3, k: number): N3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot3 = (a: N3, b: N3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: N3, b: N3): N3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len3 = (a: N3) => Math.hypot(...a);
export const unit3 = (a: N3): N3 => mul3(a, 1 / (len3(a) || 1));

function bodyOf(s: Scene): LabFigure["body"] {
  const b = s.body;
  if (!b || b.kind === "ball") return null;
  if (b.kind === "poly") {
    const names = [...new Set(b.faces.flat())];
    const faces = b.faces.map((f) => f.map((n) => names.indexOf(n)));
    // the sides hang on the base, the top on the first side
    const last = b.top ? faces.length - 1 : -1;
    return {
      verts: names.map((n) => flat(s.points[n]!.p)),
      names,
      faces,
      parents: faces.map((_, i) => (i === 0 ? -1 : i === last ? Math.min(2, last - 1) : 0)),
      round: false,
    };
  }
  const o = num3(b.o);
  const ring = (r: number, h: number): N3[] =>
    Array.from({ length: AROUND }, (_, i) => {
      const t = Math.PI + (i * 2 * Math.PI) / AROUND;
      return [o[0] + r * Math.cos(t), o[1] + r * Math.sin(t), o[2] + h];
    });
  const low = ring(b.r.n, 0);
  const all = Array.from({ length: AROUND }, (_, i) => i);
  if (b.shape === "nón") {
    // side 0 hangs on the base, its neighbours on it, and so on both ways round
    return {
      verts: [...low, [o[0], o[1], o[2] + b.h.n] as N3].map(r6),
      names: [],
      faces: [all, ...all.map((i) => [AROUND, i, (i + 1) % AROUND])],
      parents: [-1, ...chain(0, 1)],
      round: true,
    };
  }
  const high = ring(b.r2.n, b.h.n);
  return {
    verts: [...low, ...high].map(r6),
    names: [],
    faces: [
      all,
      ...all.map((i) => {
        const j = (i + 1) % AROUND;
        return [i, j, AROUND + j, AROUND + i];
      }),
      all.map((i) => AROUND + i),
    ],
    // the middle side stays; both discs hang on it
    parents: [1 + FRONT, ...chain(-1, 1), 1 + FRONT],
    round: true,
  };
}
/** the side that looks at the viewer first */
const FRONT = Math.round(AROUND / 4);
/** parents of the sides 0…47 (as faces from `first`), hanging one on the next from the front one */
function chain(root: number, first: number): number[] {
  return Array.from({ length: AROUND }, (_, i) => {
    const d = (i - FRONT + AROUND) % AROUND;
    if (d === 0) return root;
    const towards = d <= AROUND / 2 ? i - 1 : i + 1;
    return first + ((towards + AROUND) % AROUND);
  });
}

/** The stage in numbers. */
export function figureOf(s: Scene): LabFigure {
  const corners = new Set(s.body?.kind === "poly" ? s.body.faces.flat() : []);
  const extraNames = Object.keys(s.extra.points);
  return {
    v: 1,
    title: s.title.slice(0, 400),
    axes: s.oxyz,
    points: [
      ...Object.entries(s.points).map(([n, q]) => ({
        n,
        p: flat(q.p),
        dot: q.dot,
        ...(corners.has(n) ? { corner: true } : {}),
      })),
      ...extraNames.map((n) => ({ n, p: flat(s.extra.points[n]!.p), dot: true })),
      ...(s.oxyz && !s.points["O"] ? [{ n: "O", p: flat(ORIGIN), dot: false }] : []),
    ].slice(0, 80),
    body: bodyOf(s),
    balls: [
      ...(s.body?.kind === "ball" ? [{ o: flat(s.body.o), r: s.body.r.n, name: "" }] : []),
      ...s.balls.map((b) => ({ o: flat(b.o), r: b.r.n, name: b.name })),
    ].slice(0, 6),
    segs: [
      ...s.segs.map((x) => ({
        a: flat(x.a),
        b: flat(x.b),
        tone: x.tone,
        ...(x.long ? { long: true } : {}),
        ...(x.thin ? { thin: true } : {}),
        ...(x.arrow ? { arrow: true } : {}),
      })),
      ...s.lines.map((l) => {
        const k = 1 / (norm(l.u).n || 1);
        const a = num3(l.a),
          u = num3(l.u);
        return {
          a: r6(a),
          b: r6([a[0] + u[0] * k, a[1] + u[1] * k, a[2] + u[2] * k]),
          tone: l.tone,
          long: true,
          name: lineTex(l.name).slice(0, 12),
        };
      }),
      ...s.extra.segs.map((x) => ({
        a: flat(x.a),
        b: flat(x.b),
        tone: x.tone,
        ...(x.long ? { long: true } : {}),
      })),
    ].slice(0, 120),
    planes: s.planes.slice(0, 20).map((p) => ({
      p: flat(p.p),
      n: r6(unit3(num3(p.n))),
      tone: p.tone,
      name: planeName(p.name),
      ...(p.pts ? { pts: p.pts.slice(0, 12).map(flat) } : {}),
    })),
    marks: [...s.marks, ...s.extra.marks]
      .slice(0, 40)
      .map((m) => ({ at: flat(m.at), a: flat(m.a), b: flat(m.b), right: m.right })),
  };
}
const planeName = (n: string) => ({ ANPHA: "α", BETA: "β" })[n] ?? n.slice(0, 16);
export const plainName = (n: string) =>
  ({ "\\Delta": "Δ" })[n.trim()] ?? n.replace(/_\{(\d+)\}/g, "$1");
export { nameTex };

// ── opening flat ──

type Mat = { r: readonly [N3, N3, N3]; t: N3 };
const SAME: Mat = {
  r: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  t: [0, 0, 0],
};
const apply = (m: Mat, p: N3): N3 => [
  dot3(m.r[0], p) + m.t[0],
  dot3(m.r[1], p) + m.t[1],
  dot3(m.r[2], p) + m.t[2],
];
const after = (m: Mat, k: Mat): Mat => {
  const col = (i: 0 | 1 | 2): N3 => [k.r[0][i], k.r[1][i], k.r[2][i]];
  const row = (i: 0 | 1 | 2): N3 => [
    dot3(m.r[i], col(0)),
    dot3(m.r[i], col(1)),
    dot3(m.r[i], col(2)),
  ];
  return { r: [row(0), row(1), row(2)], t: apply(m, k.t) };
};
/** a turn by `angle` about the line through p along the unit vector e */
function about(p: N3, e: N3, angle: number): Mat {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    k = 1 - c;
  const [x, y, z] = e;
  const r: Mat["r"] = [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
  const m: Mat = { r, t: [0, 0, 0] };
  return { r, t: sub3(p, apply(m, p)) };
}

/** Corners of every face when the solid is opened by t (0 closed, 1 flat). */
export function unfold(body: NonNullable<LabFigure["body"]>, t: number): N3[][] {
  const { verts, faces, parents } = body;
  const used = [...new Set(faces.flat())];
  const mid = mul3(
    used.reduce<N3>((s, i) => add3(s, verts[i]!), [0, 0, 0]),
    1 / used.length,
  );
  const normals = faces.map((f) => {
    const p = f.map((i) => verts[i]!);
    // Newell: right also for faces with many corners
    let n: N3 = [0, 0, 0];
    p.forEach((a, i) => {
      n = add3(n, cross3(a, p[(i + 1) % p.length]!));
    });
    n = unit3(n);
    return dot3(n, sub3(mid, p[0]!)) > 0 ? mul3(n, -1) : n;
  });
  const done: (Mat | undefined)[] = faces.map(() => undefined);
  const place = (i: number): Mat => {
    if (done[i]) return done[i]!;
    const up = parents[i] ?? -1;
    if (up < 0) return (done[i] = SAME);
    const edge = faces[i]!.filter((v) => faces[up]!.includes(v)).slice(0, 2);
    const [p, q] = [verts[edge[0]!]!, verts[edge[1]!]!];
    const e = unit3(sub3(q, p));
    const [nc, np] = [normals[i]!, normals[up]!];
    const turn = Math.atan2(dot3(cross3(nc, np), e), dot3(nc, np));
    return (done[i] = after(place(up), about(p, e, turn * t)));
  };
  return faces.map((f, i) => {
    const m = place(i);
    return f.map((v) => apply(m, verts[v]!));
  });
}
/** The way the opened solid is best looked at: square to the face that stays. */
export function netNormal(body: NonNullable<LabFigure["body"]>): N3 {
  const root = body.parents.indexOf(-1);
  const p = body.faces[root]!.map((i) => body.verts[i]!);
  return unit3(cross3(sub3(p[1]!, p[0]!), sub3(p[2]!, p[0]!)));
}
