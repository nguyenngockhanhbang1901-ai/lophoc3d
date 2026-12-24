// "Dựng hình" (pure): points, lines and circles that hang on one another. Each is an ordinary
// stroke, so saving, watching, the PDF and the eraser need nothing new; `e` says what it is made
// from, and settle() puts everything that hangs on a moved point where it belongs.
import { freeWay, isWords, type BoardStroke, type GeoKind } from "./board";
import { snapPoint } from "./shapes";

type P = [number, number];
export const GEO_TOOLS = [
  ["move", "Kéo điểm", "Kéo một điểm hoặc một đỉnh của hình, cái gì dựng từ đó đổi theo"],
  ["pt", "Điểm", "Chạm để đặt điểm; chạm lên đường thì điểm nằm trên đường"],
  ["seg", "Đoạn thẳng", "Chạm hai điểm, hoặc kéo từ điểm này sang điểm kia"],
  ["line", "Đường thẳng", "Chạm hai điểm, hoặc kéo từ điểm này sang điểm kia"],
  ["circ", "Đường tròn", "Chạm tâm rồi chạm một điểm trên đường tròn"],
  ["mid", "Trung điểm", "Chạm một đoạn thẳng, một cạnh của hình, hoặc chạm hai điểm"],
  ["par", "Song song", "Chạm một đường hoặc một cạnh, rồi chạm điểm nó đi qua"],
  ["perp", "Vuông góc", "Chạm một đường hoặc một cạnh, rồi chạm điểm nó đi qua"],
  ["meet", "Giao điểm", "Chạm chỗ hai đường cắt nhau, hoặc chạm lần lượt hai đường"],
] as const;
export type GeoTool = (typeof GEO_TOOLS)[number][0];
/** What to do next, once the first thing has been tapped. */
export const nextTap = (tool: GeoTool, waiting: "point" | "line"): string =>
  tool === "circ"
    ? "Đã có tâm. Giờ chạm một điểm trên đường tròn"
    : tool === "meet"
      ? "Đã chọn một đường (đang tô cam). Giờ chạm đường thứ hai"
      : tool === "par" || tool === "perp"
        ? waiting === "line"
          ? "Đã chọn đường (đang tô cam). Giờ chạm điểm nó đi qua"
          : `Đã chọn điểm. Giờ chạm đường mà nó ${tool === "par" ? "song song" : "vuông góc"}`
        : "Đã có điểm thứ nhất. Giờ chạm điểm thứ hai";

const POINTS: readonly GeoKind[] = ["pt", "on", "mid", "meet"];
const LINES: readonly GeoKind[] = ["seg", "line", "par", "perp"];
export const isPoint = (s: BoardStroke | undefined) => !!s?.e && POINTS.includes(s.e.k);
/** A straight side of a ready figure or of a solid, a line straightened by holding the pen. */
const isSide = (s: BoardStroke | undefined): s is BoardStroke & { s: 1 } =>
  !!s && !s.e && !!s.s && s.p.length === 4 && s.t === undefined && s.x === undefined;
const isLine = (s: BoardStroke | undefined) => isSide(s) || (!!s?.e && LINES.includes(s.e.k));
const isPath = (s: BoardStroke | undefined) => isLine(s) || s?.e?.k === "circ";

type Get = (id: string) => BoardStroke | undefined;
/** A figure drawn in one go (a triangle) is many sides: "id#0" is the first of them. */
const sidesOf = (s: BoardStroke): BoardStroke[] => {
  if (isSide(s)) return [s];
  if (s.e || !s.s || isWords(s) || s.p.length < 6 || s.p.length > 24) return [];
  return Array.from({ length: s.p.length / 2 - 1 }, (_, i) => ({
    ...s,
    id: `${s.id}#${i}`,
    p: s.p.slice(2 * i, 2 * i + 4),
  }));
};
const withSides =
  (get: Get): Get =>
  (id) => {
    const [own, i] = id.split("#") as [string, string?];
    const s = get(own);
    return i === undefined || !s ? s : sidesOf(s)[Number(i)];
  };
