// From a figure and a direction of view to the lines, areas and letters on the screen (pure). Seen
// from far away, so parallel lines stay parallel, as the textbook draws solids. What lies behind
// the solid is broken; the break is found exactly, not by eye.
import {
  add3,
  cross3,
  dot3,
  len3,
  mul3,
  plainName,
  sub3,
  unfold,
  unit3,
  type LabFigure,
  type LabTone,
} from "./figure";
import type { N3 } from "./num";

export interface View {
  /** degrees; 0 looks from the front */
  yaw: number;
  /** degrees above the ground */
  pitch: number;
  zoom: number;
}
export const HOME: View = { yaw: 22, pitch: 20, zoom: 1 };
export const AXES_HOME: View = { yaw: 118, pitch: 20, zoom: 1 };
export type P2 = [number, number];
export type Shape =
  | { k: "area"; pts: P2[]; tone: LabTone; alpha: number }
  | { k: "line"; pts: P2[]; tone: LabTone | "axis"; w: number; dash: boolean; arrow?: boolean }
  | { k: "ring"; c: P2; r: number; tone: LabTone; w: number }
  | { k: "ball"; c: P2; r: number; tone: LabTone }
  | { k: "dot"; c: P2; r: number; tone: LabTone }
  | { k: "text"; at: P2; s: string; size: number; tone: LabTone | "axis"; upright?: boolean };

interface Eye {
  /** right, up, and towards the viewer */
  r: N3;
  u: N3;
  e: N3;
}
export function eyeOf(v: Pick<View, "yaw" | "pitch">): Eye {
  const y = (v.yaw * Math.PI) / 180,
    p = (v.pitch * Math.PI) / 180;
  const e: N3 = [Math.cos(p) * Math.sin(y), -Math.cos(p) * Math.cos(y), Math.sin(p)];
  const r: N3 = [Math.cos(y), Math.sin(y), 0];
  return { e, r, u: cross3(e, r) };
}
/** Looking straight at a plane, from the side the viewer is on. */
export function facing(n: N3, from: View): View {
  const e = eyeOf(from).e;
  const m = unit3(dot3(n, e) < 0 ? mul3(n, -1) : n);
  const pitch = (Math.asin(Math.max(-1, Math.min(1, m[2]))) * 180) / Math.PI;
  const level = Math.hypot(m[0], m[1]);
  return { ...from, pitch, yaw: level < 1e-6 ? 0 : (Math.atan2(m[0], -m[1]) * 180) / Math.PI };
}

// ── what hides what ──

