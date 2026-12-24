// Solids that can be turned after they were drawn. Each piece (an edge, an arc, a letter) is an
// ordinary stroke that also says which solid it belongs to, so turning gives every piece its new
// place and a broken line where it is behind. Seen from far away (parallel lines stay parallel).
import { freeWay, type BoardStroke, type SolidKind } from "./board";

type P2 = [number, number];
type P3 = [number, number, number];
export type Solid = NonNullable<BoardStroke["o"]>;
type Model = Omit<Solid, "i">;
export type SolidPiece = Pick<BoardStroke, "p" | "s" | "d" | "t" | "o">;

const half = (v: number) => Math.round(v * 2) / 2;
const flat = (l: P2[]) => l.flat().map(half);

interface Shape {
  /** x, y on the base (1 = its size), height (1 = its height) */
  v: P3[];
  names: string[];
  faces: number[][];
  /** lines drawn on the base: seen when the base is */
  onBase: [number, number][];
  /** lines inside: always broken */
  inside: [number, number][];
}
const ring = (n: number, turn: number): P2[] =>
  Array.from({ length: n }, (_, i) => {
    const t = turn - (i * 2 * Math.PI) / n;
    return [Math.cos(t), Math.sin(t)];
  });
const sides = (n: number) =>
  Array.from({ length: n }, (_, i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n]);
const SHAPES: Record<Exclude<SolidKind, "cylinder" | "cone" | "sphere">, Shape> = (() => {
  // the base ABCD, A behind on the left
  const q = ring(4, (3 * Math.PI) / 4).map(([x, y]): P2 => [x, y]);
  const [A, B, C, D] = [q[0]!, q[3]!, q[2]!, q[1]!];
  const square = [A, B, C, D];
  const t = ring(3, Math.PI);
  const triangle = [t[0]!, t[2]!, t[1]!];
  const up = (l: P2[], z: number) => l.map(([x, y]): P3 => [x, y, z]);
  const box: Shape = {
    v: [...up(square, 0), ...up(square, 1)],
    names: ["A", "B", "C", "D", "A'", "B'", "C'", "D'"],
    faces: [[0, 1, 2, 3], [4, 5, 6, 7], ...sides(4)],
    onBase: [],
    inside: [],
  };
  const four = (top: P2, x: boolean): Shape => ({
    v: [...up(square, 0), [...top, 1], ...(x ? ([[0, 0, 0]] as P3[]) : [])],
    names: ["A", "B", "C", "D", "S", ...(x ? ["O"] : [])],
    faces: [
      [0, 1, 2, 3],
      [0, 1, 4],
      [1, 2, 4],
      [2, 3, 4],
      [3, 0, 4],
    ],
    onBase: x
      ? [
          [0, 2],
          [1, 3],
        ]
      : [],
    inside: x ? [[4, 5]] : [],
  });
  return {
    tetra: {
      v: [...up(triangle, 0), [0, 0, 1], [0, 0, 0]],
      names: ["A", "B", "C", "S", "H"],
      faces: [
        [0, 1, 2],
        [0, 1, 3],
        [1, 2, 3],
        [2, 0, 3],
      ],
      onBase: [],
      inside: [[3, 4]],
    },
    pyramid: four([0, 0], true),
    pyra: four(A, false),
    prism: {
      v: [...up(triangle, 0), ...up(triangle, 1)],
      names: ["A", "B", "C", "A'", "B'", "C'"],
      faces: [[0, 1, 2], [3, 4, 5], ...sides(3)],
      onBase: [],
      inside: [],
    },
    box: { ...box, v: box.v.map(([x, y, z]): P3 => [x * 1.25, y * 0.85, z]) },
    cube: box,
  };
})();