const at = (s: BoardStroke | undefined): P | null => (s ? [s.p[0]!, s.p[1]!] : null);
/** A point and the way a line goes: from end to end for one through two points, else one long. */
function lineOf(s: BoardStroke | undefined, get: Get): { a: P; d: P; two: boolean } | null {
  if (isSide(s)) {
    const [a, b, c, d] = s.p as [number, number, number, number];
    return { a: [a, b], d: [c - a, d - b], two: true };
  }
  if (!s?.e || !isLine(s)) return null;
  const [x, y] = s.e.of;
  if (s.e.k === "seg" || s.e.k === "line") {
    const [a, b] = [at(get(x!)), at(get(y!))];
    if (!a || !b) return null;
    return { a, d: [b[0] - a[0], b[1] - a[1]], two: true };
  }
  const base = lineOf(get(x!), get);
  const a = at(get(y!));
  if (!base || !a) return null;
  const l = Math.hypot(...base.d) || 1;
  const [u, v] = [base.d[0] / l, base.d[1] / l];
  return { a, d: s.e.k === "par" ? [u, v] : [-v, u], two: false };
}
function circleOf(s: BoardStroke | undefined, get: Get): { c: P; r: number } | null {
  if (s?.e?.k !== "circ") return null;
  const [c, p] = [at(get(s.e.of[0]!)), at(get(s.e.of[1]!))];
  return c && p ? { c, r: Math.hypot(p[0] - c[0], p[1] - c[1]) } : null;
}
/** Every place where two of them meet. */
function meets(a: BoardStroke | undefined, b: BoardStroke | undefined, get: Get): P[] {
  const [la, lb] = [lineOf(a, get), lineOf(b, get)];
  if (la && lb) {
    const det = la.d[0] * lb.d[1] - la.d[1] * lb.d[0];
    if (Math.abs(det) < 1e-6 * Math.hypot(...la.d) * Math.hypot(...lb.d)) return [];
    const t = ((lb.a[0] - la.a[0]) * lb.d[1] - (lb.a[1] - la.a[1]) * lb.d[0]) / det;
    return [[la.a[0] + la.d[0] * t, la.a[1] + la.d[1] * t]];
  }
  const [ca, cb] = [circleOf(a, get), circleOf(b, get)];
  const line = la ?? lb;
  const round = ca ?? cb;
  if (line && round) {
    const l = Math.hypot(...line.d) || 1;
    const [u, v] = [line.d[0] / l, line.d[1] / l];
    const t = (round.c[0] - line.a[0]) * u + (round.c[1] - line.a[1]) * v;
    const f: P = [line.a[0] + u * t, line.a[1] + v * t];
    const h2 = round.r ** 2 - (f[0] - round.c[0]) ** 2 - (f[1] - round.c[1]) ** 2;
    if (h2 < -0.5) return [];
    const h = Math.sqrt(Math.max(0, h2));
    return [
      [f[0] - u * h, f[1] - v * h],
      [f[0] + u * h, f[1] + v * h],
    ];
  }
  if (!ca || !cb) return [];
  const [dx, dy] = [cb.c[0] - ca.c[0], cb.c[1] - ca.c[1]];
  const d = Math.hypot(dx, dy);
  if (!d || d > ca.r + cb.r + 0.5 || d < Math.abs(ca.r - cb.r) - 0.5) return [];
  const m = (ca.r ** 2 - cb.r ** 2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, ca.r ** 2 - m * m));
  const f: P = [ca.c[0] + (dx * m) / d, ca.c[1] + (dy * m) / d];
  return [
    [f[0] + (dy * h) / d, f[1] - (dx * h) / d],
    [f[0] - (dy * h) / d, f[1] + (dx * h) / d],
  ];
}
/** The place on a line or circle nearest to (x, y), and the number that finds it again. */
function onto(
  s: BoardStroke | undefined,
  get: Get,
  x: number,
  y: number,
): { p: P; v: number } | null {
  const round = circleOf(s, get);
  if (round) {
    const v = Math.atan2(y - round.c[1], x - round.c[0]);
    return { v, p: [round.c[0] + round.r * Math.cos(v), round.c[1] + round.r * Math.sin(v)] };
  }
  const l = lineOf(s, get);
  if (!l) return null;
  const n = l.d[0] ** 2 + l.d[1] ** 2 || 1;
  let v = ((x - l.a[0]) * l.d[0] + (y - l.a[1]) * l.d[1]) / n;
  if (!s!.e || s!.e.k === "seg") v = Math.min(1, Math.max(0, v));
  return { v, p: [l.a[0] + l.d[0] * v, l.a[1] + l.d[1] * v] };
}

