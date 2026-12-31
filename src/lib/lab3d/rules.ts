// The commands of "Dựng hình 3D" (pure). A line is brought to one plain spelling (words.ts), the
// first rule that fits makes the next scene, the answer to a question, or an effect on the view.
import {
  add,
  along,
  cross,
  div,
  dot,
  equals,
  int,
  isNull,
  isZero,
  LabError,
  middle,
  minus,
  mul,
  nameTex,
  neg,
  norm,
  norm2,
  ONE,
  p3,
  parallel,
  plus,
  readLength,
  readNumber,
  readPoly,
  samePoint,
  sqrt,
  sub,
  tex,
  times,
  tuple,
  ZERO,
  neat,
  type P3,
  type Poly,
  type Val,
} from "./num";
import {
  angle,
  angleAt,
  area,
  dihedral,
  distance,
  linear,
  planeEquation,
  relation,
  volume,
  type Answer,
  type Asked,
} from "./measure";
import {
  basePlane,
  between,
  EMPTY,
  footLine,
  footPlane,
  freeName,
  has,
  linesOnly,
  lineRef,
  lineTex,
  meetLines,
  meetPlane,
  meetPlanes,
  nameAt,
  NO_EXTRA,
  objTex,
  onPlane,
  ORIGIN,
  planeOf,
  planeRef,
  planesOnly,
  point,
  ref,
  section,
  type LineRef,
  type PlaneRef,
  type Scene,
  type Tone,
  type Ref,
} from "./scene";
import { namesIn, readSolid } from "./solids";
import { canon } from "./words";

export type Effect =
  | { k: "turn"; yaw: number; pitch: number }
  | { k: "look"; at: "top" | "front" | "side" | "back" | "home" }
  | { k: "face"; n: P3 }
  | { k: "zoom"; by: number }
  | { k: "spin"; on: boolean }
  | { k: "fold"; open: boolean }
  | { k: "dark"; on: boolean }
  | { k: "undo" }
  | { k: "redo" }
  | { k: "clear" }
  | { k: "camera"; on: boolean }
  | { k: "save" }
  | { k: "names"; on: boolean };
export interface Result {
  say: string;
  scene?: Scene;
  /** the figure starts again: earlier lines no longer count */
  fresh?: boolean;
  answer?: Answer;
  effect?: Effect;
}
type Rule = [RegExp, (s: Scene, m: RegExpMatchArray, t: string) => Result | null];

const N = nameTex;
const TONES: Exclude<Tone, "edge">[] = ["accent", "second", "third"];
const P = "([A-Z]\\d?'*)";
const PAIR = "((?:[A-Z]\\d?'*){2})";
const NUM = "(-?[\\d√][\\d√./()]*)";

// ── small helpers ──

const clean = (s: Scene): Scene => ({ ...s, extra: NO_EXTRA });
function addPoint(s: Scene, name: string, p: P3): Scene {
  if (s.points[name])
    throw new LabError(
      `Trong hình đã có điểm ${name}, hãy đặt tên khác hoặc nói “xóa điểm ${name}”`,
    );
  return { ...s, points: { ...s.points, [name]: { p, dot: true } } };
}
const sameSeg = (a: { a: P3; b: P3 }, b: { a: P3; b: P3 }) =>
  (samePoint(a.a, b.a) && samePoint(a.b, b.b)) || (samePoint(a.a, b.b) && samePoint(a.b, b.a));