/** Where a point goes: right, up, and towards the one who looks. */
function look(o: Pick<Model, "a" | "b">, [x, y, z]: P3): P3 {
  const [ca, sa, cb, sb] = [Math.cos(o.a), Math.sin(o.a), Math.cos(o.b), Math.sin(o.b)];
  const [u, back] = [x * ca - y * sa, x * sa + y * ca];
  return [u, z * cb + back * sb, z * sb - back * cb];
}
const cross = (a: P3, b: P3, c: P3): P3 => {
  const [u, v] = [
    [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
  ] as [P3, P3];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
};

/** Every piece, always the same number in the same order for a kind. */
export function solidPieces(o: Model): SolidPiece[] {
  const [R, H] = o.r;
  const [cz, sz] = [Math.cos(o.z), Math.sin(o.z)];
  const mid = look(o, [0, 0, H / 2]);
  /** to the board: y goes down, turned about the middle of the solid */
  const put = ([x, y]: readonly number[]): P2 => {
    const [u, v] = [x! - mid[0], mid[1] - y!];
    return [o.c[0] + u * cz - v * sz, o.c[1] + u * sz + v * cz];
  };
  const at = (p: P3) => put(look(o, p));
  const out: Omit<SolidPiece, "o">[] = [];
  const line = (a: P2, b: P2, d: boolean) =>
    out.push({ p: flat([a, b]), s: 1, ...(d ? { d: 1 } : {}) });
  const name = (t: string, p: P2, from: P2) => {
    const l = Math.hypot(p[0] - from[0], p[1] - from[1]);
    const [ux, uy] = l > 4 ? [(p[0] - from[0]) / l, (p[1] - from[1]) / l] : [0.75, 0.65];
    out.push({ t, p: flat([[p[0] + ux * 20 - 8 * t.length, p[1] + uy * 21 - 17]]) });
  };
  if (o.k === "cylinder" || o.k === "cone" || o.k === "sphere") {
    const sb = Math.sin(o.b);
    /** part of a level circle at a height; 0 on the right, a quarter turn is behind */
    const arc = (z: number, from: number, to: number, d: boolean) => {
      const n = Math.max(6, Math.ceil((Math.abs(to - from) / (2 * Math.PI)) * 48));
      const y = look(o, [0, 0, z])[1];
      const l = Array.from({ length: n + 1 }, (_, i): P2 => {
        const t = from + ((to - from) * i) / n;
        return put([R * Math.cos(t), y + R * sb * Math.sin(t)]);
      });
      out.push({ p: flat(l), ...(d ? { d: 1 } : {}) });
    };
    const [zero, pi] = [0, Math.PI];
    if (o.k === "sphere") {
      const l = Array.from({ length: 49 }, (_, i): P2 => {
        const t = (i * 2 * pi) / 48;
        return put([mid[0] + R * Math.cos(t), mid[1] + R * Math.sin(t)]);
      });
      out.push({ p: flat(l) });
      arc(H / 2, -pi, zero, false);
      arc(H / 2, zero, pi, true);
      const c = put(mid);
      out.push({ t: "O", p: flat([[c[0] + 6, c[1] - 30]]) });
    } else if (o.k === "cylinder") {
      const rim = (z: number, x: number) => put([x * R, look(o, [0, 0, z])[1]]);
      arc(H, -pi, zero, false);
      arc(H, zero, pi, o.b < 0);
      arc(0, -pi, zero, false);
      arc(0, zero, pi, o.b >= 0);
      line(rim(H, -1), rim(0, -1), false);
      line(rim(H, 1), rim(0, 1), false);
      const [a, b] = [at([0, 0, H]), at([0, 0, 0])];
      line(a, b, true);
      out.push({ t: "O'", p: flat([[a[0] + 6, a[1] - 30]]) });
      out.push({ t: "O", p: flat([[b[0] + 6, b[1] - 30]]) });
    } else {
      const top = look(o, [0, 0, H])[1];
      // where the sides touch the base
      const t = Math.asin(Math.max(-1, Math.min(1, (R * sb) / (Math.abs(top) || 1e-6))));
      const foot = (a: number) => put([R * Math.cos(a), R * sb * Math.sin(a)]);
      const S = put([0, top]);
      line(S, foot(pi - t), false);
      line(S, foot(t), false);
      arc(0, pi - t, 2 * pi + t, false);
      arc(0, t, pi - t, o.b >= 0);
      const c = put([0, 0]);
      line(S, c, true);
      line(c, put([R, 0]), true);
      name("S", S, c);
      out.push({ t: "O", p: flat([[c[0] - 24, c[1] - 12]]) });
    }
  } else {
    const shape = SHAPES[o.k];
    const v = shape.v.map(([x, y, z]): P3 => [x * R, y * R, z * H]);
    const n = shape.faces.reduce((m, f) => Math.max(m, ...f), 0) + 1;
    const heart = v
      .slice(0, n)
      .reduce((s, p): P3 => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0] as P3);
    const seen = shape.faces.map((f) => {
      const [a, b, c] = [v[f[0]!]!, v[f[1]!]!, v[f[2]!]!];
      const m = cross(a, b, c);
      const outward =
        m[0] * (a[0] - heart[0]) + m[1] * (a[1] - heart[1]) + m[2] * (a[2] - heart[2]);
      return look(o, m)[2] * Math.sign(outward) > 1e-9;
    });
    const edges = new Map<string, { of: [number, number]; seen: boolean }>();
    shape.faces.forEach((f, k) =>
      f.forEach((a, i) => {
        const b = f[(i + 1) % f.length]!;
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        const had = edges.get(key);
        if (had) had.seen ||= seen[k]!;
        else edges.set(key, { of: [a, b], seen: seen[k]! });
      }),
    );
    const p = v.map(at);
    for (const e of edges.values()) line(p[e.of[0]]!, p[e.of[1]]!, !e.seen);
    if (o.x) {
      for (const [a, b] of shape.onBase) line(p[a]!, p[b]!, !seen[0]);
      for (const [a, b] of shape.inside) line(p[a]!, p[b]!, true);
    }
    shape.names.forEach((t, i) => {
      if (i < n) {
        const c = at(heart);
        const [x, y] = p[i]!;
        const meeting = [...edges.values()].flatMap(({ of: [a, b] }) =>
          a === i || b === i
            ? [Math.atan2(p[a === i ? b : a]![1] - y, p[a === i ? b : a]![0] - x)]
            : [],
        );
        const w = freeWay(meeting, Math.atan2(y - c[1], x - c[0]));
        out.push({
          t,
          p: flat([[x + 21 * Math.cos(w) - 7.5 * t.length, y + 21 * Math.sin(w) - 17]]),
        });
      } else if (o.x) out.push({ t, p: flat([[p[i]![0] - 8, p[i]![1] + 4]]) });
    });
  }
  return out.map((x, i) => ({ ...x, o: { ...o, i } }));
}