type Hider = (p: N3) => boolean;
interface Half {
  n: N3;
  d: number;
}
function halves(body: NonNullable<LabFigure["body"]>): Half[] {
  const used = [...new Set(body.faces.flat())].map((i) => body.verts[i]!);
  const mid = mul3(used.reduce<N3>(add3, [0, 0, 0]), 1 / used.length);
  return body.faces.map((f) => {
    const p = f.map((i) => body.verts[i]!);
    let n: N3 = [0, 0, 0];
    p.forEach((a, i) => {
      n = add3(n, cross3(a, p[(i + 1) % p.length]!));
    });
    n = unit3(n);
    if (dot3(n, sub3(mid, p[0]!)) > 0) n = mul3(n, -1);
    return { n, d: dot3(n, p[0]!) };
  });
}
/** the sight ray from p towards the viewer goes through the inside of a convex solid */
function behindSolid(list: Half[], e: N3, size: number): Hider {
  const eps = size * 1e-5;
  return (p) => {
    let lo = 0,
      hi = Infinity;
    for (const { n, d } of list) {
      const a = dot3(n, e),
        b = d - dot3(n, p);
      if (Math.abs(a) < 1e-9) {
        // along this face: on it is not inside
        if (b < eps) return false;
        continue;
      }
      const t = b / a;
      if (a > 0) hi = Math.min(hi, t);
      else lo = Math.max(lo, t);
      if (hi - lo <= eps) return false;
    }
    return hi - lo > eps * 4;
  };
}
function behindBall(o: N3, r: number, e: N3): Hider {
  return (p) => {
    const q = sub3(p, o);
    const b = dot3(q, e);
    const c = dot3(q, q) - r * r;
    const D = b * b - c;
    if (D <= r * r * 1e-6) return false;
    // a little more than nothing: chords of a drawn circle run just under the surface
    return -b + Math.sqrt(D) > r * 0.02;
  };
}
/** a piece of a plane in space with axes covers what is behind it */
function behindPlane(pts: N3[], n: N3, e: N3, size: number): Hider {
  const a = dot3(n, e);
  if (Math.abs(a) < 0.03) return () => false;
  const mid = mul3(pts.reduce<N3>(add3, [0, 0, 0]), 1 / pts.length);
  return (p) => {
    const t = dot3(n, sub3(pts[0]!, p)) / a;
    if (t <= size * 1e-3) return false;
    const q = add3(p, mul3(e, t));
    return pts.every((c, i) => {
      const s = cross3(sub3(pts[(i + 1) % pts.length]!, c), n);
      return dot3(s, sub3(q, c)) * dot3(s, sub3(mid, c)) >= 0;
    });
  };
}
/** a segment cut where it goes behind or comes out */
export function cutUp(
  a: N3,
  b: N3,
  hidden: Hider,
  samples = 20,
): { a: N3; b: N3; hidden: boolean }[] {
  const at = (t: number) => add3(a, mul3(sub3(b, a), t));
  const out: { a: N3; b: N3; hidden: boolean }[] = [];
  let from = 0;
  let t0 = 0.5 / samples;
  let state = hidden(at(t0));
  for (let i = 1; i < samples; i++) {
    const t1 = (i + 0.5) / samples;
    const h = hidden(at(t1));
    if (h !== state) {
      let lo = t0,
        hi = t1;
      for (let k = 0; k < 18; k++) {
        const m = (lo + hi) / 2;
        if (hidden(at(m)) === state) lo = m;
        else hi = m;
      }
      out.push({ a: at(from), b: at(lo), hidden: state });
      from = lo;
      state = h;
    }
    t0 = t1;
  }
  out.push({ a: at(from), b, hidden: state });
  return out.filter((p) => len3(sub3(p.b, p.a)) > 1e-9);
}

// ── framing ──

export interface Frame {
  c: N3;
  /** the size of the stage */
  r: number;
  /** what must stay on the screen whatever way it is turned */
  pts: N3[];
}
/** Where the usual look at this figure is from. */
export function homeOf(f: LabFigure): View {
  if (f.axes) return AXES_HOME;
  // a base ABC has B in front: seen from a little to the left it stands clear of A
  if (f.body?.round) return { ...HOME, yaw: 0 };
  return f.body && f.body.faces[0]!.length === 3 ? { ...HOME, yaw: -9 } : HOME;
}
const middleOf = (l: N3[]): N3 => {
  const k = [0, 1, 2].map((i) => {
    const xs = l.map((p) => p[i]!);
    return (Math.min(...xs) + Math.max(...xs)) / 2;
  });
  return [k[0]!, k[1]!, k[2]!];
};
const reachOf = (l: N3[], o: N3) => Math.max(1e-6, ...l.map((p) => len3(sub3(p, o))));
/** What the picture must show. */
export function frameOf(f: LabFigure): Frame {
  const named = f.points.map((p) => p.p as N3);
  if (f.axes) {
    const far = [
      ...named,
      ...f.balls.flatMap((b) => [add3(b.o, [b.r, b.r, b.r]), sub3(b.o, [b.r, b.r, b.r])]),
    ];
    const r = Math.max(3, ...far.flatMap((p) => p.map(Math.abs))) * 1.25;
    const ends = [1, -0.55].flatMap((k) => [
      [k * r, 0, 0] as N3,
      [0, k * r, 0] as N3,
      [0, 0, k * r] as N3,
    ]);
    return { c: [0, 0, 0.2 * r], r, pts: [...ends, ...far] };
  }
  const solid: N3[] = [
    ...(f.body ? [...new Set(f.body.faces.flat())].map((i) => f.body!.verts[i]! as N3) : []),
    ...f.balls.flatMap((b) =>
      Array.from({ length: 24 }, (_, i) => {
        const t = (i * Math.PI) / 12;
        return add3(b.o, [b.r * Math.cos(t), 0, b.r * Math.sin(t)]);
      }),
    ),
  ];
  const base = solid.length ? solid : named.length ? named : [[0, 0, 0] as N3, [1, 1, 1] as N3];
  const c = middleOf(base);
  const pts = [...base, ...named];
  return { c, r: reachOf(pts, c), pts };
}
/** The scale at which a frame fits, the same for every turn about the upright axis. */
function fit(fr: Frame, pitch: number, w: number, h: number): number {
  const p = (pitch * Math.PI) / 180;
  let across = 1e-6,
    up = 1e-6;
  for (const q of fr.pts) {
    const d = sub3(q, fr.c);
    const level = Math.hypot(d[0], d[1]);
    across = Math.max(across, level);
    up = Math.max(up, Math.abs(d[2]) * Math.cos(p) + level * Math.abs(Math.sin(p)));
  }
  return Math.min(w / across, h / up);
}

