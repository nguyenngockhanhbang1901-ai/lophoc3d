// What stands on the stage of "Dựng hình 3D" (pure): exact points, lines, planes and one solid,
// and how the names in a command find them. Commands (rules.ts) make a new scene from the old one.
import {
  add,
  along,
  cross,
  div,
  dot,
  int,
  isNull,
  isZero,
  LabError,
  middle,
  minus,
  mul,
  nameTex,
  norm2,
  num3,
  ONE,
  p3,
  parallel,
  plus,
  samePoint,
  sqrt as sqrtOf,
  sub,
  times,
  ZERO,
  type N3,
  type P3,
  type Val,
} from "./num";
import { namesIn, type Body } from "./solids";

export type Tone = "edge" | "accent" | "second" | "third";
export interface Pt {
  p: P3;
  /** drawn as a dot (corners are not) */
  dot: boolean;
}
export interface Seg {
  a: P3;
  b: P3;
  tone: Tone;
  /** drawn past both ends, across the whole picture */
  long?: boolean;
  /** a helping line: thin and broken */
  thin?: boolean;
  arrow?: boolean;
  name?: string;
}
export interface PlaneObj {
  name: string;
  /** a point of it and its normal */
  p: P3;
  n: P3;
  tone: Exclude<Tone, "edge">;
  /** corners when only a part is shaded; else a wide piece of the plane */
  pts?: P3[];
  hidden?: boolean;
}
export interface LineObj {
  name: string;
  a: P3;
  u: P3;
  tone: Tone;
}
export interface Ball {
  name: string;
  o: P3;
  r: Val;
}
export interface MarkObj {
  at: P3;
  a: P3;
  b: P3;
  right: boolean;
}
export interface Scene {
  title: string;
  oxyz: boolean;
  unit: "" | "a";
  body: Body | null;
  points: Record<string, Pt>;
  segs: Seg[];
  planes: PlaneObj[];
  lines: LineObj[];
  balls: Ball[];
  marks: MarkObj[];
  /** drawn for the last question only */
  extra: { segs: Seg[]; marks: MarkObj[]; points: Record<string, Pt> };
  /** while one command runs: letters typed small (names of lines), or lines before points */
  small?: string[];
  lineFirst?: boolean;
}
export const EMPTY: Scene = {
  title: "",
  oxyz: false,
  unit: "",
  body: null,
  points: {},
  segs: [],
  planes: [],
  lines: [],
  balls: [],
  marks: [],
  extra: { segs: [], marks: [], points: {} },
};
export const NO_EXTRA: Scene["extra"] = { segs: [], marks: [], points: {} };

// ── finding things by name ──

export const ORIGIN = p3(ZERO, ZERO, ZERO);
export const AXES: Record<string, P3> = {
  ox: p3(ONE, ZERO, ZERO),
  oy: p3(ZERO, ONE, ZERO),
  oz: p3(ZERO, ZERO, ONE),
};
export type PtRef = { k: "pt"; name: string; p: P3 };
export type LineRef = { k: "line"; a: P3; u: P3; ends?: [string, string]; tex: string };
export type PlaneRef = { k: "plane"; p: P3; n: P3; names?: string[]; tex: string };
export type BallRef = { k: "ball"; o: P3; r: Val; tex: string };
export type Ref = PtRef | LineRef | PlaneRef | BallRef;

export function point(s: Scene, name: string): P3 {
  const q = s.points[name] ?? s.extra.points[name];
  if (!q) {
    if (s.oxyz && name === "O") return ORIGIN;
    throw new LabError(`Trong hình chưa có điểm ${name}`);
  }
  return q.p;
}
export const has = (s: Scene, name: string) => !!s.points[name] || (s.oxyz && name === "O");

export function planeOf(p: P3, q: P3, r: P3): { p: P3; n: P3 } | null {
  const n = cross(minus(q, p), minus(r, p));
  return isNull(n) ? null : { p, n };
}
export const offPlane = (x: P3, pl: { p: P3; n: P3 }): Val => dot(minus(x, pl.p), pl.n);
export const onPlane = (x: P3, pl: { p: P3; n: P3 }) => isZero(offPlane(x, pl));
export const onLine = (x: P3, l: { a: P3; u: P3 }) => parallel(minus(x, l.a), l.u);
export const footPlane = (x: P3, pl: { p: P3; n: P3 }): P3 =>
  minus(x, times(pl.n, div(offPlane(x, pl), norm2(pl.n))));