/** The usual way to look at it. */
const START: Record<SolidKind, P2> = {
  tetra: [-0.38, 0.36],
  pyramid: [0.42, 0.36],
  pyra: [0.42, 0.36],
  prism: [-0.38, 0.34],
  box: [0.4, 0.36],
  cube: [0.4, 0.36],
  cylinder: [0, 0.32],
  cone: [0, 0.32],
  sphere: [0, 0.3],
};
/** A solid filling a box dragged on the board. */
export function solidIn(
  k: SolidKind,
  l: number,
  t: number,
  w: number,
  h: number,
  names: boolean,
  extra: boolean,
): SolidPiece[] {
  const [a, b] = START[k];
  const c: P2 = [l + w / 2, t + h / 2];
  const model = (r: P2, m: P2 = c): Model => ({
    n: "",
    k,
    a,
    b,
    z: 0,
    c: m,
    r: [Math.min(5000, r[0]), Math.min(5000, r[1])],
    ...(extra ? { x: 1 as const } : {}),
  });
  /** how wide and tall it is drawn, without its letters */
  const size = (r: P2) => {
    const p = solidPieces(model(r)).flatMap((x) => (x.t === undefined ? x.p : []));
    const x = p.filter((_, i) => !(i % 2));
    const y = p.filter((_, i) => i % 2);
    const box = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    return { w: box[1]! - box[0]!, h: box[3]! - box[2]!, x: box[0]!, y: box[2]! };
  };
  let r: P2;
  if (k === "sphere") r = [w / 2, 1];
  else {
    const one = size([1000, 0]);
    const R = (w * 1000) / one.w;
    // an equal height for a cube: the side of its base
    r = [R, k === "cube" ? R * Math.SQRT2 : 0];
    if (k !== "cube") {
      // the base alone, then as much height as is left
      let [lo, hi] = [R * 0.2, 5000];
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2;
        if (size([R, m]).h > h) hi = m;
        else lo = m;
      }
      r = [R, lo];
    }
  }
  const s = size(r);
  // its middle is not the middle of what is seen: set it right in the box
  const m = model(r, [c[0] + (l - s.x), c[1] + (t - s.y)]);
  return solidPieces(m).filter((x) => names || x.t === undefined);
}

/** The same piece of the solid changed to `o`; letters renamed and pieces rubbed out stay so. */
export function refit(s: BoardStroke, o: Solid): BoardStroke {
  const { i, ...model } = o;
  const x = solidPieces(model)[i];
  if (!x) return s;
  const { d: _d, ...rest } = s;
  void _d;
  // a longer name than the usual one is still set in the middle
  const wider = x.t !== undefined && s.t !== undefined ? 7.5 * (s.t.length - x.t.length) : 0;
  return {
    ...rest,
    p: wider ? [half(x.p[0]! - wider), x.p[1]!] : x.p,
    o,
    ...(x.d ? { d: 1 as const } : {}),
  };
}
/** Turned by hand: across turns it about its axis, up and down changes where one looks from. */
export function spin(s: BoardStroke, across: number, down: number): BoardStroke {
  if (!s.o) return s;
  return refit(s, {
    ...s.o,
    a: s.o.a + across,
    b: Math.max(-1.55, Math.min(1.55, s.o.b + down)),
  });
}
/** All these strokes are one solid (letters included). */
export const oneSolid = (l: readonly BoardStroke[]) =>
  l.length > 0 && !!l[0]!.o && l.every((s) => s.o?.n === l[0]!.o!.n);