// ── the picture ──

export interface Options {
  width: number;
  height: number;
  /** 0 closed … 1 flat */
  fold?: number;
  names?: boolean;
  frame?: Frame;
  /** letters, in px */
  letter?: number;
}
/** a rectangle of the plane over all that is on the stage */
export function widePlane(p: N3, n: N3, fr: Frame, all: N3[], axes: boolean): N3[] {
  const m = unit3(n);
  const level = Math.hypot(m[0], m[1]) < 1e-6;
  const u = level ? ([1, 0, 0] as N3) : unit3(cross3([0, 0, 1], m));
  const v = cross3(m, u);
  const c = sub3(fr.c, mul3(m, dot3(m, sub3(fr.c, p))));
  if (axes) {
    const k = fr.r * 0.62;
    return (
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const
    ).map(([a, b]) => add3(c, add3(mul3(u, a * k), mul3(v, b * k))));
  }
  const xs = all.map((q) => dot3(sub3(q, c), u)),
    ys = all.map((q) => dot3(sub3(q, c), v));
  const grow = fr.r * 0.32;
  const [x0, x1] = [Math.min(...xs) - grow, Math.max(...xs) + grow];
  const [y0, y1] = [Math.min(...ys) - grow, Math.max(...ys) + grow];
  return (
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ] as const
  ).map(([a, b]) => add3(c, add3(mul3(u, a), mul3(v, b))));
}