export const footLine = (x: P3, l: { a: P3; u: P3 }): P3 =>
  plus(l.a, times(l.u, div(dot(minus(x, l.a), l.u), norm2(l.u))));

function planeByNames(s: Scene, names: string[]): PlaneRef {
  if (names.length < 3) throw new LabError("Mặt phẳng cần ít nhất ba điểm");
  const ps = names.map((n) => point(s, n));
  const base = planeOf(ps[0]!, ps[1]!, ps[2]!);
  if (!base) throw new LabError(`Ba điểm ${names.slice(0, 3).join(", ")} thẳng hàng`);
  const out = names.find((_, i) => !onPlane(ps[i]!, base));
  if (out) throw new LabError(`Các điểm ${names.join(", ")} không cùng nằm trên một mặt phẳng`);
  return { k: "plane", ...base, names, tex: `(${names.map(nameTex).join("")})` };
}
const GREEK: Record<string, string> = { ANPHA: "\\alpha", BETA: "\\beta", DENTA: "\\Delta" };
export const objTex = (n: string) => GREEK[n] ?? nameTex(n);

export function basePlane(s: Scene): PlaneRef {
  const b = s.body;
  if (!b || b.kind === "ball") throw new LabError("Hình này không có mặt đáy");
  if (b.kind === "round") return { k: "plane", p: b.o, n: AXES["oz"]!, tex: "\\text{đáy}" };
  return planeByNames(s, b.base);
}
const coordinate = (w: string): PlaneRef | null => {
  const n = { oxy: "oz", oyz: "ox", oxz: "oy" }[w];
  return n
    ? { k: "plane", p: ORIGIN, n: AXES[n]!, tex: `(${w[0]!.toUpperCase()}${w.slice(1)})` }
    : null;
};

export function lineRef(s: Scene, text: string): LineRef | null {
  const w = text.trim();
  if (AXES[w]) return { k: "line", a: ORIGIN, u: AXES[w]!, tex: `O${w[1]}` };
  const l = s.lines.find((x) => x.name === w);
  if (l) return { k: "line", a: l.a, u: l.u, tex: lineTex(l.name) };
  const n = namesIn(w);
  if (n.length === 2 && n.join("") === w.replace(/\s/g, "")) {
    const [a, b] = n.map((x) => point(s, x)) as [P3, P3];
    if (samePoint(a, b)) throw new LabError(`${n[0]} và ${n[1]} trùng nhau`);
    return { k: "line", a, u: minus(b, a), ends: [n[0]!, n[1]!], tex: n.map(nameTex).join("") };
  }
  return null;
}
export const lineTex = (n: string) => GREEK[n] ?? nameTex(n.toLowerCase());

export function planeRef(s: Scene, text: string): PlaneRef | null {
  const w = text.replace(/[()\s]/g, "");
  if (/^(?:mat)?day$/.test(w)) return basePlane(s);
  const c = coordinate(w);
  if (c) return c;
  const p = s.planes.find((x) => x.name === w);
  if (p) return { k: "plane", p: p.p, n: p.n, tex: `(${objTex(p.name)})` };
  const n = namesIn(w);
  return n.length >= 3 && n.join("") === w ? planeByNames(s, n) : null;
}