/** The directions of all lines at a point, so its name can stand clear of them. */
function waysFrom(id: string, p: P, get: Get, all: readonly BoardStroke[]): number[] {
  const out: number[] = [];
  const own = get(id)?.e;
  for (const { id: other, e } of all) {
    if (!e) continue;
    if (e.k === "right") {
      // the little square stands at the foot
      const q = get(other)!.p;
      if (Math.hypot(q[0]! - p[0], q[1]! - p[1]) < 20)
        out.push(Math.atan2(q[3]! - p[1], q[2]! - p[0]));
      continue;
    }
    const c = circleOf(get(other), get);
    if (c && (e.of[1] === id || own?.of.includes(other))) {
      // outside the circle, clear of its edge
      const a = Math.atan2(c.c[1] - p[1], c.c[0] - p[0]);
      out.push(a, a + Math.PI / 2, a - Math.PI / 2);
      continue;
    }
    const l = lineOf(get(other), get);
    if (!l || !(e.of.includes(id) || own?.of.includes(other))) continue;
    const a = Math.atan2(l.d[1], l.d[0]);
    if (e.k === "seg" && e.of[0] === id) out.push(a);
    else if (e.k === "seg" && e.of[1] === id) out.push(a + Math.PI);
    else out.push(a, a + Math.PI);
  }
  // on a side of a ready figure: clear of it, and of the letter at its end
  for (const ref of own?.of ?? []) {
    const side = get(ref);
    if (!isSide(side)) continue;
    const a = Math.atan2(side.p[3]! - side.p[1]!, side.p[2]! - side.p[0]!);
    out.push(a, a + Math.PI);
  }
  // the middle of two points: on the line between them
  if (own?.k === "mid") {
    const a = at(get(own.of[0]!));
    if (a) out.push(Math.atan2(a[1] - p[1], a[0] - p[0]), Math.atan2(p[1] - a[1], p[0] - a[0]));
  }
  return out;
}