export function drawFigure(f: LabFigure, view: View, o: Options): Shape[] {
  const fold = o.fold ?? 0;
  const eye = eyeOf(view);
  const closed = o.frame ?? frameOf(f);
  const letter = o.letter ?? 20;
  const [w2, h2] = [o.width, o.height].map((x) => Math.max(30, x / 2 - letter * 1.7)) as [
    number,
    number,
  ];
  let fr = closed;
  let k = fit(closed, view.pitch, w2, h2);
  if (fold > 0 && f.body) {
    // from the closed solid to the open one: the middle and the scale go over together
    const net = unfold(f.body, 1).flat();
    const c = middleOf(net);
    const xs = net.map((q) => Math.abs(dot3(sub3(q, c), eye.r))),
      ys = net.map((q) => Math.abs(dot3(sub3(q, c), eye.u)));
    const open = Math.min(w2 / Math.max(...xs, 1e-6), h2 / Math.max(...ys, 1e-6));
    // never wider than the screen while the faces swing
    const now = unfold(f.body, fold).flat();
    const o1 = add3(mul3(closed.c, 1 - fold), mul3(c, fold));
    const swing = Math.min(
      w2 / Math.max(...now.map((q) => Math.abs(dot3(sub3(q, o1), eye.r))), 1e-6),
      h2 / Math.max(...now.map((q) => Math.abs(dot3(sub3(q, o1), eye.u))), 1e-6),
    );
    k = Math.min(k ** (1 - fold) * open ** fold, swing);
    fr = { c: add3(mul3(closed.c, 1 - fold), mul3(c, fold)), r: closed.r, pts: net };
  }
  k *= view.zoom;
  const to = (p: N3): P2 => {
    const q = sub3(p, fr.c);
    return [o.width / 2 + dot3(q, eye.r) * k, o.height / 2 - dot3(q, eye.u) * k];
  };
  const out: Shape[] = [];
  const text = (
    at: P2,
    s: string,
    tone: LabTone | "axis" = "edge",
    upright = false,
    size = letter,
  ) => out.push({ k: "text", at, s, size, tone, ...(upright ? { upright } : {}) });

  if (fold > 0 && f.body) {
    drawNet();
    return out;
  }

  const verts = f.body ? [...new Set(f.body.faces.flat())].map((i) => f.body!.verts[i]!) : [];
  const all: N3[] = [...verts, ...f.points.map((p) => p.p)];
  const wide = f.planes.map((p) => p.pts ?? widePlane(p.p, p.n, fr, all, f.axes));
  const list = f.body ? halves(f.body) : [];
  const hiders: Hider[] = [
    ...(f.body ? [behindSolid(list, eye.e, fr.r)] : []),
    ...f.balls.map((b) => behindBall(b.o, b.r, eye.e)),
    ...(f.axes ? f.planes.map((p, i) => behindPlane(wide[i]!, p.n, eye.e, fr.r)) : []),
  ];
  const hidden: Hider = (p) => hiders.some((h) => h(p));
  // the axes stay whole behind a plane: only solids break them
  const solids = hiders.slice(0, (f.body ? 1 : 0) + f.balls.length);
  const bySolid: Hider = (p) => solids.some((h) => h(p));
  const stroke = (
    a: N3,
    b: N3,
    tone: LabTone | "axis",
    w: number,
    more: { dash?: boolean; arrow?: boolean } = {},
  ) => {
    const parts = more.dash
      ? [{ a, b, hidden: true }]
      : cutUp(a, b, tone === "axis" ? bySolid : hidden);
    parts.forEach((p, i) =>
      out.push({
        k: "line",
        pts: [to(p.a), to(p.b)],
        tone,
        w,
        dash: p.hidden,
        ...(more.arrow && i === parts.length - 1 ? { arrow: true } : {}),
      }),
    );
  };
  /** a closed or open bent line, its visible and hidden runs each in one piece */
  const curve = (ps: N3[], tone: LabTone, w: number) => {
    let run: N3[] = [];
    let state: boolean | null = null;
    const end = () => {
      if (run.length > 1 && state !== null)
        out.push({ k: "line", pts: run.map(to), tone, w, dash: state });
    };
    ps.slice(1).forEach((b, i) => {
      const a = ps[i]!;
      const h = hidden(mul3(add3(a, b), 0.5));
      if (h !== state) {
        end();
        run = [a];
        state = h;
      }
      run.push(b);
    });
    end();
  };

  // shaded planes first, the solid over them
  f.planes.forEach((p, i) => {
    out.push({ k: "area", pts: wide[i]!.map(to), tone: p.tone, alpha: p.pts ? 0.24 : 0.14 });
    if (!p.pts) {
      const c = wide[i]!;
      out.push({ k: "line", pts: [...c, c[0]!].map(to), tone: p.tone, w: 1.2, dash: false });
      // the name in the corner nearest to the viewer's left, inside
      const corners = c.map(to);
      const best = corners.reduce(
        (m, q, j) => (q[0] - q[1] < corners[m]![0] - corners[m]![1] ? j : m),
        0,
      );
      const mid: P2 = [
        corners.reduce((x, q) => x + q[0], 0) / 4,
        corners.reduce((x, q) => x + q[1], 0) / 4,
      ];
      const q = corners[best]!;
      const d = Math.hypot(mid[0] - q[0], mid[1] - q[1]) || 1;
      const s = Math.min(letter * 2, d * 0.4);
      text(
        [q[0] + ((mid[0] - q[0]) / d) * s, q[1] + ((mid[1] - q[1]) / d) * s],
        `(${plainName(p.name)})`,
        p.tone,
      );
    }
  });
  if (f.body)
    for (const face of f.body.faces) {
      if (f.body.round && face.length <= 4) continue;
      out.push({
        k: "area",
        pts: face.map((i) => to(f.body!.verts[i]!)),
        tone: "edge",
        alpha: 0.05,
      });
    }

  if (f.axes) drawAxes();
  if (f.body) drawBody(f.body);
  for (const b of f.balls) {
    const c = to(b.o);
    out.push({ k: "ball", c, r: b.r * k, tone: "accent" });
    out.push({ k: "ring", c, r: b.r * k, tone: "edge", w: 2 });
    const loop: N3[] = Array.from({ length: 73 }, (_, i) => {
      const t = (i * Math.PI) / 36;
      return add3(b.o, [b.r * Math.cos(t), b.r * Math.sin(t), 0]);
    });
    curve(loop, "edge", 1.4);
    if (b.name) text([c[0] + b.r * k * 0.74 + 12, c[1] - b.r * k * 0.74 - 10], `(${b.name})`);
  }

  for (const s of f.segs) {
    const w = s.thin ? 1.4 : 2.4;
    if (s.long) {
      const u = unit3(sub3(s.b, s.a));
      // over the whole stage, about its middle
      const m = dot3(sub3(fr.c, s.a), u);
      const off = len3(sub3(add3(s.a, mul3(u, m)), fr.c));
      const half =
        Math.sqrt(Math.max(0, fr.r * fr.r * (f.axes ? 1 : 1.35) - off * off)) || fr.r * 0.6;
      const ends = [m - half, m + half];
      const own = f.axes ? [0] : [0, len3(sub3(s.b, s.a))];
      const lo = Math.min(ends[0]!, ...own.map((t) => t - fr.r * 0.15)),
        hi = Math.max(ends[1]!, ...own.map((t) => t + fr.r * 0.15));
      const [p, q] = [add3(s.a, mul3(u, lo)), add3(s.a, mul3(u, hi))];
      stroke(p, q, s.tone, 2.2);
      if (s.name) {
        const [a, b] = [to(p), to(q)];
        const [top, low] = a[1] < b[1] ? [a, b] : [b, a];
        const l = Math.hypot(low[0] - top[0], low[1] - top[1]) || 1;
        const [x, y] = [(low[0] - top[0]) / l, (low[1] - top[1]) / l];
        // beside the line near its upper end, on the side that is higher up
        const up = x > 0 ? 1 : -1;
        const along = Math.min(l * 0.1, letter);
        text(
          [
            top[0] + x * along + y * up * letter * 0.75,
            top[1] + y * along - x * up * letter * 0.75,
          ],
          plainName(s.name),
          s.tone,
        );
      }
    } else stroke(s.a, s.b, s.tone, w, { dash: !!s.thin, arrow: !!s.arrow });
  }
  const size = fr.r * 0.085;
  for (const m of f.marks) {
    const [u, v] = [unit3(sub3(m.a, m.at)), unit3(sub3(m.b, m.at))];
    const fit = Math.min(size, len3(sub3(m.a, m.at)) * 0.4, len3(sub3(m.b, m.at)) * 0.4);
    const pts: N3[] = m.right
      ? [add3(m.at, mul3(u, fit)), add3(m.at, mul3(add3(u, v), fit)), add3(m.at, mul3(v, fit))]
      : Array.from({ length: 13 }, (_, i) =>
          add3(m.at, mul3(unit3(add3(mul3(u, 1 - i / 12), mul3(v, i / 12))), fit * 1.7)),
        );
    out.push({
      k: "line",
      pts: pts.map(to),
      tone: m.right ? "edge" : "second",
      w: 1.4,
      dash: false,
    });
  }
  for (const p of f.points) if (p.dot) out.push({ k: "dot", c: to(p.p), r: 3.4, tone: "edge" });
  if (o.names !== false) drawNames();
  return out;

  function drawBody(body: NonNullable<LabFigure["body"]>) {
    if (!body.round) {
      const seen = new Set<string>();
      for (const face of body.faces)
        face.forEach((i, j) => {
          const h = face[(j + 1) % face.length]!;
          const key = i < h ? `${i}|${h}` : `${h}|${i}`;
          if (seen.has(key)) return;
          seen.add(key);
          const [a, b] = [body.verts[i]!, body.verts[h]!];
          // an edge is seen whole or hidden whole: hidden when both its faces look away
          const both = body.faces
            .map((x, n) => (x.includes(i) && x.includes(h) ? n : -1))
            .filter((n) => n >= 0);
          const away = both.every((n) => dot3(list[n]!.n, eye.e) <= 1e-6);
          const cover = away || hiders.slice(1).some((q) => q(mul3(add3(a, b), 0.5)));
          out.push({ k: "line", pts: [to(a), to(b)], tone: "edge", w: 2.4, dash: cover });
        });
      return;
    }
    for (const face of body.faces)
      if (face.length > 4)
        curve(
          [...face, face[0]!].map((i) => body.verts[i]!),
          "edge",
          2.2,
        );
    // the two outlines of the side: between a strip that looks here and one that looks away
    const strips = body.faces.map((x, n) => ({ x, n })).filter(({ x }) => x.length <= 4);
    strips.forEach(({ x, n }, i) => {
      const next = strips[(i + 1) % strips.length]!;
      if (dot3(list[n]!.n, eye.e) > 0 === dot3(list[next.n]!.n, eye.e) > 0) return;
      const [a, b] = x.filter((v) => next.x.includes(v));
      if (a === undefined || b === undefined) return;
      out.push({
        k: "line",
        pts: [to(body.verts[a]!), to(body.verts[b]!)],
        tone: "edge",
        w: 2.2,
        dash: false,
      });
    });
  }
  function drawAxes() {
    const L = fr.r;
    const step = niceStep(L);
    (["x", "y", "z"] as const).forEach((name, i) => {
      const u: N3 = [i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0];
      stroke(mul3(u, -L * 0.55), mul3(u, L), "axis", 1.8, { arrow: true });
      const tip = to(mul3(u, L));
      const o0 = to([0, 0, 0]);
      const d = Math.hypot(tip[0] - o0[0], tip[1] - o0[1]);
      if (d < 6) return;
      const side: P2 = [-(tip[1] - o0[1]) / d, (tip[0] - o0[0]) / d];
      text([tip[0] + side[0] * letter * 0.8, tip[1] + side[1] * letter * 0.8], name, "axis");
      for (let t = -Math.floor((L * 0.5) / step) * step; t < L * 0.93; t += step) {
        if (Math.abs(t) < step / 2) continue;
        const c = to(mul3(u, t));
        out.push({
          k: "line",
          pts: [
            [c[0] - side[0] * 3.5, c[1] - side[1] * 3.5],
            [c[0] + side[0] * 3.5, c[1] + side[1] * 3.5],
          ],
          tone: "axis",
          w: 1.3,
          dash: false,
        });
        text(
          [c[0] - side[0] * 12, c[1] - side[1] * 12],
          String(Math.round(t * 100) / 100).replace(".", ","),
          "axis",
          true,
          letter * 0.6,
        );
      }
    });
  }
  function drawNames() {
    const mid = to(fr.c);
    const spots: { at: P2; s: string }[] = [];
    // directions of lines at a point, so that its letter stands clear of them
    const rays = (p: N3): P2[] => {
      const c = to(p);
      const near = (q: N3) => len3(sub3(q, p)) < fr.r * 1e-4;
      const got: P2[] = [];
      const add = (q: N3) => {
        const d = to(q);
        const l = Math.hypot(d[0] - c[0], d[1] - c[1]);
        if (l > 3) got.push([(d[0] - c[0]) / l, (d[1] - c[1]) / l]);
      };
      if (f.body && !f.body.round)
        for (const x of f.body.faces)
          x.forEach((i, j) => {
            const [a, b] = [f.body!.verts[i]!, f.body!.verts[x[(j + 1) % x.length]!]!];
            if (near(a)) add(b);
            else if (near(b)) add(a);
            else if (
              Math.abs(len3(sub3(p, a)) + len3(sub3(p, b)) - len3(sub3(a, b))) <
              fr.r * 1e-4
            ) {
              add(a);
              add(b);
            }
          });
      for (const s of f.segs)
        if (near(s.a)) add(s.b);
        else if (near(s.b)) add(s.a);
        else if (
          Math.abs(len3(sub3(p, s.a)) + len3(sub3(p, s.b)) - len3(sub3(s.a, s.b))) <
          fr.r * 1e-4
        ) {
          add(s.a);
          add(s.b);
        }
      return got;
    };
    for (const p of f.points) {
      const c = to(p.p);
      const lines = rays(p.p);
      let out0: P2 = [c[0] - mid[0], c[1] - mid[1]];
      const l0 = Math.hypot(...out0);
      out0 = l0 < 6 ? [0.6, 0.8] : [out0[0] / l0, out0[1] / l0];
      let best: P2 = out0;
      let score = -Infinity;
      for (let i = 0; i < 24; i++) {
        const t = (i * Math.PI) / 12;
        const d: P2 = [Math.cos(t), Math.sin(t)];
        const clear = lines.length
          ? Math.min(
              ...lines.map((r) => Math.acos(Math.max(-1, Math.min(1, r[0] * d[0] + r[1] * d[1])))),
            )
          : Math.PI;
        const at: P2 = [c[0] + d[0] * letter * 0.85, c[1] + d[1] * letter * 0.85];
        const crowd = spots.some((q) => Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < letter * 0.8)
          ? 1.2
          : 0;
        const v = Math.min(clear, 1.1) + 0.45 * (d[0] * out0[0] + d[1] * out0[1]) - crowd;
        if (v > score) [score, best] = [v, d];
      }
      const at: P2 = [c[0] + best[0] * letter * 0.85, c[1] + best[1] * letter * 0.85];
      spots.push({ at, s: p.n });
      text(at, p.n);
    }
  }
  function drawNet() {
    const body = f.body!;
    const faces = unfold(body, fold);
    const strips = (x: number[]) => body.round && x.length <= 4;
    faces.forEach((p, i) =>
      out.push({
        k: "area",
        pts: p.map(to),
        tone: i === 0 || body.faces[i]!.length > 4 ? "accent" : "third",
        alpha: strips(body.faces[i]!) ? 0.16 : 0.14,
      }),
    );
    faces.forEach((p, i) => {
      const x = body.faces[i]!;
      if (!strips(x)) {
        out.push({ k: "line", pts: [...p, p[0]!].map(to), tone: "edge", w: 2.2, dash: false });
        return;
      }
      // a strip of a curved side: only its ends, and the first and last strip their outer edge
      const hung = body.parents.filter((q, j) => q === i && strips(body.faces[j]!)).length;
      const cone = x.length === 3;
      const ends: [N3, N3][] = cone
        ? [[p[1]!, p[2]!]]
        : [
            [p[0]!, p[1]!],
            [p[2]!, p[3]!],
          ];
      if (hung === 0) {
        const up = body.faces[body.parents[i]!]!;
        const free = x.findIndex((v) => !up.includes(v));
        const pair: [N3, N3] = cone
          ? [p[0]!, p[free]!]
          : free === 0 || free === 3
            ? [p[0]!, p[3]!]
            : [p[1]!, p[2]!];
        ends.push(pair);
      }
      for (const [a, b] of ends)
        out.push({ k: "line", pts: [to(a), to(b)], tone: "edge", w: 2.2, dash: false });
    });
    if (o.names === false || !body.names.length) return;
    const mid = to(fr.c);
    const spots: P2[] = [];
    faces.forEach((p, i) =>
      p.forEach((q, j) => {
        const c = to(q);
        if (spots.some((s) => Math.hypot(s[0] - c[0], s[1] - c[1]) < 4)) return;
        spots.push(c);
        const d = Math.hypot(c[0] - mid[0], c[1] - mid[1]) || 1;
        text(
          [
            c[0] + ((c[0] - mid[0]) / d) * letter * 0.8,
            c[1] + ((c[1] - mid[1]) / d) * letter * 0.8,
          ],
          body.names[body.faces[i]![j]!]!,
        );
      }),
    );
  }
}
export const niceStep = (L: number) => {
  const raw = L / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.8)!;
};