/** Whatever these words of a command stand for. */
export function ref(s: Scene, text: string): Ref {
  const t = text.trim().replace(/^(?:cac|mot|hai) /, "");
  const kind =
    /^(?:diem|dinh|goc toa do|tam)\b/.exec(t)?.[0] ??
    /^(?:duong thang|dt|doan thang|doan|canh ben|canh day|canh|tia|duong cheo|truc|duong cao|duong)\b/.exec(
      t,
    )?.[0] ??
    /^(?:mat phang|mp|mat cau|mat ben|mat day|mat|tam giac|day)\b/.exec(t)?.[0] ??
    "";
  const rest = t.slice(kind.length).trim() || t;
  const unknown = () => new LabError(`Tôi chưa hiểu “${text.trim()}” là điểm, đường hay mặt nào`);
  if (/^(?:diem|dinh)$/.test(kind)) {
    const n = namesIn(rest);
    if (n.length !== 1) throw unknown();
    return { k: "pt", name: n[0]!, p: point(s, n[0]!) };
  }
  if (kind === "goc toa do") return { k: "pt", name: "O", p: ORIGIN };
  if (/^(?:mat cau)$/.test(kind)) {
    const b =
      s.balls.find((x) => x.name === rest.replace(/[()\s]/g, "")) ??
      (s.balls.length === 1 ? s.balls[0] : undefined);
    if (b) return { k: "ball", o: b.o, r: b.r, tex: `(${nameTex(b.name)})` };
    if (s.body?.kind === "ball")
      return { k: "ball", o: s.body.o, r: s.body.r, tex: `(${nameTex(s.body.name)})` };
    throw new LabError("Trong hình chưa có mặt cầu này");
  }
  if (/^(?:mat|mp|tam giac|day)/.test(kind)) {
    const p =
      /day$/.test(kind) && rest === t ? basePlane(s) : planeRef(s, /day$/.test(t) ? "day" : rest);
    if (p) return p;
    throw namesIn(rest).length === 1
      ? new LabError(`Trong hình chưa có mặt phẳng ${rest.replace(/[()]/g, "")}`)
      : unknown();
  }
  if (kind) {
    const l = lineRef(s, rest);
    if (l) return l;
    throw namesIn(rest).length === 1
      ? new LabError(`Trong hình chưa có đường thẳng ${rest.toLowerCase()}`)
      : unknown();
  }
  if (/^\(/.test(rest) || /^day$/.test(rest)) {
    const p = planeRef(s, rest);
    if (p) return p;
    const b = s.balls.find((x) => `(${x.name})` === rest);
    if (b) return { k: "ball", o: b.o, r: b.r, tex: `(${nameTex(b.name)})` };
    throw unknown();
  }
  const n = namesIn(rest);
  if (n.length === 1 && (s.lineFirst || s.small?.includes(rest))) {
    const l = s.lines.find((x) => x.name === rest);
    if (l) return { k: "line", a: l.a, u: l.u, tex: lineTex(l.name) };
  }
  if (n.length === 1 && n[0] === rest && has(s, rest))
    return { k: "pt", name: rest, p: point(s, rest) };
  const l = lineRef(s, rest);
  if (l) return l;
  const p = planeRef(s, rest);
  if (p) return p;
  if (n.length === 1 && n[0] === rest) throw new LabError(`Trong hình chưa có ${rest}`);
  throw unknown();
}
export function linesOnly(r: Ref, text: string): LineRef {
  if (r.k !== "line") throw new LabError(`“${text}” không phải là đường thẳng`);
  return r;
}
export function planesOnly(r: Ref, text: string): PlaneRef {
  if (r.k !== "plane") throw new LabError(`“${text}” không phải là mặt phẳng`);
  return r;
}

const LETTERS = "I J K E F H G L N M P Q R T U V".split(" ");
/** A free letter for a new point, the wanted one first. */
export function freeName(s: Scene, ...wanted: string[]): string {
  const taken = (n: string) =>
    !!s.points[n] || !!s.extra.points[n] || s.planes.some((p) => p.name === n);
  for (const n of [...wanted, ...LETTERS]) if (!taken(n)) return n;
  for (let i = 1; ; i++) if (!taken(`I${i}`)) return `I${i}`;
}
/** The name of the point standing there, if any. */
export const nameAt = (s: Scene, p: P3): string | undefined =>
  Object.entries({ ...s.points, ...s.extra.points }).find(([, q]) => samePoint(q.p, p))?.[0];

// ── meeting ──

export type Meet<T> = { k: "at"; p: P3; t: T } | { k: "parallel" } | { k: "in" } | { k: "skew" };
/** Two lines: where they meet (as a + t·u), or how they lie. */
export function meetLines(l: { a: P3; u: P3 }, m: { a: P3; u: P3 }): Meet<[Val, Val]> {
  const n = cross(l.u, m.u);
  const w = minus(m.a, l.a);
  if (isNull(n)) return onLine(m.a, l) ? { k: "in" } : { k: "parallel" };
  if (!isZero(dot(w, n))) return { k: "skew" };
  const d = norm2(n);
  const t = div(dot(cross(w, m.u), n), d);
  const r = div(dot(cross(w, l.u), n), d);
  return { k: "at", p: plus(l.a, times(l.u, t)), t: [t, r] };
}
export function meetPlane(l: { a: P3; u: P3 }, pl: { p: P3; n: P3 }): Meet<Val> {
  const d = dot(l.u, pl.n);
  if (isZero(d)) return onPlane(l.a, pl) ? { k: "in" } : { k: "parallel" };
  const t = div(dot(minus(pl.p, l.a), pl.n), d);
  return { k: "at", p: plus(l.a, times(l.u, t)), t };
}
/** The line shared by two planes. */
export function meetPlanes(
  p: { p: P3; n: P3 },
  q: { p: P3; n: P3 },
): { k: "at"; a: P3; u: P3 } | { k: "parallel" } | { k: "in" } {
  const u = cross(p.n, q.n);
  if (isNull(u)) return onPlane(q.p, p) ? { k: "in" } : { k: "parallel" };
  // go inside p, across u, until q
  const v = cross(p.n, u);
  const m = meetPlane({ a: p.p, u: v }, q);
  if (m.k !== "at") return { k: "parallel" };
  return { k: "at", a: m.p, u };
}
export const between = (t: Val) => t.n >= -1e-9 && t.n <= 1 + 1e-9;

// ── the solid cut by a plane ──

/** Corners of the polygon a plane cuts out of the solid, in order, with the edges they lie on. */
export function section(s: Scene, pl: { p: P3; n: P3 }): { p: P3; on: [string, string] | null }[] {
  const b = s.body;
  if (!b || b.kind !== "poly") throw new LabError("Chỉ cắt được hình chóp, lăng trụ, hộp, tứ diện");
  const edges = new Map<string, [string, string]>();
  for (const f of b.faces)
    f.forEach((x, i) => {
      const y = f[(i + 1) % f.length]!;
      edges.set([x, y].sort().join("|"), [x, y]);
    });
  const got: { p: P3; on: [string, string] | null }[] = [];
  const put = (p: P3, on: [string, string] | null) => {
    if (!got.some((g) => samePoint(g.p, p))) got.push({ p, on });
  };
  for (const [x, y] of edges.values()) {
    const [a, c] = [point(s, x), point(s, y)];
    const [da, dc] = [offPlane(a, pl), offPlane(c, pl)];
    if (isZero(da)) put(a, null);
    if (isZero(dc)) put(c, null);
    if (!isZero(da) && !isZero(dc) && da.n * dc.n < 0)
      put(along(a, c, div(da, sub(da, dc))), [x, y]);
  }
  if (got.length < 3) return [];
  // around the middle, in the plane
  const o = num3(middle(...got.map((g) => g.p)));
  const n = num3(pl.n);
  const first = num3(got[0]!.p);
  const e1: N3 = [first[0] - o[0], first[1] - o[1], first[2] - o[2]];
  const e2: N3 = [
    n[1] * e1[2] - n[2] * e1[1],
    n[2] * e1[0] - n[0] * e1[2],
    n[0] * e1[1] - n[1] * e1[0],
  ];
  const len2 = Math.hypot(...e2) || 1,
    len1 = Math.hypot(...e1) || 1;
  const turn = (p: P3) => {
    const q = num3(p);
    const d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
    const x = (d[0]! * e1[0] + d[1]! * e1[1] + d[2]! * e1[2]) / len1;
    const y = (d[0]! * e2[0] + d[1]! * e2[1] + d[2]! * e2[2]) / len2;
    return Math.atan2(y, x);
  };
  return got.sort((a, b) => turn(a.p) - turn(b.p));
}

/** Area of a flat polygon. */
export function areaOf(ps: P3[]): Val {
  let v: P3 = ORIGIN;
  for (let i = 1; i + 1 < ps.length; i++)
    v = plus(v, cross(minus(ps[i]!, ps[0]!), minus(ps[i + 1]!, ps[0]!)));
  const n2 = norm2(v);
  return div(sqrtOf(n2), int(2));
}
/** Volume of a convex solid by its faces. */
export function volumeOf(faces: P3[][], from: P3): Val {
  let v = ZERO;
  for (const f of faces)
    for (let i = 1; i + 1 < f.length; i++) {
      const d = dot(minus(f[0]!, from), cross(minus(f[i]!, from), minus(f[i + 1]!, from)));
      v = add(v, d.n < 0 ? mul(d, int(-1)) : d);
    }
  return div(v, int(6));
}