const half = (v: number) => Math.round(v * 2) / 2;
/** Where a piece is now, from what it hangs on; null when that cannot be said (it stays). */
function place(s: BoardStroke, get: Get, all: readonly BoardStroke[] = []): number[] | null {
  const { k, of, v = [] } = s.e!;
  const one = (p: P | null) => p && p.map(half);
  switch (k) {
    case "pt":
      return null;
    case "on": {
      const path = get(of[0]!);
      const round = circleOf(path, get);
      const t = v[0] ?? 0;
      if (round)
        return one([round.c[0] + round.r * Math.cos(t), round.c[1] + round.r * Math.sin(t)]);
      const l = lineOf(path, get);
      return l && one([l.a[0] + l.d[0] * t, l.a[1] + l.d[1] * t]);
    }
    case "mid": {
      const [a, b] = [at(get(of[0]!)), at(get(of[1]!))];
      return a && b && one([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    }
    case "meet": {
      const l = meets(get(of[0]!), get(of[1]!), get);
      return one(l[v[0] ?? 0] ?? l[0] ?? null);
    }
    case "name": {
      const p = at(get(of[0]!));
      if (!p) return null;
      // put somewhere by hand
      if (v.length > 1) return one([p[0] + v[0]!, p[1] + v[1]!]);
      const w = freeWay(waysFrom(of[0]!, p, get, all));
      return one([
        p[0] + 21 * Math.cos(w) - 7.5 * (s.t?.length ?? 1),
        p[1] + 21 * Math.sin(w) - 17,
      ]);
    }
    case "seg":
    case "line": {
      const l = lineOf(s, get);
      if (!l) return null;
      const long = Math.hypot(...l.d) || 1;
      const m = k === "line" ? 130 / long : 0;
      return [
        l.a[0] - l.d[0] * m,
        l.a[1] - l.d[1] * m,
        l.a[0] + l.d[0] * (1 + m),
        l.a[1] + l.d[1] * (1 + m),
      ].map(half);
    }
    case "par": {
      const l = lineOf(s, get);
      return (
        l &&
        [
          l.a[0] - l.d[0] * 230,
          l.a[1] - l.d[1] * 230,
          l.a[0] + l.d[0] * 230,
          l.a[1] + l.d[1] * 230,
        ].map(half)
      );
    }
    case "perp": {
      const l = lineOf(s, get);
      const foot = l && meets(s, get(of[0]!), get)[0];
      if (!foot) return null;
      const t = (foot[0] - l.a[0]) * l.d[0] + (foot[1] - l.a[1]) * l.d[1];
      const [from, to] =
        Math.abs(t) < 20 ? [-170, 170] : [Math.min(0, t) - 45, Math.max(0, t) + 45];
      return [
        l.a[0] + l.d[0] * from,
        l.a[1] + l.d[1] * from,
        l.a[0] + l.d[0] * to,
        l.a[1] + l.d[1] * to,
      ].map(half);
    }
    case "right": {
      const line = get(of[0]!);
      const l = lineOf(line, get);
      const base = lineOf(get(line?.e?.of[0] ?? ""), get);
      const foot = l && meets(line, get(line!.e!.of[0]!), get)[0];
      if (!foot || !base) return null;
      const n = Math.hypot(...base.d) || 1;
      const [bx, by] = [(base.d[0] / n) * 13, (base.d[1] / n) * 13];
      // on the side of the point the line goes through
      const side = (l.a[0] - foot[0]) * l.d[0] + (l.a[1] - foot[1]) * l.d[1] < 0 ? -13 : 13;
      const [ux, uy] = [l.d[0] * side, l.d[1] * side];
      return [
        foot[0] + bx,
        foot[1] + by,
        foot[0] + bx + ux,
        foot[1] + by + uy,
        foot[0] + ux,
        foot[1] + uy,
      ].map(half);
    }
    case "circ": {
      const c = circleOf(s, get);
      if (!c) return null;
      return Array.from({ length: 65 }, (_, i) => {
        const t = (i * Math.PI) / 32;
        return [c.c[0] + c.r * Math.cos(t), c.c[1] + c.r * Math.sin(t)];
      })
        .flat()
        .map(half);
    }
  }
}

/** Everything that changes when these strokes do: they and what hangs on them. */
export function settle(
  strokes: readonly BoardStroke[],
  changed: readonly BoardStroke[],
): BoardStroke[] {
  if (![...strokes, ...changed].some((s) => s.e)) return [...changed];
  const was = new Map(strokes.map((s) => [s.id, s]));
  const given = new Map(changed.map((s) => [s.id, s]));
  const done = new Map<string, BoardStroke>();
  const busy = new Set<string>();
  const get: Get = withSides((id) => {
    const had = done.get(id);
    if (had) return had;
    let s = given.get(id) ?? was.get(id);
    if (!s) return undefined;
    if (!s.e || busy.has(id)) return s;
    busy.add(id);
    const old = was.get(id);
    const own = given.has(id) && !!old && (old.p[0] !== s.p[0] || old.p[1] !== s.p[1]);
    if (own && s.e.k === "on") {
      const o = onto(get(s.e.of[0]!), get, s.p[0]!, s.p[1]!);
      if (o) s = { ...s, e: { ...s.e, v: [o.v] } };
    } else if (own && s.e.k === "name") {
      const [before, after] = [at(was.get(s.e.of[0]!)), at(get(s.e.of[0]!))];
      // dragged by itself: it keeps its new place beside the point
      if (before && after && before[0] === after[0] && before[1] === after[1])
        s = { ...s, e: { ...s.e, v: [s.p[0]! - after[0], s.p[1]! - after[1]] } };
    }
    const p = place(s, get, strokes);
    if (p && (p.length !== s.p.length || p.some((v, i) => v !== s!.p[i]))) s = { ...s, p };
    done.set(id, s);
    return s;
  });
  return strokes.flatMap((s) => {
    const next = get(s.id)!;
    return given.has(s.id) || next !== s ? [next] : [];
  });
}
/** Names and marks go with what they belong to. */
export function withMarks(strokes: readonly BoardStroke[], ids: Iterable<string>): string[] {
  const gone = new Set(ids);
  for (const s of strokes)
    if (s.e && (s.e.k === "name" || s.e.k === "right") && s.e.of.some((x) => gone.has(x)))
      gone.add(s.id);
  return [...gone];
}

export interface GeoInk {
  c: string;
  w: number;
  names: boolean;
  newId: () => string;
}
export function pointNear(
  strokes: readonly BoardStroke[],
  x: number,
  y: number,
  reach = 17,
): BoardStroke | null {
  let best: BoardStroke | null = null;
  let near = reach;
  for (const s of strokes) {
    if (!isPoint(s)) continue;
    const d = Math.hypot(s.p[0]! - x, s.p[1]! - y);
    if (d <= near) [near, best] = [d, s];
  }
  return best;
}
const finder = (strokes: readonly BoardStroke[]): Get =>
  withSides((id) => strokes.find((s) => s.id === id));
function pathsNear(strokes: readonly BoardStroke[], x: number, y: number, reach = 17) {
  const get = finder(strokes);
  return strokes
    .flatMap((v) => (v.e ? [v] : sidesOf(v)))
    .flatMap((s) => {
      if (!isPath(s)) return [];
      const o = onto(s, get, x, y);
      const d = o ? Math.hypot(o.p[0] - x, o.p[1] - y) : Infinity;
      return d <= reach ? [{ s, d }] : [];
    })
    .sort((a, b) => a.d - b.d)
    .map((v) => v.s);
}
const LETTERS: Partial<Record<GeoKind, string>> = { mid: "MNPQ", meet: "IKHO" };
function nextName(strokes: readonly BoardStroke[], k: GeoKind, first = LETTERS[k] ?? ""): string {
  const used = new Set(strokes.map((s) => s.t));
  const all = `${first}ABCDEFGHIKLMNPQRSTUV`;
  for (const l of all) if (!used.has(l)) return l;
  for (let i = 1; ; i++) for (const l of "ABCDEFGH") if (!used.has(`${l}${i}`)) return `${l}${i}`;
}
/** A point with its name. */
function newPoint(
  strokes: readonly BoardStroke[],
  k: GeoKind,
  of: string[],
  v: number[] | undefined,
  x: number,
  y: number,
  ink: GeoInk,
  /** at a corner that has its letter: only what other lines hang on */
  plain = false,
  letters?: string,
): BoardStroke[] {
  const id = ink.newId();
  const out: BoardStroke[] = [
    {
      id,
      p: [half(x), half(y)],
      c: ink.c,
      w: plain ? ink.w : Math.max(10, ink.w * 2.4),
      e: { k, of, ...(v ? { v } : {}) },
    },
  ];
  if (ink.names && !plain)
    out.push({
      id: ink.newId(),
      p: [half(x + 7.5), half(y - 32)],
      c: ink.c,
      w: 26,
      t: nextName(strokes, k, letters),
      e: { k: "name", of: [id] },
    });
  return out;
}
/** The point meant by a tap: one that is there, where lines meet, on a line, or a new free one. */
function pointAt(strokes: readonly BoardStroke[], x: number, y: number, ink: GeoInk) {
  const had = pointNear(strokes, x, y);
  if (had) return { id: had.id, add: [] as BoardStroke[] };
  const get = finder(strokes);
  // a corner of a ready figure, a solid
  const near = pathsNear(strokes, x, y);
  for (const s of near) {
    if (!isSide(s)) continue;
    for (const end of [0, 1]) {
      const [u, v] = [s.p[2 * end]!, s.p[2 * end + 1]!];
      if (Math.hypot(u - x, v - y) > 17) continue;
      const lettered = strokes.some(
        (t) =>
          t.t !== undefined && t.t.length < 4 && Math.hypot(t.p[0]! + 8 - u, t.p[1]! + 17 - v) < 34,
      );
      const add = newPoint(strokes, "on", [s.id], [end], u, v, ink, lettered);
      return { id: add[0]!.id, add };
    }
  }
  const [a, b] = near;
  if (a && b) {
    const all = meets(a, b, get);
    const d = all.map((p) => Math.hypot(p[0] - x, p[1] - y));
    const i = d.indexOf(Math.min(...d));
    if (i >= 0 && d[i]! < 24) {
      const add = newPoint(strokes, "meet", [a.id, b.id], [i], ...all[i]!, ink);
      return { id: add[0]!.id, add };
    }
  }
  let o = a ? onto(a, get, x, y) : null;
  // near the middle of a side: exactly there
  if (o && a && isSide(a)) {
    const long = Math.hypot(a.p[2]! - a.p[0]!, a.p[3]! - a.p[1]!);
    if (Math.abs(o.v - 0.5) * long < 9)
      o = { v: 0.5, p: [(a.p[0]! + a.p[2]!) / 2, (a.p[1]! + a.p[3]!) / 2] };
  }
  const add = o
    ? newPoint(strokes, "on", [a!.id], [o.v], ...o.p, ink)
    : newPoint(strokes, "pt", [], undefined, ...snapPoint(strokes, x, y), ink);
  return { id: add[0]!.id, add };
}

/**
 * One tap with a tool. `pending`: what was tapped before for the same figure. Gives the strokes
 * to add and what now waits for the next tap.
 */
export function geoTap(
  strokes: readonly BoardStroke[],
  tool: Exclude<GeoTool, "move">,
  pending: readonly string[],
  x: number,
  y: number,
  ink: GeoInk,
): { add: BoardStroke[]; pending: string[]; drop?: string[] } {
  const r = oneTap(strokes, tool, pending, x, y, ink);
  if (!r.add.length) return r;
  // names step aside for the new line: taken off and put down again beside their points
  const all = [...strokes, ...r.add];
  const names = settle(all, r.add).filter((s) => s.e?.k === "name");
  const moved = new Map(names.map((s) => [s.id, s]));
  const old = strokes.filter((s) => moved.has(s.id) && moved.get(s.id) !== s);
  return {
    pending: r.pending,
    add: [...r.add.map((s) => moved.get(s.id) ?? s), ...old.map((s) => moved.get(s.id)!)],
    ...(old.length ? { drop: old.map((s) => s.id) } : {}),
  };
}
function oneTap(
  strokes: readonly BoardStroke[],
  tool: Exclude<GeoTool, "move">,
  pending: readonly string[],
  x: number,
  y: number,
  ink: GeoInk,
): { add: BoardStroke[]; pending: string[] } {
  const get = finder(strokes);
  const wait = pending.filter((id) => get(id));
  /** a line or circle, drawn where it belongs */
  const path = (k: GeoKind, of: string[], before: BoardStroke[]): BoardStroke[] => {
    const s: BoardStroke = {
      id: ink.newId(),
      p: [0, 0],
      c: ink.c,
      w: ink.w,
      ...(k === "circ" ? {} : { s: 1 as const }),
      e: { k, of },
    };
    const all = [...strokes, ...before, s];
    const p = place(s, finder(all));
    return p ? [{ ...s, p }] : [];
  };
  if (tool === "pt") return { add: pointAt(strokes, x, y, ink).add, pending: [] };
  if (tool === "seg" || tool === "line" || tool === "circ") {
    const now = pointAt(strokes, x, y, ink);
    const first = wait[0];
    if (!first) return { add: now.add, pending: [now.id] };
    if (first === now.id) return { add: [], pending: [first] };
    return { add: [...now.add, ...path(tool, [first, now.id], now.add)], pending: [] };
  }
  if (tool === "mid") {
    const middle = (a: string, b: string, more: BoardStroke[]) => {
      const all = [...strokes, ...more];
      const [p, q] = [a, b].map((id) => at(all.find((s) => s.id === id))!) as [P, P];
      return newPoint(all, "mid", [a, b], undefined, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, ink);
    };
    const near = pointNear(strokes, x, y);
    const seg = pathsNear(strokes, x, y).find((s) => !s.e || s.e.k === "seg");
    // tapped at its end: a point is meant, not the side
    const end =
      isSide(seg) && [0, 2].some((i) => Math.hypot(seg.p[i]! - x, seg.p[i + 1]! - y) < 17);
    if (!wait.length && !near && isSide(seg) && !end) {
      const [u, v] = [(seg.p[0]! + seg.p[2]!) / 2, (seg.p[1]! + seg.p[3]!) / 2];
      return {
        add: newPoint(strokes, "on", [seg.id], [0.5], u, v, ink, false, "MNPQ"),
        pending: [],
      };
    }
    if (!wait.length && !near && seg?.e)
      return { add: middle(seg.e!.of[0]!, seg.e!.of[1]!, []), pending: [] };
    const now = pointAt(strokes, x, y, ink);
    const first = wait[0];
    if (!first) return { add: now.add, pending: [now.id] };
    if (first === now.id) return { add: [], pending: [first] };
    return { add: [...now.add, ...middle(first, now.id, now.add)], pending: [] };
  }
  if (tool === "meet") {
    const near = pathsNear(strokes, x, y);
    const first = get(wait[0] ?? "");
    const pair = first ? [first, near.find((s) => s.id !== first.id)] : [near[0], near[1]];
    if (!pair[0]) return { add: [], pending: [] };
    if (!pair[1]) return { add: [], pending: [pair[0].id] };
    const [a, b] = pair as [BoardStroke, BoardStroke];
    const all = meets(a, b, get);
    // both places of a circle, unless one was pointed at
    const close = all.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < 24);
    let add: BoardStroke[] = [];
    all.forEach((p, i) => {
      if (close >= 0 && i !== close) return;
      if (pointNear(strokes, ...p, 1)) return;
      add = [...add, ...newPoint([...strokes, ...add], "meet", [a.id, b.id], [i], ...p, ink)];
    });
    return { add, pending: [] };
  }
  // par, perp: a line and a point, in any order
  const had = get(wait[0] ?? "");
  const line = isLine(had) ? had : pathsNear(strokes, x, y).find(isLine);
  const near = pointNear(strokes, x, y);
  if (!had) {
    if (near) return { add: [], pending: [near.id] };
    return { add: [], pending: line ? [line.id] : [] };
  }
  if (isPoint(had)) {
    const to = pathsNear(strokes, x, y).find(isLine);
    return to
      ? { add: withRight(path(tool, [to.id, had.id], [])), pending: [] }
      : { add: [], pending: [had.id] };
  }
  const now = pointAt(strokes, x, y, ink);
  return {
    add: [...now.add, ...withRight(path(tool, [had.id, now.id], now.add), now.add)],
    pending: [],
  };

  function withRight(made: BoardStroke[], before: BoardStroke[] = []): BoardStroke[] {
    const s = made[0];
    if (tool !== "perp" || !s) return made;
    const mark: BoardStroke = {
      id: ink.newId(),
      p: [0, 0],
      c: ink.c,
      w: 2,
      s: 1,
      e: { k: "right", of: [s.id] },
    };
    const all = [...strokes, ...before, s, mark];
    const p = place(mark, finder(all));
    return p ? [s, { ...mark, p }] : made;
  }
}