// ── colours, and the same picture as a file ──

export type Palette = Record<LabTone | "axis" | "paper", string>;
export const LIGHT: Palette = {
  edge: "#0f172a",
  accent: "#1d4ed8",
  second: "#dc2626",
  third: "#15803d",
  axis: "#475569",
  paper: "#ffffff",
};
export const DARK: Palette = {
  edge: "#e2e8f0",
  accent: "#60a5fa",
  second: "#fb7185",
  third: "#4ade80",
  axis: "#94a3b8",
  paper: "#0b1220",
};
export const MONO: Palette = {
  edge: "#111111",
  accent: "#111111",
  second: "#111111",
  third: "#111111",
  axis: "#444444",
  paper: "#ffffff",
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
/** letter and its small number or primes */
export const nameParts = (s: string) => {
  const m = /^(\(?[^\d']+)(\d*)('*)(\)?)$/.exec(s);
  return m
    ? { main: m[1]!, low: m[2]!, high: "′".repeat(m[3]!.length), end: m[4]! }
    : { main: s, low: "", high: "", end: "" };
};
export function toSvg(
  shapes: Shape[],
  width: number,
  height: number,
  c: Palette = LIGHT,
  paper = true,
): string {
  const out: string[] = [];
  for (const s of shapes) {
    const color = c[s.tone];
    if (s.k === "area")
      out.push(
        `<polygon points="${s.pts.map((p) => p.map(f1).join(",")).join(" ")}" fill="${color}" fill-opacity="${s.alpha}"/>`,
      );
    else if (s.k === "line") {
      out.push(
        `<polyline points="${s.pts.map((p) => p.map(f1).join(",")).join(" ")}" fill="none" stroke="${color}" stroke-width="${s.w}" stroke-linecap="round" stroke-linejoin="round"${s.dash ? ' stroke-dasharray="7 6"' : ""}/>`,
      );
      if (s.arrow)
        out.push(
          `<polygon points="${arrowHead(s.pts)
            .map((p) => p.map(f1).join(","))
            .join(" ")}" fill="${color}"/>`,
        );
    } else if (s.k === "ring" || s.k === "ball")
      out.push(
        `<circle cx="${f1(s.c[0])}" cy="${f1(s.c[1])}" r="${f1(s.r)}" ${s.k === "ring" ? `fill="none" stroke="${color}" stroke-width="${s.w}"` : `fill="${color}" fill-opacity="0.07"`}/>`,
      );
    else if (s.k === "dot")
      out.push(`<circle cx="${f1(s.c[0])}" cy="${f1(s.c[1])}" r="${s.r}" fill="${color}"/>`);
    else {
      const p = nameParts(s.s);
      const small = s.size * 0.65;
      out.push(
        `<text x="${f1(s.at[0])}" y="${f1(s.at[1] + s.size * 0.33)}" text-anchor="middle" font-family="'Times New Roman',Times,serif" font-size="${f1(s.size)}"${s.upright ? "" : ' font-style="italic"'} fill="${color}">${esc(p.main)}${p.low ? `<tspan font-size="${f1(small)}" dy="${f1(s.size * 0.2)}">${p.low}</tspan>` : ""}${p.high}${p.end}</text>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${paper ? `<rect width="100%" height="100%" fill="${c.paper}"/>` : ""}${out.join("")}</svg>`;
}
export function arrowHead(pts: P2[], size = 11): P2[] {
  const [a, b] = [pts[pts.length - 2]!, pts[pts.length - 1]!];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [x, y] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  return [
    b,
    [b[0] - x * size - y * size * 0.36, b[1] - y * size + x * size * 0.36],
    [b[0] - x * size + y * size * 0.36, b[1] - y * size - x * size * 0.36],
  ];
}
export { unfold };