/** Whether the segment is an edge or drawn already. */
function drawn(s: Scene, a: P3, b: P3): boolean {
  if (s.segs.some((x) => !x.thin && sameSeg(x, { a, b }))) return true;
  if (s.body?.kind !== "poly") return false;
  return s.body.faces.some((f) =>
    f.some((n, i) => sameSeg({ a: point(s, n), b: point(s, f[(i + 1) % f.length]!) }, { a, b })),
  );
}
function join(s: Scene, a: P3, b: P3, tone: Tone = "accent", more: object = {}): Scene {
  if (samePoint(a, b) || drawn(s, a, b)) return s;
  // on an edge that is there already: nothing to add
  return { ...s, segs: [...s.segs, { a, b, tone, ...more }] };
}
/** Draws what is missing of a line up to a point beyond its ends. */
function reach(s: Scene, l: LineRef, p: P3, t: Val): Scene {
  const end = plus(l.a, l.u);
  let out = join(s, l.a, end);
  if (!between(t)) out = join(out, t.n < 0 ? l.a : end, p, "second", { thin: true });
  return out;
}
function mark(s: Scene, at: P3, a: P3, b: P3): Scene {
  if (samePoint(at, a) || samePoint(at, b)) return s;
  if (s.marks.some((m) => samePoint(m.at, at))) return s;
  return { ...s, marks: [...s.marks, { at, a, b, right: true }] };
}
const nextTone = (s: Scene) => TONES[s.planes.length % TONES.length]!;
/** The answer, and in the figure what it speaks of: lines asked about are drawn when they are not. */
const asked = (s: Scene, a: Asked, about: readonly Ref[] = []): Result => {
  const extra = { ...a.extra, segs: [...a.extra.segs] };
  for (const r of about) {
    if (r.k !== "line" || !r.ends) continue;
    const seg = { a: r.a, b: plus(r.a, r.u) };
    if (!drawn(s, seg.a, seg.b) && !extra.segs.some((x) => sameSeg(x, seg)))
      extra.segs.push({ ...seg, tone: "accent" });
  }
  return { say: a.answer.title, answer: a.answer, scene: { ...s, extra } };
};
const list = (t: string) =>
  t
    .split(/\s*,\s*|\s+va\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
const triple = (a: string, b: string, c: string): P3 => {
  const v = [a, b, c].map((x) => readNumber(x.replace(/\s/g, "")));
  if (v.some((x) => !x)) throw new LabError("Tôi chưa hiểu tọa độ này");
  return v as unknown as P3;
};
/** "(1; 2; -3)", "1 2 -3", "1, 2, -3" */
const COORDS =
  "\\(?\\s*(-? ?[\\d√][\\d√./]*)\\s*[;, ]\\s*(-? ?[\\d√][\\d√./]*)\\s*[;, ]\\s*(-? ?[\\d√][\\d√./]*)\\s*\\)?";
const needAxes = (s: Scene) => (s.oxyz ? s : { ...EMPTY, oxyz: true, title: "Hệ trục $Oxyz$" });
/** the plane through these words' two objects, e.g. a point and a line */

// ── points ──

function centreOf(s: Scene, what: string): P3 | null {
  const t = what.trim();
  if (/^(?:mat )?day$/.test(t) || /^(?:hinh|da giac) day$/.test(t)) {
    const b = s.body;
    if (!b) throw new LabError("Chưa có hình nào");
    if (b.kind !== "poly") return b.o;
    return middle(...b.base.map((n) => point(s, n)));
  }
  const l = namesIn(t.replace(/^[a-z ]+/, ""));
  if (l.length >= 4) {
    planeRef(s, l.join(""));
    return middle(...l.map((n) => point(s, n)));
  }
  return null;
}
const RATIO = `(-?[\\d./√]+)`;
/** where a sentence puts one point */
function place(s: Scene, name: string, how: string): { p: P3; say: string; scene?: Scene } | null {
  let m: RegExpMatchArray | null;
  const t = how.trim();
  if ((m = new RegExp(`^trung diem (?:cua )?(?:canh |doan thang |doan )?${PAIR}$`).exec(t))) {
    const [a, b] = namesIn(m[1]!) as [string, string];
    return {
      p: middle(point(s, a), point(s, b)),
      say: `$${N(name)}$ là trung điểm của $${N(a)}${N(b)}$`,
    };
  }
  if ((m = /^trong tam (?:cua )?(?:tam giac |tu dien )?([A-Z][A-Z0-9']*)$/.exec(t))) {
    const l = namesIn(m[1]!);
    if (l.length !== 3 && l.length !== 4) throw new LabError("Trọng tâm cần ba hoặc bốn điểm");
    return {
      p: middle(...l.map((n) => point(s, n))),
      say: `$${N(name)}$ là trọng tâm của $${l.map(N).join("")}$`,
    };
  }
  if (
    (m =
      /^tam (?:cua |hinh vuong |hinh chu nhat |hinh binh hanh |hinh thoi |mat |tu giac )*(.+)$/.exec(
        t,
      ))
  ) {
    const c = centreOf(s, m[1]!);
    if (c)
      return {
        p: c,
        say: `$${N(name)}$ là tâm của ${/day/.test(m[1]!) ? "đáy" : `$${namesIn(m[1]!).map(N).join("")}$`}`,
      };
  }
  if ((m = /^(?:giao diem |giao )(?:cua |giua )?(.+?) (?:va|voi|cat) (.+)$/.exec(t))) {
    const r = meeting(s, m[1]!, m[2]!, name);
    return { p: r.p, say: r.say, scene: r.scene };
  }
  if (
    (m =
      /^(?:hinh chieu(?: vuong goc)?|chan duong (?:vuong goc|cao)(?: ke| ha)?) (?:cua |tu )?(?:diem )?([A-Z]\d?'*) (?:len|tren|xuong|den) (.+)$/.exec(
        t,
      ))
  ) {
    return drop(s, name, m[1]!, m[2]!);
  }
  if ((m = new RegExp(`^(?:diem )?doi xung (?:cua |voi )?(?:diem )?${P} qua (.+)$`).exec(t))) {
    const p = point(s, m[1]!);
    const r = ref(s, m[2]!);
    const c =
      r.k === "pt"
        ? r.p
        : r.k === "line"
          ? footLine(p, r)
          : r.k === "plane"
            ? footPlane(p, r)
            : null;
    if (!c) return null;
    return {
      p: minus(times(c, int(2)), p),
      say: `$${N(name)}$ đối xứng với $${N(m[1]!)}$ qua $${"tex" in r ? r.tex : N((r as { name: string }).name)}$`,
    };
  }
  // on a segment, by a ratio
  if (
    (m = new RegExp(
      `^(?:diem )?(?:thuoc |nam |o )*(?:tren |thuoc )?(?:canh |doan thang |doan |tia |duong thang )?${PAIR}(?: ?,| sao cho| thoa man| voi| co| ma| de)* ?(.*)$`,
    ).exec(t))
  ) {
    const [a, b] = namesIn(m[1]!) as [string, string];
    const [A, B] = [point(s, a), point(s, b)];
    const say = (x: string) => `$${N(name)}$ nằm trên $${N(a)}${N(b)}$, ${x}`;
    if (!m[2]) return { p: middle(A, B), say: say("đang đặt ở giữa") };
    const k = byRatio(s, name, a, b, m[2]!);
    if (k) return { p: along(A, B, k.t), say: say(k.say) };
    throw new LabError(
      `Tôi chưa hiểu vị trí của ${name} trên ${a}${b}. Ví dụ: “${name} trên ${a}${b} sao cho ${a}${name} = 1/3 ${a}${b}”`,
    );
  }
  if ((m = new RegExp(`^${COORDS}$`).exec(t))) {
    const p = triple(m[1]!, m[2]!, m[3]!);
    return { p, say: `$${N(name)}${tuple(p)}$` };
  }
  return null;
}
/** SP = 3/4 SD, SP/SD = 3/4, SM = 2 MA, SM = 2 (a length): t along ab */
function byRatio(
  s: Scene,
  m: string,
  a: string,
  b: string,
  text: string,
): { t: Val; say: string } | null {
  const other = (x: string[]) => x.find((n) => n !== m)!;
  const good = (x: string[]) => x.length === 2 && x.includes(m) && [a, b].includes(other(x));
  const whole = (x: string[]) => x.length === 2 && x.includes(a) && x.includes(b);
  const say = (l: string[], k: Val, r: string[]) => {
    const v = tex(k);
    return `$${l.map(N).join("")}=${v === "1" ? "" : v}${r.map(N).join("")}$`;
  };
  let q =
    new RegExp(`^(?:ti so )?${PAIR} ?/ ?${PAIR} ?=? ?${RATIO}$`).exec(text) ??
    new RegExp(`^${PAIR} ?= ?${RATIO}(?: lan)? ?${PAIR}$`).exec(text) ??
    new RegExp(`^${RATIO} ?${PAIR} ?= ?${PAIR}$`).exec(text) ??
    new RegExp(`^${PAIR} ?= ?()${PAIR}$`).exec(text);
  if (q) {
    let l: string[], r: string[], k: Val | null;
    if (/^(?:ti so )?(?:[A-Z]\d?'*){2} ?\//.test(text)) {
      [l, r, k] = [namesIn(q[1]!), namesIn(q[2]!), readNumber(q[3]!)];
    } else if (/^-?[\d.]/.test(text)) {
      // 3 SM = SA
      const n = readNumber(q[1]!);
      [l, r, k] = [namesIn(q[2]!), namesIn(q[3]!), n && div(ONE, n)];
    } else [l, r, k] = [namesIn(q[1]!), namesIn(q[3]!), q[2] ? readNumber(q[2]) : ONE];
    if (!k || k.n <= 0) return null;
    if (whole(l) && good(r)) [l, r, k] = [r, l, div(ONE, k)];
    if (good(l) && whole(r)) {
      const from = other(l) === a ? k : sub(ONE, k);
      return { t: from, say: say(l, k, r) };
    }
    if (good(l) && good(r) && other(l) !== other(r)) {
      const share = div(k, add(ONE, k));
      return { t: other(l) === a ? share : sub(ONE, share), say: say(l, k, r) };
    }
    return null;
  }
  q = new RegExp(`^${PAIR} ?= ?([\\da√][\\da√./()]*)$`).exec(text);
  if (q && good(namesIn(q[1]!))) {
    const v = readLength(q[2]!);
    if (!v || v.unit !== s.unit) return null;
    const share = div(v.v, norm(minus(point(s, b), point(s, a))));
    return {
      t: other(namesIn(q[1]!)) === a ? share : sub(ONE, share),
      say: `$${namesIn(q[1]!).map(N).join("")}${equals(v.v, v.unit, 1)}$`,
    };
  }
  return null;
}
/** The foot of a perpendicular, with the segment and the right angle. */
function drop(s: Scene, name: string | null, from: string, onto: string) {
  const p = point(s, from);
  const r = ref(s, onto);
  if (r.k !== "line" && r.k !== "plane")
    throw new LabError("Hãy hạ vuông góc xuống đường thẳng hoặc mặt phẳng");
  const h = r.k === "line" ? footLine(p, r) : footPlane(p, r);
  if (samePoint(h, p))
    throw new LabError(`${from} đã nằm trên ${onto.toUpperCase() === onto ? onto : "đó"}`);
  const had = nameAt(s, h);
  const n = had ?? name ?? freeName(s, "H", "K", "E", "F");
  let next = had ? s : addPoint(s, n, h);
  next = join(next, p, h, "second");
  let side: P3;
  if (r.k === "line") {
    side = samePoint(h, r.a) ? plus(r.a, r.u) : r.a;
    const end = plus(r.a, r.u);
    const t = div(dot(minus(h, r.a), r.u), norm2(r.u));
    if (r.ends) next = join(next, r.a, end);
    if (r.ends && !between(t)) next = join(next, t.n < 0 ? r.a : end, h, "second", { thin: true });
  } else
    side =
      (r.names ?? []).map((x) => point(s, x)).find((x) => !samePoint(x, h)) ??
      plus(h, sideways(r.n));
  next = mark(next, h, p, side);
  return {
    p: h,
    name: n,
    scene: next,
    say: `$${N(from)}${N(n)}\\perp ${r.tex}$ tại $${N(n)}$${had && name && had !== name ? ` (trùng với điểm đã có)` : ""}${s.oxyz ? `, $${N(n)}${tuple(h)}$` : ""}`,
  };
}
const sideways = (n: P3): P3 => {
  const u = cross(n, isZero(n[0]) && isZero(n[1]) ? p3(ONE, ZERO, ZERO) : p3(ZERO, ZERO, ONE));
  return times(u, div(ONE, { n: norm(u).n, x: null }));
};

function meeting(s: Scene, one: string, two: string, name: string | null) {
  const [x, y] = [ref(s, one), ref(s, two)];
  const label = (p: P3) => nameAt(s, p) ?? name ?? freeName(s, "I", "J", "K", "E", "F");
  const at = (n: string, p: P3) => (s.oxyz ? `$${N(n)}${tuple(p)}$` : `$${N(n)}$`);
  if (x.k === "line" && y.k === "line") {
    const m = meetLines(x, y);
    if (m.k === "skew")
      throw new LabError(`$${x.tex}$ và $${y.tex}$ chéo nhau nên không có giao điểm`);
    if (m.k === "parallel")
      throw new LabError(`$${x.tex}$ song song với $${y.tex}$ nên không có giao điểm`);
    if (m.k === "in") throw new LabError("Hai đường thẳng này trùng nhau");
    const had = nameAt(s, m.p);
    const n = label(m.p);
    let next = had ? s : addPoint(s, n, m.p);
    if (x.ends) next = reach(next, x, m.p, m.t[0]);
    if (y.ends) next = reach(next, y, m.p, m.t[1]);
    const out = [
      [x, m.t[0]],
      [y, m.t[1]],
    ]
      .filter(([l, t]) => (l as LineRef).ends && !between(t as Val))
      .map(([l]) => `đoạn $${(l as LineRef).tex}$`);
    return {
      p: m.p,
      name: n,
      scene: next,
      say: `$${x.tex}$ cắt $${y.tex}$ tại ${at(n, m.p)}${out.length ? ` ($${N(n)}$ nằm ngoài ${out.join(" và ")})` : ""}`,
    };
  }
  if ((x.k === "line" && y.k === "plane") || (x.k === "plane" && y.k === "line")) {
    const [l, p] = (x.k === "line" ? [x, y] : [y, x]) as [LineRef, PlaneRef];
    const m = meetPlane(l, p);
    if (m.k === "parallel")
      throw new LabError(`$${l.tex}$ song song với $${p.tex}$ nên không có giao điểm`);
    if (m.k !== "at") throw new LabError(`$${l.tex}$ nằm trong $${p.tex}$`);
    const had = nameAt(s, m.p);
    const n = label(m.p);
    let next = had ? s : addPoint(s, n, m.p);
    if (l.ends) next = reach(next, l, m.p, m.t);
    return {
      p: m.p,
      name: n,
      scene: next,
      say: `$${l.tex}$ cắt $${p.tex}$ tại ${at(n, m.p)}${l.ends && !between(m.t) ? ` ($${N(n)}$ nằm ngoài đoạn $${l.tex}$)` : ""}`,
    };
  }
  if (x.k === "plane" && y.k === "plane")
    throw new LabError("Hai mặt phẳng có giao tuyến, hãy nói “giao tuyến của … và …”");
  throw new LabError("Hãy nói giao điểm của hai đường thẳng, hoặc của đường thẳng và mặt phẳng");
}

/** The line two planes share, found the textbook way: common points, or a parallel. */
function shared(s: Scene, one: string, two: string, name: string | null): Result {
  const x = planesOnly(ref(s, one), one),
    y = planesOnly(ref(s, two), two);
  const m = meetPlanes(x, y);
  if (m.k === "in") throw new LabError("Hai mặt phẳng này trùng nhau");
  if (m.k === "parallel")
    throw new LabError(`$${x.tex}$ song song với $${y.tex}$ nên không có giao tuyến`);
  const head = `$${x.tex}\\cap ${y.tex}=`;
  let next = s;
  for (const p of [x, y])
    if (p.names && !next.planes.some((q) => q.name === p.names!.join("")) && !isFace(s, p.names))
      next = {
        ...next,
        planes: [
          ...next.planes,
          {
            name: p.names.join(""),
            p: p.p,
            n: p.n,
            tone: nextTone(next),
            pts: p.names.map((n) => point(s, n)),
          },
        ],
      };
  if (s.oxyz || !x.names || !y.names) {
    const d = name ?? "D";
    const label = next.lines.some((l) => l.name === d) ? freeLine(next) : d;
    next = {
      ...next,
      lines: [...next.lines, { name: label, a: m.a, u: neat(m.u), tone: "second" }],
    };
    return {
      scene: next,
      say: `${head}${lineTex(label)}$${s.oxyz ? `, đi qua $${tuple(m.a)}$, $\\vec u=${tuple(neat(m.u))}$` : ""}`,
    };
  }
  // named points that lie on both
  const common = Object.entries(s.points)
    .filter(([, q]) => onPlane(q.p, x) && onPlane(q.p, y))
    .map(([n]) => n)
    .filter((n, i, l) => l.findIndex((o) => samePoint(point(s, o), point(s, n))) === i);
  const draw = (a: string, b: string, how: string): Result => {
    const [p, q] = [point(next, a), point(next, b)];
    next = drawn(next, p, q)
      ? { ...next, segs: [...next.segs, { a: p, b: q, tone: "second" }] }
      : join(next, p, q, "second");
    return { scene: next, say: `${head}${N(a)}${N(b)}$${how}` };
  };
  if (common.length >= 2)
    return draw(
      common[0]!,
      common[1]!,
      ` (hai điểm chung $${N(common[0]!)}$ và $${N(common[1]!)}$)`,
    );
  const pairs = (l: string[]) => l.flatMap((a, i) => l.slice(i + 1).map((b) => [a, b] as const));
  const lines = (names: string[]) =>
    pairs(names).filter((p) => !p.includes(common[0]!) || !common.length);
  // a side of one parallel to a side of the other
  for (const [a, b] of lines(x.names))
    for (const [c, d] of lines(y.names)) {
      const [u, v] = [minus(point(s, b), point(s, a)), minus(point(s, d), point(s, c))];
      if (common.length && parallel(u, v)) {
        const at = point(s, common[0]!);
        next = {
          ...next,
          segs: [...next.segs, { a: at, b: plus(at, u), tone: "second", long: true }],
        };
        return {
          scene: next,
          say: `Giao tuyến của $${x.tex}$ và $${y.tex}$ là đường thẳng qua $${N(common[0]!)}$ và song song với $${N(a)}${N(b)}$, $${N(c)}${N(d)}$`,
        };
      }
    }
  const found: { p: P3; how: string; scene: Scene; name: string }[] = [];
  for (const [a, b] of lines(x.names))
    for (const [c, d] of lines(y.names)) {
      if (found.length + common.length >= 2) break;
      const l = { a: point(s, a), u: minus(point(s, b), point(s, a)) };
      const k = { a: point(s, c), u: minus(point(s, d), point(s, c)) };
      const q = meetLines(l, k);
      if (
        q.k !== "at" ||
        found.some((f) => samePoint(f.p, q.p)) ||
        common.some((n) => samePoint(point(s, n), q.p))
      )
        continue;
      const r = meeting(
        next,
        `${a}${b}`,
        `${c}${d}`,
        name ??
          freeName(next, ...(between(q.t[0]) && between(q.t[1]) ? ["O", "I"] : ["I", "E", "K"])),
      );
      next = r.scene;
      found.push({
        p: q.p,
        how: `$${N(r.name)}=${N(a)}${N(b)}\\cap ${N(c)}${N(d)}$`,
        scene: r.scene,
        name: r.name,
      });
    }
  const ends = [...common, ...found.map((f) => f.name)];
  if (ends.length >= 2) {
    const how = [
      common.length ? `$${N(common[0]!)}$ là điểm chung` : "",
      ...found.map((f) => f.how),
    ].filter(Boolean);
    return draw(ends[0]!, ends[1]!, `, với ${how.join(", ")}`);
  }
  const at = common[0] ? point(s, common[0]) : m.a;
  next = { ...next, segs: [...next.segs, { a: at, b: plus(at, m.u), tone: "second", long: true }] };
  return {
    scene: next,
    say: `Đã vẽ giao tuyến của $${x.tex}$ và $${y.tex}$${common[0] ? `, đi qua $${N(common[0])}$` : ""}`,
  };
}
const isFace = (s: Scene, names: string[]) =>
  s.body?.kind === "poly" && s.body.faces.some((f) => names.every((n) => f.includes(n)));
const freeLine = (s: Scene) => {
  for (const n of ["D", "DENTA", "D1", "D2", "D3", "D4", "D5"])
    if (!s.lines.some((l) => l.name === n)) return n;
  return `D${s.lines.length + 1}`;
};
const freePlane = (s: Scene) => {
  for (const n of ["ANPHA", "BETA", "P", "Q", "R"])
    if (!s.planes.some((p) => p.name === n) && !s.points[n]) return n;
  return `P${s.planes.length + 1}`;
};
function putPlane(s: Scene, name: string, p: P3, n: P3, pts?: P3[]): Scene {
  if (isNull(n)) throw new LabError("Dữ kiện này chưa xác định một mặt phẳng");
  if (s.planes.some((x) => x.name === name && !x.pts))
    throw new LabError(`Đã có mặt phẳng ${name}`);
  return {
    ...s,
    planes: [
      ...s.planes.filter((x) => x.name !== name),
      { name, p, n, tone: nextTone(s), ...(pts ? { pts } : {}) },
    ],
  };
}
function putLine(s: Scene, name: string, a: P3, u: P3): Scene {
  if (isNull(u)) throw new LabError("Vectơ chỉ phương phải khác vectơ không");
  if (s.lines.some((x) => x.name === name))
    throw new LabError(`Đã có đường thẳng ${name.toLowerCase()}`);
  const tone = (["second", "third", "accent"] as const)[s.lines.length % 3]!;
  return { ...s, lines: [...s.lines, { name, a, u, tone }] };
}

/** ax + by + cz + d = 0 */
function readPlane(text: string): { p: P3; n: P3 } | null {
  const [l, r] = text.split("=");
  if (r === undefined) return null;
  const [a, b] = [readPoly(l!), readPoly(r)];
  if (!a || !b) return null;
  const k = (p: Poly, m: string) => p.get(m) ?? ZERO;
  for (const p of [a, b])
    if ([...p.keys()].some((m) => !["", "x", "y", "z"].includes(m))) return null;
  const n = ["x", "y", "z"].map((m) => sub(k(a, m), k(b, m))) as unknown as P3;
  if (isNull(n)) return null;
  const d = sub(k(a, ""), k(b, ""));
  return { n, p: times(n, neg(div(d, norm2(n)))) };
}
/** (x−1)² + y² + (z+2)² = 9, x² + y² + z² − 2x + 4z − 4 = 0 */
function readBall(text: string): { o: P3; r: Val } | null {
  const [l, r] = text.split("=");
  if (r === undefined) return null;
  const [a, b] = [readPoly(l!), readPoly(r)];
  if (!a || !b) return null;
  const k = (m: string) => sub(a.get(m) ?? ZERO, b.get(m) ?? ZERO);
  const sq = [k("xx"), k("yy"), k("zz")] as const;
  if (isZero(sq[0]) || !isZero(sub(sq[0], sq[1])) || !isZero(sub(sq[0], sq[2]))) return null;
  if (["xy", "xz", "yz"].some((m) => !isZero(k(m)))) return null;
  const o = ["x", "y", "z"].map((m) => div(k(m), mul(sq[0], int(-2)))) as unknown as P3;
  const r2 = sub(norm2(o), div(k(""), sq[0]));
  if (r2.n <= 0) throw new LabError("Phương trình này không phải của một mặt cầu");
  return { o, r: sqrt(r2) };
}
/** x = 1 + 2t, y = −1 − t, z = 2t  ·  (x−1)/2 = (y+1)/−1 = z/2 */
function readLine(text: string): { a: P3; u: P3 } | null {
  const param = text.match(/[xyz]\s*=\s*[^=]+?(?=[,;]?\s*(?:va\s+)?[xyz]\s*=|$)/g);
  if (param && param.length === 3) {
    const a: Val[] = [],
      u: Val[] = [];
    for (const [i, c] of ["x", "y", "z"].entries()) {
      const one = param.find((x) => x.trim().startsWith(c));
      const p =
        one &&
        readPoly(
          one
            .replace(/^[^=]*=/, "")
            .replace(/[,;]\s*$/, "")
            .replace(/\bva\b/g, ""),
        );
      if (!p || [...p.keys()].some((m) => m !== "" && m !== "t")) return null;
      a[i] = p.get("") ?? ZERO;
      u[i] = p.get("t") ?? ZERO;
    }
    return { a: a as unknown as P3, u: u as unknown as P3 };
  }
  const parts = text.split("=");
  if (parts.length !== 3) return null;
  const a: Val[] = [],
    u: Val[] = [];
  for (const [i, c] of ["x", "y", "z"].entries()) {
    const cut = parts[i]!.replace(/\s/g, "");
    const at = cut.lastIndexOf("/");
    const top = readPoly((at > 0 ? cut.slice(0, at) : cut).replace(/^\((.*)\)$/, "$1"));
    const below = at > 0 ? readNumber(cut.slice(at + 1).replace(/^\((.*)\)$/, "$1")) : ONE;
    const k = top?.get(c);
    if (!top || !below || !k || isZero(below) || [...top.keys()].some((m) => m !== "" && m !== c))
      return null;
    a[i] = neg(div(top.get("") ?? ZERO, k));
    u[i] = div(below, k);
  }
  return { a: a as unknown as P3, u: u as unknown as P3 };
}

/** A plane told by what it goes through, is parallel or square to. */
function planeBy(s: Scene, how: string): { p: P3; n: P3; say: string } | null {
  let m: RegExpMatchArray | null;
  const t = how.replace(/^(?:la mat phang )?/, "").trim();
  if (
    (m = new RegExp(
      `^(?:di |chua )?(?:qua |chua )?(?:cac |ba )?(?:diem )?${P}(?: ?,| va) ?(?:diem )?${P}(?: ?,| va) ?(?:diem )?${P}$`,
    ).exec(t))
  ) {
    const l = [m[1]!, m[2]!, m[3]!];
    const pl = planeOf(...(l.map((n) => point(s, n)) as [P3, P3, P3]));
    if (!pl) throw new LabError(`Ba điểm ${l.join(", ")} thẳng hàng`);
    return { ...pl, say: `đi qua $${l.map(N).join(",")}$` };
  }
  if (
    (m = new RegExp(
      `^di qua (?:diem )?${P}(?: ?${COORDS})? ?(?:,|va|co|nhan)* ?(?:co )?(?:mot )?(?:vecto )?(?:phap tuyen|vtpt)(?: la| =)? ?(?:[A-Z]'? ?(?:=)? ?)?${COORDS}(?: lam vecto phap tuyen)?$`,
    ).exec(t))
  ) {
    const p = m[2] ? triple(m[2], m[3]!, m[4]!) : point(s, m[1]!);
    const n = triple(m[5]!, m[6]!, m[7]!);
    return { p, n, say: `đi qua $${N(m[1]!)}$, $\\vec n=${tuple(n)}$` };
  }
  if (
    (m = new RegExp(
      `^di qua (?:diem )?${P}(?: ?,| va)? (?:va )?song song (?:voi |cung )?(.+)$`,
    ).exec(t))
  ) {
    const p = point(s, m[1]!);
    const what = m[2]!;
    const two = /^(?:hai duong thang |ca )?(.+?) va (.+)$/.exec(what);
    if (two && !/^(?:mat|mp|\()/.test(what)) {
      const [a, b] = [linesOnly(ref(s, two[1]!), two[1]!), linesOnly(ref(s, two[2]!), two[2]!)];
      const n = cross(a.u, b.u);
      if (isNull(n))
        throw new LabError("Hai đường thẳng này song song, chưa xác định được mặt phẳng");
      return { p, n, say: `đi qua $${N(m[1]!)}$, song song với $${a.tex}$ và $${b.tex}$` };
    }
    const r = planesOnly(ref(s, what), what);
    return { p, n: r.n, say: `đi qua $${N(m[1]!)}$, song song với $${r.tex}$` };
  }
  if (
    (m = new RegExp(`^di qua (?:diem )?${P}(?: ?,| va)? (?:va )?vuong goc (?:voi )?(.+)$`).exec(t))
  ) {
    const p = point(s, m[1]!);
    const l = linesOnly(ref(s, m[2]!), m[2]!);
    return { p, n: l.u, say: `đi qua $${N(m[1]!)}$, vuông góc với $${l.tex}$` };
  }
  if (
    (m = new RegExp(`^(?:di qua |chua )(.+?)(?: ?,| va)? (?:va )?song song (?:voi )?(.+)$`).exec(t))
  ) {
    const [a, b] = [linesOnly(ref(s, m[1]!), m[1]!), linesOnly(ref(s, m[2]!), m[2]!)];
    return { p: a.a, n: cross(a.u, b.u), say: `chứa $${a.tex}$, song song với $${b.tex}$` };
  }
  if ((m = new RegExp(`^(?:di qua |chua )(?:diem )?(.+?) va (.+)$`).exec(t))) {
    const [x, y] = [ref(s, m[1]!), ref(s, m[2]!)];
    const all = [x, y].flatMap((r) =>
      r.k === "pt" ? [r.p] : r.k === "line" ? [r.a, plus(r.a, r.u)] : [],
    );
    const pl = all.length >= 3 ? planeOf(all[0]!, all[1]!, all[2]!) : null;
    if (pl && all.every((q) => onPlane(q, pl))) return { ...pl, say: "đã dựng" };
    if (all.length === 4)
      throw new LabError("Hai đường thẳng này không cùng nằm trên một mặt phẳng");
  }
  if ((m = new RegExp(`^trung truc (?:cua )?(?:doan (?:thang )?)?${PAIR}$`).exec(t))) {
    const [a, b] = namesIn(m[1]!).map((n) => point(s, n)) as [P3, P3];
    return {
      p: middle(a, b),
      n: minus(b, a),
      say: `trung trực của $${namesIn(m[1]!).map(N).join("")}$`,
    };
  }
  return null;
}
function lineBy(s: Scene, how: string): { a: P3; u: P3; say: string } | null {
  let m: RegExpMatchArray | null;
  const t = how.trim();
  if (
    (m = new RegExp(
      `^di qua (?:diem )?${P}(?: ?${COORDS})? ?(?:,|va|co|nhan)* ?(?:co )?(?:mot )?(?:vecto )?(?:chi phuong|vtcp)(?: la| =)? ?(?:[A-Z]'? ?(?:=)? ?)?${COORDS}(?: lam vecto chi phuong)?$`,
    ).exec(t))
  ) {
    const a = m[2] ? triple(m[2], m[3]!, m[4]!) : point(s, m[1]!);
    const u = triple(m[5]!, m[6]!, m[7]!);
    return { a, u, say: `đi qua $${N(m[1]!)}$, $\\vec u=${tuple(u)}$` };
  }
  if ((m = new RegExp(`^di qua (?:hai )?(?:diem )?${P}(?: ?,| va) ?(?:diem )?${P}$`).exec(t))) {
    const [a, b] = [point(s, m[1]!), point(s, m[2]!)];
    return { a, u: minus(b, a), say: `đi qua $${N(m[1]!)}$ và $${N(m[2]!)}$` };
  }
  if (
    (m = new RegExp(
      `^di qua (?:diem )?${P}(?: ?,| va)? (?:va )?(song song|vuong goc) (?:voi )?(.+)$`,
    ).exec(t))
  ) {
    const a = point(s, m[1]!);
    const r = ref(s, m[3]!);
    if (m[2] === "song song" && r.k === "line")
      return { a, u: r.u, say: `đi qua $${N(m[1]!)}$, song song với $${r.tex}$` };
    if (m[2] === "vuong goc" && r.k === "plane")
      return { a, u: neat(r.n), say: `đi qua $${N(m[1]!)}$, vuông góc với $${r.tex}$` };
    throw new LabError("Hãy nói song song với một đường thẳng, hoặc vuông góc với một mặt phẳng");
  }
  return null;
}

/** Where the object of a question is told: "từ A đến (SBC)", "giữa AB và SC" */
const TWO = /^(?:tu |giua )?(.+?) (?:den|toi|va|voi) (.+)$/;
const two = (s: Scene, text: string) => {
  const m = TWO.exec(text.trim());
  if (!m) throw new LabError("Hãy nói rõ giữa hai đối tượng nào, ví dụ “từ A đến (SBC)”");
  const near = /^giua /.test(text.trim()) ? { ...s, lineFirst: true } : s;
  return [ref(near, m[1]!), ref(near, m[2]!)] as const;
};

// ── the rules, first match wins ──

const RULES: Rule[] = [
  // the view and the page
  [
    /^(?:hoan tac|quay lai buoc truoc|undo|lui lai|bo lenh vua roi)$/,
    () => ({ say: "Đã hoàn tác", effect: { k: "undo" } }),
  ],
  [/^(?:lam lai|redo)$/, () => ({ say: "Đã làm lại", effect: { k: "redo" } })],
  [
    /^(?:xoa het|xoa tat ca|xoa hinh|xoa toan bo|hinh moi|lam moi)$/,
    () => ({ say: "Đã xóa hình", effect: { k: "clear" } }),
  ],
  [
    /^(?:trai|mo)(?: phang)?(?: hinh| khoi| ra)*(?: phang)?(?: chop| tru| non| hop| lap phuong| lang tru)?(?: ra)?$/,
    (s) => fold(s, true),
  ],
  [/^(?:ve |hien )?(?:hinh )?khai trien(?: hinh)?.*$/, (s) => fold(s, true)],
  [/^(?:gap|dong)(?: hinh| khoi| lai)*(?: hinh)?$/, (s) => fold(s, false)],
  [
    /^(?:hay )?(?:xoay|quay)(?: hinh)?(?: sang| ve| qua)? ?(trai|phai|len|xuong|ngang|doc)?(?: tren| duoi)?(?: them| mot goc)? ?(-?\d+(?:\.\d+)?)?(?: do)?$/,
    (_, m) => {
      const by = m[2] ? Number(m[2]) : 30;
      if (!m[1] && !m[2])
        return { say: "Hình đang tự xoay, nói “dừng” để dừng", effect: { k: "spin", on: true } };
      const dir = m[1] ?? "phai";
      const e = {
        trai: [by, 0],
        phai: [-by, 0],
        ngang: [-by, 0],
        len: [0, by],
        doc: [0, by],
        xuong: [0, -by],
      }[dir] as [number, number];
      const word = {
        trai: "trái",
        phai: "phải",
        ngang: "ngang",
        len: "lên",
        doc: "dọc",
        xuong: "xuống",
      }[dir];
      return { say: `Xoay ${word} $${by}^\\circ$`, effect: { k: "turn", yaw: e[0], pitch: e[1] } };
    },
  ],
  [
    /^(?:tu (?:dong )?(?:xoay|quay)|(?:xoay|quay) (?:lien tuc|tu dong|vong tron|tron|vong))$/,
    () => ({ say: "Hình đang tự xoay, nói “dừng” để dừng", effect: { k: "spin", on: true } }),
  ],
  [
    /^(?:dung(?: lai| xoay| quay)?|thoi xoay|ngung(?: xoay)?)$/,
    () => ({ say: "Đã dừng", effect: { k: "spin", on: false } }),
  ],
  [
    /^(?:goc )?nhin (?:hinh )?(?:tu |thang )?(?:phia |ben |chinh |goc )?(tren|truoc|ngang|canh|ben|sau|ban dau|dep|mat day)(?: xuong)?$/,
    (_, m) => {
      const at =
        (
          {
            tren: "top",
            "mat day": "top",
            truoc: "front",
            ngang: "side",
            canh: "side",
            ben: "side",
            sau: "back",
          } as const
        )[m[1] as "tren"] ?? "home";
      return { say: "Đã đổi góc nhìn", effect: { k: "look", at } };
    },
  ],
  [
    /^(?:goc nhin (?:ban dau|dep|mac dinh)|ve goc nhin (?:ban dau|cu))$/,
    () => ({ say: "Đã về góc nhìn ban đầu", effect: { k: "look", at: "home" } }),
  ],
  [
    /^nhin (?:thang |vuong goc |chinh dien )?(?:vao |voi |xuong )?((?:mat phang |mat |mp )?\(?[A-Z][A-Z0-9']+\)?|(?:mat )?day)$/,
    (s, m) => ({
      say: "Đang nhìn vuông góc với mặt này",
      effect: { k: "face", n: planesOnly(ref(s, m[1]!), m[1]!).n },
    }),
  ],
  [
    /^(?:phong to|to len|gan lai|zoom to|phong)(?: hinh| len)*$/,
    () => ({ say: "Phóng to", effect: { k: "zoom", by: 1.25 } }),
  ],
  [
    /^(?:thu nho|nho lai|xa ra|zoom nho)(?: hinh| lai)*$/,
    () => ({ say: "Thu nhỏ", effect: { k: "zoom", by: 0.8 } }),
  ],
  [
    /^(?:bat |chuyen |doi |sang )*nen (toi|den|trang|sang)$/,
    (_, m) => {
      const on = /toi|den/.test(m[1]!);
      return {
        say: on ? "Đã đổi sang nền tối" : "Đã đổi sang nền trắng",
        effect: { k: "dark", on },
      };
    },
  ],
  [/^(?:bat|mo) camera$/, () => ({ say: "Đang bật camera", effect: { k: "camera", on: true } })],
  [/^(?:tat|dong) camera$/, () => ({ say: "Đã tắt camera", effect: { k: "camera", on: false } })],
  [/^luu(?: hinh| lai)*$/, () => ({ say: "Đang lưu hình", effect: { k: "save" } })],
  [
    /^(an|hien) (?:het |tat ca )?ten(?: cac)?(?: diem| dinh)?$/,
    (_, m) => ({
      say: m[1] === "an" ? "Đã ẩn tên các điểm" : "Đã hiện tên các điểm",
      effect: { k: "names", on: m[1] === "hien" },
    }),
  ],

  // questions
  [
    /^(?:hay )?(?:tinh |tim |do |cho biet )?(?:do dai )?khoang cach (.+)$/,
    (s, m) => {
      const [x, y] = two(s, m[1]!);
      return asked(s, distance(s, x, y), [x, y]);
    },
  ],
  [
    /^(?:tinh |tim |do )?d ?\((.+?)[,;] ?(.+)\)$/,
    (s, m) => asked(s, distance(s, ref(s, m[1]!), ref(s, m[2]!))),
  ],
  [
    new RegExp(
      `^(?:tinh |tim |do )?(?:so do )?(?:cua )?goc (?:phang )?nhi dien (?:canh |cua )?\\[?${P} ?,? ?${PAIR} ?,? ?${P}\\]?$`,
    ),
    (s, m) => asked(s, dihedral(s, m[1]!, namesIn(m[2]!), m[3]!)),
  ],
  [
    /^(?:hay )?(?:tinh |tim |do |xac dinh )?(?:so do )?(?:cua )?(?:cosin |cos |sin |tan )?goc (?:giua|tao boi|hop boi) (.+)$/,
    (s, m) => {
      const [x, y] = two(s, m[1]!);
      return asked(s, angle(s, x, y), [x, y]);
    },
  ],
  [
    /^(?:hay )?(?:tinh |tim |do )?(?:so do )?(?:cua )?goc ((?:[A-Z]\d?'*){3})$/,
    (s, m) => asked(s, angleAt(s, namesIn(m[1]!))),
  ],
  [
    /^(?:hay )?(?:tinh |tim |cho biet )?the tich(?: cua)?(?: (?:khoi |hinh )?(?:chop|tu dien|lang tru|hop|lap phuong|non|tru|cau|khoi|hinh)(?: chu nhat| cut| tam giac| tu giac)*)?(?: nay| do)?(?: ([A-Z][A-Z0-9'.]*))?$/,
    (s, m) => {
      const l = m[1] ? namesIn(m[1]) : null;
      const b = s.body;
      const whole =
        !l ||
        (b?.kind === "poly" &&
          [b.apex, ...b.base, ...(b.top ?? [])].filter(Boolean).sort().join() ===
            [...l].sort().join());
      return asked(s, volume(s, whole ? null : l));
    },
  ],
  [
    /^(?:hay )?(?:tinh |tim |cho biet )?(?:tong )?dien tich (xung quanh|toan phan|tat ca cac mat|mat cau)(?: cua)?.*$/,
    (s, m) => asked(s, area(s, m[1] === "xung quanh" ? "side" : "all")),
  ],
  [
    /^(?:hay )?(?:tinh |tim |cho biet )?dien tich (?:cua )?(?:mat |hinh )?day$/,
    (s) => {
      const b = s.body;
      if (b?.kind === "round") {
        const v = mul({ n: Math.PI, x: [{ n: 1n, d: 1n, r: 1n, p: 1 }] }, mul(b.r, b.r));
        const a = { title: `$S_{\\text{đáy}}${equals(v, s.unit, 2)}$`, steps: ["$S=\\pi r^2$"] };
        return { say: a.title, answer: a, scene: clean(s) };
      }
      return asked(s, area(s, basePlane(s).names!));
    },
  ],
  [
    /^(?:hay )?(?:tinh |tim |cho biet )?dien tich (?:cua )?(?:tam giac |tu giac |hinh vuong |hinh chu nhat |hinh thang |hinh binh hanh |hinh thoi |da giac |mat |mat ben )*\(?([A-Z][A-Z0-9']+)\)?$/,
    (s, m) => asked(s, area(s, namesIn(m[1]!))),
  ],
  [
    new RegExp(
      `^(?:hay )?(?:tinh |tim |do |cho biet )(?:do dai )?(?:cua )?(?:canh |doan thang |doan |duong cheo )?${PAIR}$|^do dai (?:cua )?(?:canh |doan thang |doan )?${PAIR}$|^${PAIR} (?:= bao nhieu|dai bao nhieu|= may)$`,
    ),
    (s, m) => {
      const [a, b] = namesIn(m[1] ?? m[2] ?? m[3]!) as [string, string];
      return asked(
        s,
        distance(s, { k: "pt", name: a, p: point(s, a) }, { k: "pt", name: b, p: point(s, b) }),
      );
    },
  ],
  [
    /^(?:hay )?(?:xet |cho biet |tim )?vi tri tuong doi (?:cua |giua )?(.+?) (?:va|voi) (.+)$/,
    (s, m) => asked(s, relation(s, ref(s, m[1]!), ref(s, m[2]!))),
  ],
  [
    /^(?:hay )?(?:kiem tra |chung to |xet xem |xem )?(?:hai |co phai )?(.+?)(?: va (.+?))? (?:co )?(song song|vuong goc|cat|cheo|dong phang|cat nhau|tiep xuc)(?: nhau| voi nhau| voi)?(?: (.+?))?(?: hay)?(?: khong)?$/,
    (s, m, t) => {
      // only a question, or a statement about what is there already
      if (
        /^(?:ve|ke|dung|lay|goi|mat phang [A-Z]? ?di qua|ha|duong thang [A-Z]\d? (?:di qua|qua))/.test(
          t,
        )
      )
        return null;
      if (
        / (?:qua|cua|tai) /.test(m[1]!) ||
        /[=:]/.test(t) ||
        /^(?:mat phang|cat|giao)/.test(m[3] === "cat" ? t : "")
      )
        return null;
      const b = m[2] ?? m[4];
      if (!b) return null;
      const r = relation(s, ref(s, m[1]!), ref(s, b));
      return asked(s, r);
    },
  ],
  [
    /^(?:hay )?(?:viet |tim |cho biet )?(?:phuong trinh )(?:tong quat )?(?:cua )?(?:mat phang|mp) (.+)$/,
    (s, m) => {
      if (/ (?:qua|chua) |:|=/.test(` ${m[1]!}`)) return null;
      if (!s.oxyz) throw new LabError("Hãy bật hệ trục Oxyz trước");
      const r = planesOnly(ref(s, `mat phang ${m[1]!}`), m[1]!);
      const e = planeEquation(r);
      const a = {
        title: `$${r.tex}:\\;${e.text}$`,
        steps: [`Vectơ pháp tuyến $\\vec n=${tuple(e.n)}$`],
      };
      return { say: a.title, answer: a, scene: clean(s) };
    },
  ],
  [
    /^(?:hay )?(?:viet |tim |cho biet )?phuong trinh (?:tham so |chinh tac )?(?:cua )?(?:duong thang |canh )(.+)$/,
    (s, m) => {
      if (/ qua |:|=/.test(` ${m[1]!}`)) return null;
      if (!s.oxyz) throw new LabError("Hãy bật hệ trục Oxyz trước");
      const r = linesOnly(ref(s, `duong thang ${m[1]!}`), m[1]!);
      const u = r.ends ? neat(r.u) : r.u;
      const row = (i: number) => `${"xyz"[i]}=${linear([r.a[i]!, u[i]!], ["", "t"], ZERO)}`;
      const a = {
        title: `$${r.tex}:\\;\\begin{cases}${[0, 1, 2].map(row).join("\\\\")}\\end{cases}$`,
        steps: [`Vectơ chỉ phương $\\vec u=${tuple(u)}$`],
      };
      return { say: `Phương trình tham số của $${r.tex}$`, answer: a, scene: clean(s) };
    },
  ],
  [
    /^(?:hay )?(?:tinh |tim |cho biet )?toa do (?:cua )?(?:vecto )((?:[A-Z]\d?'*){2})$/,
    (s, m) => {
      const [a, b] = namesIn(m[1]!) as [string, string];
      const v = minus(point(s, b), point(s, a));
      const ans = { title: `$\\vec{${N(a)}${N(b)}}=${tuple(v)}$`, steps: [] };
      return { say: ans.title, answer: ans, scene: clean(s) };
    },
  ],
  [
    /^(?:hay )?(?:tinh |tim |cho biet )?(tich vo huong|tich co huong) (?:cua )?(?:hai )?(?:vecto )?((?:[A-Z]\d?'*){2}) (?:va|voi) (?:vecto )?((?:[A-Z]\d?'*){2})$/,
    (s, m) => {
      const v = [m[2]!, m[3]!].map((x) => {
        const [a, b] = namesIn(x) as [string, string];
        return { t: `\\vec{${N(a)}${N(b)}}`, v: minus(point(s, b), point(s, a)) };
      });
      const [a, b] = v as [(typeof v)[0], (typeof v)[0]];
      const steps = s.oxyz ? [`$${a.t}=${tuple(a.v)}$, $${b.t}=${tuple(b.v)}$`] : [];
      const ans =
        m[1] === "tich vo huong"
          ? { title: `$${a.t}\\cdot ${b.t}${equals(dot(a.v, b.v), s.unit, 2)}$`, steps }
          : { title: `$[${a.t},${b.t}]=${tuple(cross(a.v, b.v))}$`, steps };
      return { say: ans.title, answer: ans, scene: clean(s) };
    },
  ],

  // Oxyz
  [
    /^(?:hay )?(?:ve |dung |bat |hien |tao |cho )?(?:he )?(?:truc )?(?:toa do )?(?:khong gian )?(?:toa do )?oxyz$/,
    () => ({
      scene: { ...EMPTY, oxyz: true, title: "Hệ trục $Oxyz$" },
      fresh: true,
      say: "Đã dựng hệ trục $Oxyz$",
    }),
  ],
  [
    new RegExp(
      `^(?:hay )?(?:cho |ve |lay |dung |goi )?(?:cac |hai |ba |bon )?(?:diem )?((?:${P} ?(?:co )?(?:toa do )?(?:la |=)? ?\\(?${COORDS}\\)?[,;]? ?(?:va )?(?:diem )?)+)$`,
    ),
    (s0, m) => {
      const s = needAxes(s0);
      let next = clean(s);
      const said: string[] = [];
      const one = new RegExp(`${P} ?(?:co )?(?:toa do )?(?:la |=)? ?${COORDS}`, "g");
      for (const q of m[1]!.matchAll(one)) {
        const p = triple(q[2]!, q[3]!, q[4]!);
        next = addPoint(next, q[1]!, p);
        said.push(`$${N(q[1]!)}${tuple(p)}$`);
      }
      return { scene: next, say: `Đã đặt ${said.join(", ")}`, ...(s0.oxyz ? {} : { fresh: true }) };
    },
  ],
  [
    /^(?:hay )?(?:cho |ve |dung |goi )?(?:mat phang |mp )?\(?(ANPHA|BETA|[A-Z]\d?'?)\)?(?: co phuong trinh| la| =)?:? (.*[xyz].*=.*)$/,
    (s0, m, t) => {
      if (/mat cau|duong thang/.test(t) || /²|\^/.test(m[2]!)) return null;
      const pl = readPlane(m[2]!);
      if (!pl) return null;
      const s = needAxes(s0);
      return {
        scene: putPlane(clean(s), m[1]!, pl.p, pl.n),
        say: `Đã dựng mặt phẳng $(${objTex(m[1]!)}):\\;${planeEquation(pl).text}$`,
        ...(s0.oxyz ? {} : { fresh: true }),
      };
    },
  ],
  [
    /^(?:hay )?(?:cho |ve |dung |goi )?(?:mat cau )(?:\(?([A-Z]\d?)\)?)?(?: co phuong trinh| la)?:? ?(.*[xyz].*=.*)$/,
    (s0, m) => {
      const b = readBall(m[2]!);
      if (!b) throw new LabError("Tôi chưa hiểu phương trình mặt cầu này");
      return putBall(s0, m[1] ?? freeBall(s0), b.o, b.r);
    },
  ],
  [
    new RegExp(
      `^(?:hay )?(?:cho |ve |dung |goi )?mat cau (?:\\(?([A-Z]\\d?)\\)? )?(?:co )?tam ${P}(?: ?${COORDS})? ?(?:,|va|co)* ?(.*)$`,
    ),
    (s0, m) => {
      // in space without axes a ball stands alone (solids.ts)
      if (!s0.oxyz && !m[3]) return null;
      const s = needAxes(s0);
      const o = m[3] ? triple(m[3], m[4]!, m[5]!) : point(s, m[2]!);
      let r: Val | null = null;
      const how = m[6]!.trim();
      let q: RegExpMatchArray | null;
      if ((q = new RegExp(`^(?:ban kinh )(?:R )?(?:=|la)? ?${NUM}$`).exec(how)))
        r = readNumber(q[1]!);
      else if ((q = /^duong kinh (?:=|la)? ?([\d√./]+)$/.exec(how)))
        r = div(readNumber(q[1]!)!, int(2));
      else if ((q = new RegExp(`^(?:di )?qua (?:diem )?${P}$`).exec(how)))
        r = norm(minus(point(s, q[1]!), o));
      else if ((q = /^tiep xuc (?:voi )?(.+)$/.exec(how))) {
        const pl = planesOnly(ref(s, q[1]!), q[1]!);
        r = norm(minus(o, footPlane(o, pl)));
      }
      if (!r || r.n <= 0)
        throw new LabError("Hãy cho bán kính, ví dụ “mặt cầu (S) tâm I(1;2;3) bán kính 3”");
      return putBall(s0, m[1] ?? freeBall(s0), o, r, m[2]!);
    },
  ],
  [
    /^(?:hay )?(?:cho |ve |dung |ke |goi )?(?:duong thang )(?:(DENTA|[A-Z]\d?'?) ?)?(?:co phuong trinh |la )?:? ?(.*[xyz].*=.*)$/,
    (s0, m) => {
      const l = readLine(m[2]!);
      if (!l)
        throw new LabError(
          "Tôi chưa hiểu phương trình đường thẳng này. Ví dụ: d: x = 1 + 2t, y = 3 - t, z = t",
        );
      const s = needAxes(s0);
      const n = m[1] ?? freeLine(s);
      return {
        scene: putLine(clean(s), n, l.a, l.u),
        say: `Đã dựng $${lineTex(n)}$ đi qua $${tuple(l.a)}$, $\\vec u=${tuple(l.u)}$`,
        ...(s0.oxyz ? {} : { fresh: true }),
      };
    },
  ],
  [
    /^(?:hay )?(?:ve |dung )?vecto ((?:[A-Z]\d?'*){2})$/,
    (s, m) => {
      const [a, b] = namesIn(m[1]!) as [string, string];
      const [p, q] = [point(s, a), point(s, b)];
      return {
        scene: { ...clean(s), segs: [...s.segs, { a: p, b: q, tone: "second", arrow: true }] },
        say: `Đã vẽ $\\vec{${N(a)}${N(b)}}$${s.oxyz ? `$=${tuple(minus(q, p))}$` : ""}`,
      };
    },
  ],

  // removing
  [
    /^(?:xoa|bo|an) (?:di )?(?:cac )?(?:diem |dinh )(.+)$/,
    (s, m) => {
      const names = list(m[1]!).flatMap(namesIn);
      const corners = s.body?.kind === "poly" ? s.body.faces.flat() : [];
      const points = { ...s.points };
      for (const n of names) {
        if (!points[n]) throw new LabError(`Trong hình chưa có điểm ${n}`);
        if (corners.includes(n)) throw new LabError(`${n} là đỉnh của khối nên không xóa được`);
        delete points[n];
      }
      const gone = names.map((n) => s.points[n]!.p);
      const touches = (p: P3) => gone.some((g) => samePoint(g, p));
      return {
        scene: {
          ...clean(s),
          points,
          segs: s.segs.filter((x) => !touches(x.a) && !touches(x.b)),
          marks: s.marks.filter((x) => !touches(x.at) && !touches(x.a)),
          planes: s.planes.filter((x) => !x.pts?.some(touches)),
        },
        say: `Đã xóa ${names.map((n) => `$${N(n)}$`).join(", ")}`,
      };
    },
  ],
  [
    /^(?:xoa|bo|an) (?:di )?(?:cac |het |tat ca )?(?:mat phang|mat)(?: (.+))?$/,
    (s, m) => {
      const n = m[1]?.replace(/[()\s]/g, "");
      const left = n
        ? s.planes.filter((p) => p.name !== n && [...p.name].sort().join() !== [...n].sort().join())
        : [];
      if (left.length === s.planes.length) throw new LabError("Trong hình chưa có mặt phẳng này");
      return { scene: { ...clean(s), planes: left }, say: "Đã xóa mặt phẳng" };
    },
  ],
  [
    /^(?:xoa|bo|an) (?:di )?(?:duong thang |doan thang |doan |canh |duong |giao tuyen )(DENTA|(?:[A-Z]\d?'*){2}|[A-Z]\d?'*)$/,
    (s, m) => {
      const n = m[1]!;
      if (s.lines.some((l) => l.name === n))
        return {
          scene: { ...clean(s), lines: s.lines.filter((l) => l.name !== n) },
          say: `Đã xóa đường thẳng $${lineTex(n)}$`,
        };
      const l = lineRef(s, n);
      if (!l) return null;
      const b = plus(l.a, l.u);
      const segs = s.segs.filter((x) => !sameSeg(x, { a: l.a, b }));
      if (segs.length === s.segs.length)
        throw new LabError("Đoạn này là cạnh của khối hoặc chưa được vẽ");
      return { scene: { ...clean(s), segs }, say: `Đã xóa $${l.tex}$` };
    },
  ],
  [
    /^(?:xoa|bo) (?:cac |het )?(?:net phu|duong phu|ket qua|loi giai|phep do)$/,
    (s) => ({ scene: clean(s), say: "Đã xóa nét phụ" }),
  ],

  // meeting
  [
    /^(?:hay )?(?:tim |xac dinh |ve |dung |lay |goi |cho )?(?:duong thang )?(?:(DENTA|[A-Z]\d?) la )?giao tuyen (?:(DENTA|[A-Z]\d?) )?(?:cua |giua )?(?:hai )?(?:mat phang )?(.+?) (?:va|voi) (?:mat phang )?(.+)$/,
    (s, m) =>
      shared(
        clean(s),
        `mat phang ${m[3]!.replace(/^(?:mat phang|mat) /, "")}`,
        `mat phang ${m[4]!.replace(/^(?:mat phang|mat) /, "")}`,
        m[1] ?? m[2] ?? null,
      ),
  ],
  [
    new RegExp(
      `^(?:hay )?(?:tim |xac dinh |ve |dung |lay |goi |cho )?(?:toa do )?(?:diem )?giao diem (?:${P} )?(?:cua |giua )?(.+?) (?:va|voi|cat) (.+)$`,
    ),
    (s, m) => {
      const r = meeting(clean(s), m[2]!, m[3]!, m[1] ?? null);
      return { scene: r.scene, say: r.say };
    },
  ],
  [
    new RegExp(`^(.+?) (?:cat|giao(?! diem| tuyen))(?: voi)? (.+?)(?: tai (?:diem )?${P})?$`),
    (s, m, t) => {
      if (
        /^(?:mat phang|cat|ve|dung|lay|goi|duong thang [A-Z] ?:)/.test(t) &&
        !/^duong thang [A-Z]\d? cat/.test(t)
      )
        return null;
      const r = meeting(clean(s), m[1]!, m[2]!, m[3] ?? null);
      return { scene: r.scene, say: r.say };
    },
  ],
  [
    /^(?:hay )?(?:cat|tim (?:thiet dien|mat cat)|thiet dien|ve (?:thiet dien|mat cat)|mat cat)(?: (?:cua )?(?:hinh |khoi )?(?:chop|lang tru|hop|tu dien|lap phuong|khoi|hinh)(?: chu nhat)?(?: [A-Z][A-Z0-9'.]*)?)?(?: (?:bang|boi|=|voi|cat boi|cat =|theo))?(?: mat phang)? (\(?[A-Z][A-Z0-9']*\)?)$/,
    (s, m) => cutBy(clean(s), planesOnly(ref(s, `mat phang ${m[1]!}`), m[1]!)),
  ],

  // perpendiculars and parallels
  [
    new RegExp(
      `^(?:hay )?(?:ke|ve|dung|ha)(?: doan| duong cao| duong)? ${PAIR} vuong goc (?:voi |xuong )?(.+?)(?: tai (?:diem )?${P})?$`,
    ),
    (s, m) => {
      const [a, b] = namesIn(m[1]!) as [string, string];
      const [from, foot] = has(s, a) ? [a, b] : [b, a];
      const c = clean(s);
      const r = drop(c, has(s, foot) ? null : foot, from, m[2]!);
      return { scene: r.scene, say: r.say };
    },
  ],
  [
    new RegExp(
      `^(?:hay )?(?:ke|ve|dung|ha)(?: duong)?(?: thang)?(?: vuong goc| cao)? (?:tu |qua )?(?:diem )?${P}(?: ha)?(?: vuong goc)? (?:xuong|den|toi|len|vuong goc voi) (.+?)(?: tai (?:diem )?${P})?$`,
    ),
    (s, m) => {
      const r = drop(clean(s), m[3] ?? null, m[1]!, m[2]!);
      return { scene: r.scene, say: r.say };
    },
  ],
  [
    new RegExp(
      `^(?:hay )?(?:ke|ve|dung|cho|goi)?(?: duong)?(?: thang)? ?(?:(DENTA|[A-Z]\\d?) )?(?:di )?qua (?:diem )?${P}(?: ?,)?(?: va)? song song (?:voi )?((?:duong thang |canh |truc )?(?:DENTA|(?:[A-Z]\\d?'*){2}|[A-Z]\\d?|o[xyz]))$`,
    ),
    (s, m, t) => {
      if (/mat phang|mp /.test(t)) return null;
      const l = linesOnly(ref(s, m[3]!), m[3]!);
      const a = point(s, m[2]!);
      const say = `đường thẳng qua $${N(m[2]!)}$, song song với $${l.tex}$`;
      if (m[1] || s.oxyz) {
        const n = m[1] ?? freeLine(s);
        return { scene: putLine(clean(s), n, a, l.u), say: `Đã vẽ $${lineTex(n)}$: ${say}` };
      }
      return {
        scene: {
          ...clean(s),
          segs: [...s.segs, { a, b: plus(a, l.u), tone: "second", long: true }],
        },
        say: `Đã vẽ ${say}`,
      };
    },
  ],
  [
    /^(?:hay )?(?:cho |ve |dung |ke |goi )?duong thang (?:(DENTA|[A-Z]\d?'?) )?(di qua .+|qua .+)$/,
    (s, m) => {
      const l = lineBy(needAxes(s), m[2]!.replace(/^qua/, "di qua")) ?? null;
      if (!l) return null;
      const n = m[1] ?? freeLine(s);
      return {
        scene: putLine(clean(s.body || s.oxyz ? s : needAxes(s)), n, l.a, l.u),
        say: `Đã dựng $${lineTex(n)}$ ${l.say}`,
      };
    },
  ],
  [
    /^(?:hay )?(?:viet phuong trinh |cho |ve |dung |goi |lap phuong trinh )?(?:mat phang |mp )(?:\(?(ANPHA|BETA|[A-Z]\d?'?)\)? (?:la mat phang )?)?((?:di )?qua .+|chua .+|trung truc .+)$/,
    (s, m) => {
      const pl = planeBy(s, m[2]!.replace(/^qua/, "di qua"));
      if (!pl) return null;
      const n = m[1] ?? freePlane(s);
      return {
        scene: putPlane(clean(s), n, pl.p, pl.n),
        say: `Đã dựng $(${objTex(n)})$ ${pl.say}${s.oxyz ? `: $${planeEquation(pl).text}$` : ""}`,
      };
    },
  ],
  [
    /^(?:hay )?(to mau|to|danh dau|lam noi) (?:mat phang |tam giac |tu giac |mat ben |mat |hinh )*(\(?[A-Z][A-Z0-9']+\)?|day)$/,
    (s, m) => {
      const r = planesOnly(ref(s, m[2] === "day" ? "day" : `mat phang ${m[2]!}`), m[2]!);
      // a plane that is shown already: its corners are the letters that were said
      const corners = r.names ?? namesIn(m[2]!);
      if (corners.length < 3) return null;
      let next = putPlane(
        clean(s),
        corners.join(""),
        r.p,
        r.n,
        corners.map((n) => point(s, n)),
      );
      corners.forEach((n, i) => {
        next = join(next, point(s, n), point(s, corners[(i + 1) % corners.length]!), nextTone(s));
      });
      return { scene: next, say: `Đã tô $${r.tex}$` };
    },
  ],
  [
    /^(?:hay )?(?:ve |dung |hien |cho |mo rong )?(?:mat phang |mp )(\(?[A-Z][A-Z0-9']+\)?|day|\(?o(?:xy|yz|xz)\)?)$/,
    (s, m) => {
      const r = planesOnly(ref(s, `mat phang ${m[1]!}`), m[1]!);
      const name =
        r.names?.join("") ??
        m[1]!
          .replace(/[()]/g, "")
          .toUpperCase()
          .replace("OXY", "Oxy")
          .replace("OYZ", "Oyz")
          .replace("OXZ", "Oxz");
      let next = putPlane(clean(s), name, r.p, r.n);
      r.names?.forEach((n, i) => {
        if (r.names!.length <= 4)
          next = join(next, point(s, n), point(s, r.names![(i + 1) % r.names!.length]!));
      });
      return { scene: next, say: `Đã dựng mặt phẳng $${r.tex}$` };
    },
  ],
  [
    /^(?:hay )?(?:ve |dung )?(?:tam giac|tu giac|da giac|hinh vuong|hinh chu nhat) ([A-Z][A-Z0-9']+)$/,
    (s, m) => {
      const l = namesIn(m[1]!);
      let next = clean(s);
      l.forEach((n, i) => {
        next = join(next, point(s, n), point(s, l[(i + 1) % l.length]!));
      });
      return { scene: next, say: `Đã vẽ $${l.map(N).join("")}$` };
    },
  ],

  // points
  [
    new RegExp(
      `^(?:hay )?(?:lay |goi |dat |cho |ve |dung )?(?:cac |hai |ba |bon )?(?:diem )?((?:${P}(?: ?, ?| va )?){2,5}) (?:lan luot )?(?:la )?(?:lan luot )?(?:la )?(trung diem|trong tam|hinh chieu(?: vuong goc)? cua ${P} (?:len|tren)|(?:nam |thuoc )?tren) (?:cua )?(?:cac |hai |ba )?(?:canh |doan |tam giac |duong thang |mat phang )*(.+)$`,
    ),
    (s, m, t) => {
      const names = list(m[1]!).flatMap(namesIn);
      const kind = m[3]!;
      let rest = m[5]!;
      const tail = / (?:sao cho|voi|thoa man) (.+)$/.exec(rest);
      if (tail) rest = rest.slice(0, tail.index);
      const goals = list(rest);
      if (names.length < 2 || goals.length !== names.length) return null;
      const cond = tail ? list(tail[1]!) : [];
      void t;
      let next = clean(s);
      const said: string[] = [];
      names.forEach((n, i) => {
        const how =
          /tren$/.test(kind) && !/hinh chieu/.test(kind)
            ? `tren ${goals[i]!}${cond.length ? ` sao cho ${cond.find((c) => c.includes(n)) ?? cond[i] ?? ""}` : ""}`
            : `${kind} ${goals[i]!}`;
        const r = place(next, n, how);
        if (!r) throw new LabError(`Tôi chưa hiểu cách dựng điểm ${n}`);
        next = r.scene ?? addPoint(next, n, r.p);
        said.push(r.say);
      });
      return { scene: next, say: said.join("; ") };
    },
  ],
  [
    new RegExp(
      `^(?:hay )?(?:lay |goi |dat |cho |ve |dung |tim |chon )?(?:mot )?(?:diem )?${P} ?(?:la|=|:|nam|thuoc|,)? ?((?:trung diem|trong tam|tam|giao diem|giao|hinh chieu|chan duong|doi xung|diem doi xung|diem|thuoc|nam|tren|o|sao cho).*)$`,
    ),
    (s, m) => pointBy(clean(s), m[1]!, m[2]!),
  ],
  [
    new RegExp(
      `^(?:hay )?(?:lay |goi |dat |cho |ve |dung |tim |chon )?(trung diem|trong tam|tam|hinh chieu(?: vuong goc)?) ${P} ((?:cua|tam giac|hinh|mat|tren|canh|doan).+)$`,
    ),
    (s, m) => pointBy(clean(s), m[2]!, `${m[1]!} ${m[3]!}`),
  ],
  [
    /^(?:hay )?(?:lay |goi |dat |cho |ve |dung |tim |chon )?((?:trung diem|trong tam|tam|hinh chieu|chan duong|diem doi xung) .+)$/,
    (s, m) => {
      const t = m[1]!;
      const want = /^trung diem/.test(t)
        ? ["M", "N", "P", "Q", "I", "K"]
        : /^trong tam/.test(t)
          ? ["G", "K"]
          : /^tam/.test(t)
            ? ["O", "I"]
            : ["H", "K", "E"];
      const named = /^(.+?) (?:la|dat ten la|=|goi la) ([A-Z]\d?)$/.exec(t);
      return named
        ? pointBy(clean(s), named[2]!, named[1]!)
        : pointBy(clean(s), freeName(s, ...want), t);
    },
  ],
  // "lấy M trên SA với SM = 2" and "SM = 1/3 SA"
  [
    new RegExp(
      `^(?:hay )?(?:noi|ve|ke|dung)(?: doan thang| doan| duong thang| canh| duong cheo)? (.+)$`,
    ),
    (s, m) => {
      const goals = list(
        m[1]!.replace(/^(?:cac |hai )?(?:diem |doan |canh |duong cheo )*/, ""),
      ).map((x) => x.replace(/^(?:doan|canh|duong thang|duong cheo) /, ""));
      const pairs: [string, string][] = [];
      if (goals.length === 2 && goals.every((g) => namesIn(g).length === 1 && namesIn(g)[0] === g))
        pairs.push([goals[0]!, goals[1]!]);
      else if (goals.length === 1 && new RegExp(`^${P} (?:voi|den|toi) ${P}$`).test(goals[0]!))
        pairs.push(namesIn(goals[0]!) as [string, string]);
      else
        for (const g of goals) {
          const l = namesIn(g);
          if (l.join("") !== g.replace(/\s/g, "") || l.length < 2) return null;
          l.slice(1).forEach((b, i) => pairs.push([l[i]!, b]));
        }
      let next = clean(s);
      const long = /duong thang/.test(m[0]!) && !/^noi/.test(m[0]!);
      for (const [a, b] of pairs) {
        const [p, q] = [point(s, a), point(s, b)];
        if (samePoint(p, q)) throw new LabError(`${a} và ${b} trùng nhau`);
        next = long
          ? { ...next, segs: [...next.segs, { a: p, b: q, tone: "accent", long: true }] }
          : join(next, p, q);
      }
      return {
        scene: next,
        say: `Đã ${long ? "vẽ" : "nối"} ${pairs.map((x) => `$${x.map(N).join("")}$`).join(", ")}`,
      };
    },
  ],
];
function pointBy(s: Scene, name: string, how: string): Result | null {
  if (s.points[name])
    throw new LabError(
      `Trong hình đã có điểm ${name}, hãy đặt tên khác hoặc nói “xóa điểm ${name}”`,
    );
  const r = place(s, name, how.replace(/^(?:la |diem (?=thuoc|nam|tren|doi))/, ""));
  if (!r) return null;
  return {
    scene: r.scene ?? addPoint(s, name, r.p),
    say: r.say + (s.oxyz && !r.scene ? `, $${N(name)}${tuple(r.p)}$` : ""),
  };
}
const freeBall = (s: Scene) =>
  ["S", "T", "S1", "S2", "S3"].find((n) => !s.balls.some((b) => b.name === n)) ?? "S";
function putBall(s0: Scene, name: string, o: P3, r: Val, centre?: string): Result {
  const s = clean(needAxes(s0));
  if (s.balls.some((b) => b.name === name)) throw new LabError(`Đã có mặt cầu ${name}`);
  let next: Scene = { ...s, balls: [...s.balls, { name, o, r }] };
  const had = nameAt(s, o);
  const c =
    had ?? (centre && !s.points[centre] ? centre : isNull(o) ? "O" : freeName(s, "I", "K", "J"));
  if (!had && c !== "O") next = addPoint(next, c, o);
  return {
    scene: next,
    say: `Đã dựng mặt cầu $(${N(name)})$ tâm $${N(c)}${tuple(o)}$, bán kính $R${equals(r)}$`,
    ...(s0.oxyz ? {} : { fresh: true }),
  };
}
function cutBy(s: Scene, pl: PlaneRef): Result {
  const got = section(s, pl);
  if (got.length < 3) throw new LabError(`$${pl.tex}$ không cắt qua bên trong khối`);
  let next = s;
  const names: string[] = [];
  const fresh: string[] = [];
  for (const g of got) {
    const had = nameAt(next, g.p);
    const n = had ?? freeName(next, "E", "F", "K", "H", "I", "J", "L");
    if (!had) {
      next = addPoint(next, n, g.p);
      if (g.on) fresh.push(`$${N(n)}\\in ${g.on.map(N).join("")}$`);
    }
    names.push(n);
  }
  next = {
    ...next,
    planes: [
      ...next.planes.filter((p) => p.name !== names.join("")),
      { name: names.join(""), p: pl.p, n: pl.n, tone: "second", pts: got.map((g) => g.p) },
    ],
    segs: [
      ...next.segs,
      ...got.map((g, i) => ({ a: g.p, b: got[(i + 1) % got.length]!.p, tone: "second" as const })),
    ],
  };
  const kind =
    { 3: "tam giác", 4: "tứ giác", 5: "ngũ giác", 6: "lục giác" }[got.length] ?? "đa giác";
  return {
    scene: next,
    say: `$${pl.tex}$ cắt khối theo ${kind} $${names.map(N).join("")}$${fresh.length ? `, với ${fresh.join(", ")}` : ""}`,
  };
}
function fold(s: Scene, open: boolean): Result {
  if (!s.body) throw new LabError("Chưa có khối nào để trải phẳng");
  if (s.body.kind === "ball") throw new LabError("Mặt cầu không trải phẳng được");
  return { say: open ? "Đang trải phẳng khối" : "Đang gấp khối lại", effect: { k: "fold", open } };
}

const POLITE =
  /^(?:(?:ok|roi|bay gio|hay|cho toi|cho minh|cho em|giup toi|giup minh|tiep theo|em hay|ban hay|tro ly|may oi|hay cho)[ ,]+)+/;
/** Runs one command. Throws LabError with words for the teacher when it cannot. */
export function run(start: Scene, line: string, spoken = false): Result {
  // "d" typed in a small letter is a line even where there is a point D
  const small = spoken ? [] : (line.match(/(?<![\p{L}\d'])[b-w]\d?(?![\p{L}\d'(])/gu) ?? []);
  const scene: Scene = { ...start, small: small.map((x) => x.toUpperCase()), lineFirst: false };
  const t = canon(line, spoken)
    .replace(POLITE, "")
    .replace(/(?: nhe| di nao| giup toi| cho toi| nao| di)$/, "")
    .trim();
  if (!t) throw new LabError("Chưa có lệnh nào");
  // a new solid starts a new figure; "thể tích khối chóp" is a question, not a new one
  const starts =
    /^(?:cho |ve |dung |tao |lam |hien )*(?:mot |hinh ve )?(?:khoi |hinh )?(?:chop|tu dien|lang tru|hop|lap phuong|non|tru|cau|mat cau)\b/.test(
      t,
    ) && !/^(?:cho |ve |dung )*tu dien [A-Z]{4}$/.test(scene.oxyz ? t : "");
  if (starts && !(scene.oxyz && /mat cau/.test(t))) {
    const b = /mat cau.*(?:[xyz]²|[xyz]\^|\(-?\d.*;.*;)/.test(t) ? null : readSolid(t);
    if (b) {
      const points = Object.fromEntries(
        Object.entries(b.points).map(([n, p]) => [n, { p, dot: b.dots.includes(n) }]),
      );
      const next: Scene = {
        ...EMPTY,
        title: b.title,
        unit: b.unit,
        body: b.body,
        points,
        marks: b.rights.map(([at, x, y]) => ({
          at: b.points[at]!,
          a: b.points[x]!,
          b: b.points[y]!,
          right: true,
        })),
      };
      const shown = b.dots.length && b.body.kind === "poly" ? b.dots : [];
      for (const d of shown)
        if (b.body.kind === "poly" && (b.body.apex ?? b.body.top))
          next.segs = [
            ...next.segs,
            { a: b.points[b.body.apex ?? b.body.top![0]!]!, b: b.points[d]!, tone: "accent" },
          ];
      return {
        scene: next,
        fresh: true,
        say: `Đã dựng ${b.title.charAt(0).toLowerCase()}${b.title.slice(1)}${b.assumed.length ? `. Tôi tự chọn: ${b.assumed.join("; ")}` : ""}`,
      };
    }
  }
  for (const [re, act] of RULES) {
    const m = re.exec(t);
    if (!m) continue;
    const r = act(scene, m, t);
    if (r?.scene) return { ...r, scene: { ...r.scene, small: [], lineFirst: false } };
    if (r) return r;
  }
  throw new LabError(`Tôi chưa hiểu câu “${line.trim()}”`);
}
export { ORIGIN };
