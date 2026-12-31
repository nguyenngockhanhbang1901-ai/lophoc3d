// "Hình chóp S.ABCD đáy hình vuông cạnh a, SA vuông góc với đáy, SC = a√6" → an exact solid (pure).
// The base lies on z = 0 with its first corner behind on the left, as the textbook draws it.
// Whatever was not said gets a plain size, and is told in `assumed`.
import {
  add,
  along,
  cosDeg,
  cross,
  div,
  dot,
  int,
  isZero,
  LabError,
  middle,
  minus,
  mul,
  neg,
  norm,
  norm2,
  ONE,
  p3,
  plus,
  readLength,
  sinDeg,
  sqrt,
  sub,
  tanDeg,
  tex,
  times,
  ZERO,
  type P3,
  type Val,
} from "./num";

export type Body =
  | {
      kind: "poly";
      shape: "chóp" | "tứ diện" | "lăng trụ" | "hộp" | "lập phương" | "chóp cụt";
      /** faces by the names of their corners; the base is the first */
      faces: string[][];
      base: string[];
      apex?: string;
      top?: string[];
    }
  /** r2 = 0: a cone; r2 = r: a cylinder; between: a cut cone */
  | { kind: "round"; shape: "nón" | "trụ" | "nón cụt"; o: P3; r: Val; r2: Val; h: Val }
  | { kind: "ball"; shape: "cầu"; o: P3; r: Val; name: string };
export interface Built {
  body: Body;
  points: Record<string, P3>;
  /** corners with a dot of their own (centres) */
  dots: string[];
  unit: "" | "a";
  title: string;
  assumed: string[];
  /** right angles to mark: [at, a, b] */
  rights: [string, string, string][];
}

export const NAME_RE = /[A-Z]\d?'*/g;
export const namesIn = (s: string): string[] => s.match(NAME_RE) ?? [];
const LEN = "([\\d√(][\\da√./()]*|a[\\d√./()]*)";

/** All that a sentence says about sizes. */
class Said {
  readonly pairs = new Map<string, Val>();
  readonly assumed: string[] = [];
  unit: "" | "a" | null = null;
  constructor(readonly t: string) {
    const re = new RegExp(
      `(?<![A-Z\\d'])((?:[A-Z]\\d?'*){2}(?:\\s*=\\s*(?:[A-Z]\\d?'*){2})*)\\s*=\\s*${LEN}(?=$|[\\s,;.)])`,
      "g",
    );
    for (const m of t.matchAll(re)) {
      const v = this.length(m[2]!);
      for (const s of m[1]!.split("=")) {
        const [a, b] = namesIn(s);
        this.pairs.set([a, b].sort().join("|"), v);
      }
    }
  }
  length(text: string): Val {
    const l = readLength(text);
    if (!l) throw new LabError(`Tôi chưa hiểu độ dài “${text}”`);
    if (this.unit !== null && this.unit !== l.unit)
      throw new LabError("Các kích thước phải cùng tính theo a hoặc cùng là số");
    this.unit = l.unit;
    return l.v;
  }
  /** the length after one of these words */
  after(...words: string[]): Val | null {
    for (const w of words) {
      const m = new RegExp(
        `(?:^|\\s)${w}(?: (?:la|dai|la mot))?\\s*=?\\s*${LEN}(?=$|[\\s,;.)])`,
      ).exec(this.t);
      if (m) return this.length(m[1]!);
    }
    return null;
  }
  pair(a: string, b: string): Val | null {
    return this.pairs.get([a, b].sort().join("|")) ?? null;
  }
  has(re: RegExp) {
    return re.test(this.t);
  }
  /** a size nobody gave */
  guess(v: Val, what: string): Val {
    this.assumed.push(`${what} $${tex(v, this.unit ?? "", 1)}$`);
    return v;
  }
}

type Flat = readonly [Val, Val];
const flat = (x: Val, y: Val): Flat => [x, y];

/** A left, C right, B in front; from the three sides. */
function triangle(ab: Val, bc: Val, ca: Val): Flat[] {
  const x = div(sub(add(mul(ab, ab), mul(ca, ca)), mul(bc, bc)), mul(int(2), ca));
  const y2 = sub(mul(ab, ab), mul(x, x));
  if (y2.n <= 1e-12) throw new LabError("Ba cạnh đã cho không tạo thành tam giác");
  return [flat(ZERO, ZERO), flat(x, neg(sqrt(y2))), flat(ca, ZERO)];
}

interface Base {
  pts: Flat[];
  what: string;
  /** regular: the foot of the height is its centre */
  regular: boolean;
  right?: number[];
}
function baseOf(s: Said, names: string[]): Base {
  const n = names.length;
  const side = (i: number, j: number) => s.pair(names[i]!, names[j]!);
  const edge = () => s.after("canh day", "canh") ?? null;
  const at = (re: RegExp): number[] => {
    const m = re.exec(s.t);
    return m ? namesIn(m.slice(1).join(" ")).map((x) => names.indexOf(x)) : [];
  };
  const need = (k: number, what: string) => {
    if (n !== k)
      throw new LabError(`Đáy ${what} phải có ${k} đỉnh, ví dụ S.${"ABCDEF".slice(0, k)}`);
  };

  if (s.has(/luc giac/) || n === 6) {
    need(6, "lục giác");
    const e = side(0, 1) ?? edge() ?? s.guess(ONE, "cạnh đáy");
    const pts = [150, 210, 270, 330, 30, 90].map((d) => flat(mul(e, cosDeg(d)), mul(e, sinDeg(d))));
    return { pts, what: "lục giác đều", regular: true };
  }
  if (n === 3) {
    const [right] = at(/tam giac vuong(?: can)?(?: tai)? ([A-Z]\d?'*)/);
    const [iso] = at(/tam giac can(?: tai)? ([A-Z]\d?'*)/);
    const equal = s.has(/tam giac vuong can|vuong can tai/);
    if (right !== undefined && right >= 0) {
      const [p, q] = [0, 1, 2].filter((i) => i !== right) as [number, number];
      const hyp = side(p, q) ?? s.after("canh huyen");
      let u = side(right, p) ?? null,
        v = side(right, q) ?? null;
      if (equal) {
        const leg = u ?? v ?? s.after("canh goc vuong") ?? (hyp ? null : edge());
        u = v = leg ?? (hyp ? div(hyp, sqrt(int(2))) : s.guess(ONE, "cạnh góc vuông"));
      } else if (hyp && (u || v)) {
        const k = u ?? v!;
        const rest = sub(mul(hyp, hyp), mul(k, k));
        if (rest.n <= 0) throw new LabError("Cạnh huyền phải dài hơn cạnh góc vuông");
        if (u) v = sqrt(rest);
        else u = sqrt(rest);
      }
      u ??= s.guess(ONE, `$${names[right]}${names[p]}$ dài`);
      v ??= s.guess(int(3, 2), `$${names[right]}${names[q]}$ dài`);
      const d: Record<string, Val> = {
        [[right, p].sort().join()]: u,
        [[right, q].sort().join()]: v,
        [[p, q].sort().join()]: sqrt(add(mul(u, u), mul(v, v))),
      };
      return {
        pts: triangle(d["0,1"]!, d["1,2"]!, d["0,2"]!),
        what: `tam giác vuông${equal ? " cân" : ""} tại $${names[right]}$`,
        regular: false,
        right: [right, p, q],
      };
    }
    if (iso !== undefined && iso >= 0) {
      const [p, q] = [0, 1, 2].filter((i) => i !== iso) as [number, number];
      const leg = side(iso, p) ?? side(iso, q) ?? s.guess(int(3, 2), "cạnh bên của tam giác đáy");
      const foot = side(p, q) ?? s.guess(ONE, `$${names[p]}${names[q]}$ dài`);
      const d: Record<string, Val> = {
        [[iso, p].sort().join()]: leg,
        [[iso, q].sort().join()]: leg,
        [[p, q].sort().join()]: foot,
      };
      return {
        pts: triangle(d["0,1"]!, d["1,2"]!, d["0,2"]!),
        what: `tam giác cân tại $${names[iso]}$`,
        regular: false,
      };
    }
    const three = [side(0, 1), side(1, 2), side(0, 2)];
    const angle = angleAt(s, names);
    if (three.filter(Boolean).length === 2 && angle) {
      // two sides and the angle between them
      const [i, deg] = angle;
      const [p, q] = [0, 1, 2].filter((k) => k !== i) as [number, number];
      const u = side(i, p),
        v = side(i, q);
      if (u && v) {
        const w = sqrt(sub(add(mul(u, u), mul(v, v)), mul(mul(int(2), mul(u, v)), cosDeg(deg))));
        const d: Record<string, Val> = {
          [[i, p].sort().join()]: u,
          [[i, q].sort().join()]: v,
          [[p, q].sort().join()]: w,
        };
        return { pts: triangle(d["0,1"]!, d["1,2"]!, d["0,2"]!), what: "tam giác", regular: false };
      }
    }
    if (!s.has(/deu/) && three.some(Boolean)) {
      const [ab, bc, ca] = three.map(
        (v, i) =>
          v ??
          s.guess(three.find(Boolean)!, `$${names[[0, 1, 0][i]!]}${names[[1, 2, 2][i]!]}$ dài`),
      ) as [Val, Val, Val];
      return { pts: triangle(ab, bc, ca), what: "tam giác", regular: false };
    }
    const e = side(0, 1) ?? side(1, 2) ?? side(0, 2) ?? edge();
    if (!s.has(/deu/) && !e) {
      s.assumed.push("đáy là tam giác vẽ minh họa");
      return { pts: triangle(int(2), int(9, 5), int(5, 2)), what: "tam giác", regular: false };
    }
    if (!s.has(/deu/)) s.assumed.push("đáy là tam giác đều");
    const k = e ?? s.guess(ONE, "cạnh đáy");
    return { pts: triangle(k, k, k), what: "tam giác đều", regular: true };
  }
  if (n !== 4) throw new LabError("Tôi dựng được đáy có 3, 4 hoặc 6 đỉnh");

  if (s.has(/hinh chu nhat/) && !s.has(/hop chu nhat/)) {
    const p =
      side(0, 1) ??
      side(2, 3) ??
      s.after("chieu rong") ??
      s.guess(ONE, `$${names[0]}${names[1]}$ dài`);
    const q =
      side(1, 2) ??
      side(0, 3) ??
      s.after("chieu dai") ??
      s.guess(int(2), `$${names[1]}${names[2]}$ dài`);
    return { ...rect(p, q), what: "hình chữ nhật" };
  }
  if (s.has(/hinh thang/)) {
    const v = at(/hinh thang vuong(?: tai)? ([A-Z]\d?'*)(?: va|,)? ?([A-Z]\d?'*)/);
    if (v.length === 2) {
      const [i, j] = [...v].sort();
      if (i === 0 && j === 1) {
        // AB is the height, AD ∥ BC
        const h = side(0, 1) ?? s.guess(ONE, `$${names[0]}${names[1]}$ dài`);
        const bc = side(1, 2) ?? s.guess(h, `$${names[1]}${names[2]}$ dài`);
        const ad = side(0, 3) ?? s.guess(mul(int(2), bc), `$${names[0]}${names[3]}$ dài`);
        return {
          pts: [flat(ZERO, h), flat(ZERO, ZERO), flat(bc, ZERO), flat(ad, h)],
          what: `hình thang vuông tại $${names[0]}$ và $${names[1]}$`,
          regular: false,
          right: [0, 1, 3],
        };
      }
      if (i === 0 && j === 3) {
        // AD is the height, AB ∥ DC
        const h = side(0, 3) ?? s.guess(ONE, `$${names[0]}${names[3]}$ dài`);
        const cd = side(2, 3) ?? s.guess(h, `$${names[2]}${names[3]}$ dài`);
        const ab = side(0, 1) ?? s.guess(mul(int(2), cd), `$${names[0]}${names[1]}$ dài`);
        return {
          pts: [flat(ZERO, ZERO), flat(ZERO, neg(ab)), flat(h, neg(cd)), flat(h, ZERO)],
          what: `hình thang vuông tại $${names[0]}$ và $${names[3]}$`,
          regular: false,
          right: [0, 1, 3],
        };
      }
      throw new LabError("Hãy nói hình thang vuông tại A và B, hoặc tại A và D");
    }
    // AB ∥ CD unless AD ∥ BC is said; the longer side as the first of the two
    const other = s.has(new RegExp(`${names[0]}${names[3]}[^,]*(?:song song|day lon)`));
    s.assumed.push("đáy hình thang vẽ minh họa");
    const k = (side(0, other ? 3 : 1) ?? int(2)) as Val;
    const m = (side(other ? 1 : 2, other ? 2 : 3) ?? div(k, int(2))) as Val;
    const off = div(sub(k, m), int(2));
    const h = div(k, int(2));
    return other
      ? {
          pts: [flat(ZERO, h), flat(off, ZERO), flat(add(off, m), ZERO), flat(k, h)],
          what: "hình thang",
          regular: false,
        }
      : {
          // AB behind, CD in front would hide too much: AB in front, DC behind
          pts: [flat(ZERO, ZERO), flat(k, ZERO), flat(add(off, m), h), flat(off, h)],
          what: "hình thang",
          regular: false,
        };
  }
  if (s.has(/hinh thoi/)) {
    const e = side(0, 1) ?? side(1, 2) ?? edge() ?? s.guess(ONE, "cạnh đáy");
    const angle = angleAt(s, names);
    const [i, deg] = angle ?? [0, 60];
    if (!angle) s.assumed.push(`góc $${names[0]}$ của hình thoi bằng $60^\\circ$`);
    return { ...slanted(e, e, i % 2 ? 180 - deg : deg), what: "hình thoi" };
  }
  if (s.has(/binh hanh/) || (s.has(/hinh hop/) && !s.has(/chu nhat/))) {
    const p = side(0, 1) ?? side(2, 3) ?? null;
    const q = side(0, 3) ?? side(1, 2) ?? null;
    const angle = angleAt(s, names);
    if (!p || !q || !angle) s.assumed.push("đáy hình bình hành vẽ minh họa");
    return {
      ...slanted(
        p ?? int(3, 2),
        q ?? int(2),
        angle ? (angle[0] % 2 ? 180 - angle[1] : angle[1]) : 60,
      ),
      what: "hình bình hành",
    };
  }
  const e = side(0, 1) ?? side(1, 2) ?? side(2, 3) ?? side(0, 3) ?? edge();
  const square = s.has(/hinh vuong|tu giac deu|deu|lap phuong/);
  if (!square) {
    if (!e && !s.has(/chieu cao|cao|canh ben/)) {
      // S.ABCD with nothing said: a parallelogram, as the textbook's first pictures
      s.assumed.push("đáy là hình bình hành vẽ minh họa");
      return { ...slanted(int(3, 2), int(2), 60), what: "hình bình hành" };
    }
    s.assumed.push("đáy là hình vuông");
  }
  const k = e ?? s.guess(ONE, "cạnh đáy");
  return { ...rect(k, k), what: "hình vuông", regular: true };
}
/** "góc BAD bằng 60 độ", "góc A = 60 độ" → [corner, degrees] */
function angleAt(s: Said, names: string[]): [number, number] | null {
  for (const m of s.t.matchAll(/goc ((?:[A-Z]\d?'*){1,3}) ?=? ?(\d+(?:\.\d+)?)(?: do)?/g)) {
    const l = namesIn(m[1]!);
    const i = names.indexOf(l.length === 3 ? l[1]! : l[0]!);
    if (i >= 0 && l.every((x) => names.includes(x)) && l.length !== 2) return [i, Number(m[2])];
  }
  return null;
}
/** ABCD: A behind on the left, B in front of it, BC to the right. */
function rect(ab: Val, bc: Val): Base {
  return {
    pts: [flat(ZERO, ab), flat(ZERO, ZERO), flat(bc, ZERO), flat(bc, ab)],
    what: "",
    regular: false,
  };
}
/** a parallelogram with angle A = deg between AB and AD */
function slanted(ab: Val, ad: Val, deg: number): Base {
  // D is to the right of A; B goes down-left or down-right from A
  const bx = mul(ab, cosDeg(deg)),
    by = neg(mul(ab, sinDeg(deg)));
  return {
    pts: [flat(ZERO, ZERO), flat(bx, by), flat(add(bx, ad), by), flat(ad, ZERO)],
    what: "",
    regular: false,
  };
}

const lift = (p: Flat, z: Val = ZERO): P3 => p3(p[0], p[1], z);

/** Where the height comes down: in words, and the point. */
function footOf(
  s: Said,
  tip: string,
  names: string[],
  pts: P3[],
  regular: boolean,
): { p: P3; how: string; name?: string; at?: string } | null {
  const P = (n: string) => pts[names.indexOf(n)];
  // SA ⊥ (ABCD), "SA vuông góc với đáy"
  for (const m of s.t.matchAll(
    /((?:[A-Z]\d?'*){2}) (?:la duong cao|vuong goc(?: voi)?(?: mat phang| mat| mp)?(?: day| \(?([A-Z][A-Z0-9']*)\)?))/g,
  )) {
    const l = namesIn(m[1]!);
    const other = l.find((x) => x !== tip);
    if (l.includes(tip) && other && P(other) && (!m[2] || namesIn(m[2]).length > 2))
      return { p: P(other)!, how: `$${tip}${other}$ vuông góc với đáy`, at: other };
  }
  // two faces square to the base share the height
  const two = /\(?([A-Z][A-Z']+)\)? va (?:mat phang )?\(?([A-Z][A-Z']+)\)? cung vuong goc/.exec(
    s.t,
  );
  if (two) {
    const shared = namesIn(two[1]!).filter((x) => namesIn(two[2]!).includes(x) && x !== tip);
    if (shared.length === 1 && P(shared[0]!))
      return {
        p: P(shared[0]!)!,
        how: `$${tip}${shared[0]}$ vuông góc với đáy`,
        at: shared[0]!,
      };
  }
  // one upright face with equal sides: over the middle of its foot
  const one =
    /(?:mat ben|tam giac|mat phang|mat)? ?\(?([A-Z][A-Z']+)\)?(?: la)? tam giac (?:vuong )?(?:deu|can)[^.]*vuong goc/.exec(
      s.t,
    ) ?? /tam giac ([A-Z][A-Z']+) (?:vuong )?(?:deu|can)[^.]*vuong goc/.exec(s.t);
  if (one) {
    const l = namesIn(one[1]!).filter((x) => x !== tip);
    if (l.length === 2 && l.every((x) => P(x)))
      return {
        p: middle(P(l[0]!)!, P(l[1]!)!),
        how: `$(${tip}${l.join("")})$ vuông góc với đáy`,
        name: "H",
      };
  }
  const word = new RegExp(
    `hinh chieu(?: vuong goc)?(?: cua)? ${tip}(?: len| tren| xuong)?(?: mat phang| mat)?(?: day| \\(?[A-Z][A-Z']*\\)?)?(?: la| trung(?: voi)?) (.+?)(?:,|;| va |$)`,
  ).exec(s.t);
  if (word) {
    const w = word[1]!;
    const nm = /(?:trung diem|trong tam|tam|diem) ([A-Z]\d?)(?: |$)/.exec(w)?.[1];
    const mid = /trung diem(?: [A-Z]\d?)?(?: cua)?(?: canh| doan)? ((?:[A-Z]\d?'*){2})/.exec(w);
    if (mid) {
      const [a, b] = namesIn(mid[1]!);
      if (P(a!) && P(b!))
        return {
          p: middle(P(a!)!, P(b!)!),
          how: `hình chiếu là trung điểm $${a}${b}$`,
          name: nm ?? "H",
        };
    }
    if (/trong tam/.test(w)) {
      const l = namesIn(/tam giac ([A-Z][A-Z']+)/.exec(w)?.[1] ?? names.slice(0, 3).join(""));
      if (l.length === 3 && l.every((x) => P(x)))
        return {
          p: middle(...l.map((x) => P(x)!)),
          how: `hình chiếu là trọng tâm tam giác $${l.join("")}$`,
          name: nm ?? "G",
        };
    }
    if (/tam|giao diem/.test(w))
      return { p: middle(...pts), how: "hình chiếu là tâm của đáy", name: nm ?? "O" };
    const v = /(?:diem )?([A-Z]\d?'*)$/.exec(w)?.[1];
    if (v && P(v)) return { p: P(v)!, how: `$${tip}${v}$ vuông góc với đáy`, at: v };
  }
  return regular ? { p: middle(...pts), how: "", name: "O" } : null;
}

const footOnLine = (p: P3, a: P3, b: P3): P3 =>
  along(a, b, div(dot(minus(p, a), minus(b, a)), norm2(minus(b, a))));

/** The height over the foot, from whatever was said about lengths and angles. */
function heightOf(
  s: Said,
  tip: string,
  names: string[],
  pts: P3[],
  foot: { p: P3; at?: string },
  regular: boolean,
): Val {
  const direct =
    s.after("chieu cao", "duong cao", "cao") ?? (foot.at ? s.pair(tip, foot.at) : null);
  if (direct) return direct;
  const named = /((?:[A-Z]\d?){2}) (?:la duong cao)/.exec(s.t);
  if (named) {
    const [a, b] = namesIn(named[1]!);
    const v = s.pair(a!, b!);
    if (v) return v;
  }
  const from = (d2: Val, edge: Val) => {
    const h2 = sub(mul(edge, edge), d2);
    if (h2.n <= 1e-12) throw new LabError("Cạnh bên quá ngắn so với đáy, không dựng được hình");
    return sqrt(h2);
  };
  for (const [i, n] of names.entries()) {
    const e = s.pair(tip, n);
    if (e) return from(norm2(minus(pts[i]!, foot.p)), e);
  }
  const lateral =
    s.after("canh ben") ??
    (s.has(/tat ca (?:cac )?canh/) ? s.after("canh", "canh deu", "deu") : null);
  if (lateral) return from(norm2(minus(pts[0]!, foot.p)), lateral);
  // SO, SH given though O, H is not a corner
  for (const n of ["O", "H", "G", "I"]) {
    const e = names.includes(n) ? null : s.pair(tip, n);
    if (e) return e;
  }
  const isBase = (t: string) =>
    /day/.test(t) || (namesIn(t).length >= 3 && namesIn(t).every((x) => names.includes(x)));
  for (const m of s.t.matchAll(
    /goc (?:giua|tao boi) (.+?) va (.+?) ?(?:la |= ?| )(\d+(?:\.\d+)?)(?: do|$|,)/g,
  )) {
    const deg = Number(m[3]);
    const [x, y] = isBase(m[2]!) ? [m[1]!, m[2]!] : [m[2]!, m[1]!];
    if (!isBase(y) || !(deg > 0 && deg < 90)) continue;
    const h = tilt(x, deg);
    if (h) return h;
  }
  const lean =
    /(canh ben|mat ben|[A-Z][A-Z']+|\([A-Z][A-Z']+\))(?: [A-Z][A-Z']+)? (?:tao|hop) voi (?:mat )?(?:day|phang|\([A-Z']+\))[^,]*?(\d+)/.exec(
      s.t,
    );
  if (lean) {
    const h = tilt(lean[1]!, Number(lean[2]));
    if (h) return h;
  }
  function tilt(x: string, deg: number): Val | null {
    const l = namesIn(x.replace(/[a-z]+/g, " ")).filter((n) => n !== tip);
    const t = tanDeg(deg);
    if (/mat ben/.test(x) && !l.length && regular)
      return mul(t, norm(minus(footOnLine(foot.p, pts[0]!, pts[1]!), foot.p)));
    if (/canh ben/.test(x) && !l.length) return mul(t, norm(minus(pts[0]!, foot.p)));
    const at = l.map((n) => pts[names.indexOf(n)]);
    if (at.some((p) => !p)) return null;
    const d =
      at.length === 1
        ? norm(minus(at[0]!, foot.p))
        : at.length === 2
          ? norm(minus(footOnLine(foot.p, at[0]!, at[1]!), foot.p))
          : null;
    if (d && isZero(d)) throw new LabError("Góc này không quyết định được chiều cao của hình");
    return d && mul(t, d);
  }
  // an equal-sided upright face: its own height
  const up =
    /tam giac (vuong can|deu|can)[^.]*vuong goc|([A-Z]{3}) (?:la )?tam giac (vuong can|deu|can)/.exec(
      s.t,
    );
  if (up && foot.at === undefined && !regular) {
    const kind = up[1] ?? up[3];
    const near = pts.reduce(
      (m, p) => {
        const d = norm(minus(p, foot.p));
        return d.n < m.n ? d : m;
      },
      norm(minus(pts[0]!, foot.p)),
    );
    if (kind === "deu") return mul(near, sqrt(int(3)));
    if (kind === "vuong can") return near;
  }
  if (up && regular && /vuong goc/.test(s.t)) {
    const half = div(norm(minus(pts[1]!, pts[0]!)), int(2));
    return (up[1] ?? up[3]) === "deu" ? mul(half, sqrt(int(3))) : half;
  }
  const size = norm(minus(pts[1]!, pts[0]!));
  const nice = size.x && size.x.length === 1 && size.x[0]!.r === 1n ? size : ONE;
  return s.guess(mul(nice, int(3, 2)), "chiều cao");
}

const pyramid = (tip: string, base: string[]) => [
  base,
  ...base.map((b, i) => [tip, b, base[(i + 1) % base.length]!]),
];
const prism = (base: string[], top: string[]) => [
  base,
  ...base.map((b, i) => {
    const j = (i + 1) % base.length;
    return [b, base[j]!, top[j]!, top[i]!];
  }),
  top,
];
const record = (names: string[], pts: P3[]) =>
  Object.fromEntries(names.map((n, i) => [n, pts[i]!]));

/** Reads a command about a solid; null when it is about something else. */
export function readSolid(t: string): Built | null {
  const kind = /hinh chop cut|chop cut/.test(t)
    ? "frustum"
    : /hinh chop|khoi chop|chop (?:tu|tam|luc) giac/.test(t)
      ? "pyramid"
      : /tu dien/.test(t)
        ? "tetra"
        : /lap phuong/.test(t)
          ? "cube"
          : /hinh hop|khoi hop/.test(t)
            ? "box"
            : /lang tru/.test(t)
              ? "prism"
              : /non cut/.test(t)
                ? "cutcone"
                : /hinh non|khoi non/.test(t)
                  ? "cone"
                  : /hinh tru|khoi tru/.test(t)
                    ? "cylinder"
                    : /mat cau|hinh cau|khoi cau/.test(t)
                      ? "ball"
                      : null;
  if (!kind) return null;
  const s = new Said(t);
  const done = (b: Omit<Built, "unit" | "assumed" | "rights"> & { rights?: Built["rights"] }) => ({
    rights: [],
    ...b,
    unit: s.unit ?? ("" as const),
    assumed: s.assumed,
  });

  if (kind === "cone" || kind === "cylinder" || kind === "cutcone") {
    const across = s.after("duong kinh day", "duong kinh");
    const big = s.after("ban kinh day lon", "day lon", "ban kinh lon");
    const r =
      big ??
      (across ? div(across, int(2)) : s.after("ban kinh day", "ban kinh", "day")) ??
      s.guess(ONE, "bán kính đáy");
    const slant = s.after("duong sinh");
    const r2 =
      kind === "cylinder"
        ? r
        : kind === "cone"
          ? ZERO
          : (s.after("ban kinh day nho", "day nho", "ban kinh nho") ??
            s.guess(div(r, int(2)), "bán kính đáy nhỏ"));
    let h = s.after("chieu cao", "cao", "duong cao") ?? (kind === "cylinder" ? slant : null);
    if (!h && slant) {
      const d = sub(r, r2);
      const h2 = sub(mul(slant, slant), mul(d, d));
      if (h2.n <= 0) throw new LabError("Đường sinh phải dài hơn bán kính đáy");
      h = sqrt(h2);
    }
    h ??= s.guess(mul(r, int(2)), "chiều cao");
    const o = p3(ZERO, ZERO, ZERO);
    const up = p3(ZERO, ZERO, h);
    const [tip, foot] = kind === "cone" ? ["S", "O"] : ["O'", "O"];
    return done({
      body: {
        kind: "round",
        shape: kind === "cone" ? "nón" : kind === "cylinder" ? "trụ" : "nón cụt",
        o,
        r,
        r2,
        h,
      },
      points: {
        [tip!]: up,
        [foot!]: o,
        A: p3(neg(r), ZERO, ZERO),
        B: p3(r, ZERO, ZERO),
        ...(kind === "cone" ? {} : { "A'": p3(neg(r2), ZERO, h), "B'": p3(r2, ZERO, h) }),
      },
      dots: kind === "cone" ? ["O"] : ["O", "O'"],
      title: `${kind === "cone" ? "Hình nón" : kind === "cylinder" ? "Hình trụ" : "Hình nón cụt"}, $r=${tex(r, s.unit ?? "", 1)}$${kind === "cutcone" ? `, $r'=${tex(r2, s.unit ?? "", 1)}$` : ""}, $h=${tex(h, s.unit ?? "", 1)}$`,
    });
  }
  if (kind === "ball") {
    const across = s.after("duong kinh");
    const r = (across ? div(across, int(2)) : s.after("ban kinh")) ?? s.guess(ONE, "bán kính");
    const o = /tam ([A-Z]\d?)/.exec(t)?.[1] ?? "O";
    const c = p3(ZERO, ZERO, ZERO);
    return done({
      body: { kind: "ball", shape: "cầu", o: c, r, name: /\(([A-Z])\)/.exec(t)?.[1] ?? "S" },
      points: { [o]: c },
      dots: [o],
      title: `Mặt cầu tâm $${o}$, $R=${tex(r, s.unit ?? "", 1)}$`,
    });
  }

  if (kind === "pyramid") {
    const m =
      /chop(?: (?:tu|tam|luc) giac)?(?: deu)? ([A-Z]\d?)[. ]?((?:[A-Z]\d?){3,6})(?= |,|$)/.exec(
        t,
      ) ?? null;
    const n = /luc giac/.test(t)
      ? 6
      : /chop tam giac|day (?:la )?(?:mot )?tam giac|day [A-Z]{3} (?:la )?tam giac/.test(t)
        ? 3
        : 4;
    const tip = m?.[1] ?? "S";
    const names = m ? namesIn(m[2]!) : [..."ABCDEF".slice(0, n)];
    if (new Set([tip, ...names]).size !== names.length + 1)
      throw new LabError("Tên các đỉnh bị trùng, hãy nói lại tên hình chóp");
    const base = baseOf(s, names);
    const pts = base.pts.map((p) => lift(p));
    const said = footOf(s, tip, names, pts, false);
    const regular = base.regular && !said;
    let foot = said ?? footOf(s, tip, names, pts, base.regular);
    if (!foot) {
      // an ordinary picture: the top over the middle, a little to the back
      foot = { p: middle(...pts), how: "", name: "" };
      s.assumed.push(`$${tip}$ nằm thẳng trên tâm của đáy`);
    } else if (
      regular &&
      !/deu/.test(t.replace(/tam giac deu|luc giac deu/g, "")) &&
      !/tat ca/.test(t)
    )
      s.assumed.push("hình chóp đều");
    const h = heightOf(s, tip, names, pts, foot, regular);
    const top = plus(foot.p, p3(ZERO, ZERO, h));
    const footName =
      foot.name && !names.includes(foot.name) && foot.name !== tip ? foot.name : undefined;
    // the foot is drawn when the sentence is about it, or the pyramid is regular and asked so
    const show = footName && !regular ? { [footName]: foot.p } : {};
    const rights: Built["rights"] = foot.at
      ? [
          [
            foot.at,
            tip,
            names.find(
              (x) => x !== foot!.at && names.indexOf(x) !== -1 && neighbour(names, foot!.at!, x),
            )!,
          ],
        ]
      : footName && !regular
        ? [[footName, tip, names[0]!]]
        : [];
    if (base.right) rights.push(base.right.map((i) => names[i]!) as [string, string, string]);
    return done({
      body: { kind: "poly", shape: "chóp", faces: pyramid(tip, names), base: names, apex: tip },
      points: { ...record(names, pts), [tip]: top, ...show },
      dots: Object.keys(show),
      title: `Hình chóp $${tip}.${names.join("")}$, đáy ${base.what}${foot.how ? `, ${foot.how}` : ""}`,
      rights,
    });
  }
  if (kind === "tetra") {
    const m = /tu dien(?: deu| vuong)? ((?:[A-Z]\d?){4})(?= |,|$)/.exec(t);
    const names = m ? namesIn(m[1]!) : ["A", "B", "C", "D"];
    const [a, ...rest] = names as [string, string, string, string];
    if (/doi mot vuong goc|tu dien vuong/.test(t)) {
      const v = rest.map((x) => s.pair(a, x) ?? s.after("canh") ?? s.guess(ONE, `$${a}${x}$ dài`));
      return done({
        body: { kind: "poly", shape: "tứ diện", faces: pyramid(a, rest), base: rest, apex: a },
        points: {
          [a]: p3(ZERO, ZERO, ZERO),
          [rest[0]!]: p3(ZERO, ZERO, v[0]!),
          [rest[1]!]: p3(ZERO, neg(v[1]!), ZERO),
          [rest[2]!]: p3(v[2]!, ZERO, ZERO),
        },
        dots: [],
        title: `Tứ diện $${names.join("")}$ có $${a}${rest[0]}, ${a}${rest[1]}, ${a}${rest[2]}$ đôi một vuông góc`,
        rights: [
          [a, rest[0]!, rest[1]!],
          [a, rest[1]!, rest[2]!],
          [a, rest[0]!, rest[2]!],
        ],
      });
    }
    const all = /deu/.test(t.replace(/tam giac deu/g, ""));
    if (all) {
      const e = s.after("canh") ?? [...s.pairs.values()][0] ?? s.guess(ONE, "cạnh");
      const pts = triangle(e, e, e).map((p) => lift(p));
      const g = middle(...pts);
      const h = mul(e, sqrt(int(2, 3)));
      return done({
        body: { kind: "poly", shape: "tứ diện", faces: pyramid(a, rest), base: rest, apex: a },
        points: { ...record(rest, pts), [a]: plus(g, p3(ZERO, ZERO, h)) },
        dots: [],
        title: `Tứ diện đều $${names.join("")}$`,
      });
    }
    const base = s.pairs.size || /tam giac|canh/.test(t) ? baseOf(s, rest) : null;
    if (!base) s.assumed.push("tứ diện vẽ minh họa");
    const pts = (base?.pts ?? triangle(int(2), int(9, 5), int(5, 2))).map((p) => lift(p));
    const foot = footOf(s, a, rest, pts, !!base?.regular) ?? { p: middle(...pts), how: "" };
    const h = base ? heightOf(s, a, rest, pts, foot, false) : int(2);
    return done({
      body: { kind: "poly", shape: "tứ diện", faces: pyramid(a, rest), base: rest, apex: a },
      points: { ...record(rest, pts), [a]: plus(foot.p, p3(ZERO, ZERO, h)) },
      dots: [],
      title: `Tứ diện $${names.join("")}$${foot.how ? `, ${foot.how}` : ""}`,
      rights: foot.at ? [[foot.at, a, rest.find((x) => x !== foot.at)!]] : [],
    });
  }

  // prisms of every kind
  const m = /((?:[A-Z]\d?){3,6})[. ]?((?:[A-Z]\d?'? ?){3,6})(?= |,|$)/.exec(t);
  const first = m ? namesIn(m[1]!) : [];
  const second = m ? namesIn(m[2]!) : [];
  const n =
    first.length ||
    (kind === "cube" || kind === "box" || /tu giac/.test(t) ? 4 : /luc giac/.test(t) ? 6 : 3);
  const names = first.length ? first : [..."ABCDEF".slice(0, n)];
  const top =
    second.length === names.length && new Set([...names, ...second]).size === 2 * n
      ? second
      : names.map((x) => `${x}'`);
  const label = `$${names.join("")}.${top.join("")}$`;
  const body = (shape: "lăng trụ" | "hộp" | "lập phương" | "chóp cụt"): Body => ({
    kind: "poly",
    shape,
    faces: prism(names, top),
    base: names,
    top,
  });
  if ((kind === "cube" || kind === "box") && n !== 4)
    throw new LabError("Hình hộp có đáy 4 đỉnh, ví dụ ABCD.A'B'C'D'");
  if (kind === "cube") {
    const e =
      s.after("canh") ??
      [...s.pairs.values()][0] ??
      (s.after("duong cheo") ? div(s.after("duong cheo")!, sqrt(int(3))) : null) ??
      s.guess(ONE, "cạnh");
    const pts = rect(e, e).pts;
    return done({
      body: body("lập phương"),
      points: {
        ...record(
          names,
          pts.map((p) => lift(p)),
        ),
        ...record(
          top,
          pts.map((p) => lift(p, e)),
        ),
      },
      dots: [],
      title: `Hình lập phương ${label}`,
    });
  }
  if (kind === "box" && /chu nhat/.test(t)) {
    const three = new RegExp(
      `kich thuoc(?: la| lan luot la)?:? ${LEN}(?:,| x| va| nhan)? ${LEN}(?:,| x| va| nhan)? (?:va )?${LEN}`,
    ).exec(t);
    const k = three ? [1, 2, 3].map((i) => s.length(three[i]!)) : null;
    const p =
      k?.[0] ??
      s.pair(names[0]!, names[1]!) ??
      s.after("chieu rong", "rong") ??
      s.guess(ONE, `$${names[0]}${names[1]}$ dài`);
    const q =
      k?.[1] ??
      s.pair(names[0]!, names[3]!) ??
      s.pair(names[1]!, names[2]!) ??
      s.after("chieu dai", "dai") ??
      s.guess(int(2), `$${names[0]}${names[3]}$ dài`);
    const h =
      k?.[2] ??
      s.pair(names[0]!, top[0]!) ??
      s.after("chieu cao", "cao", "canh ben") ??
      s.guess(int(3, 2), `$${names[0]}${top[0]}$ dài`);
    const pts = rect(p, q).pts;
    return done({
      body: body("hộp"),
      points: {
        ...record(
          names,
          pts.map((x) => lift(x)),
        ),
        ...record(
          top,
          pts.map((x) => lift(x, h)),
        ),
      },
      dots: [],
      title: `Hình hộp chữ nhật ${label}`,
    });
  }
  if (kind === "frustum") {
    const big =
      s.after("canh day lon", "day lon") ??
      s.pair(names[0]!, names[1]!) ??
      s.guess(int(2), "cạnh đáy lớn");
    const small =
      s.after("canh day nho", "day nho") ??
      s.pair(top[0]!, top[1]!) ??
      s.guess(div(big, int(2)), "cạnh đáy nhỏ");
    if (small.n >= big.n) throw new LabError("Đáy nhỏ phải nhỏ hơn đáy lớn");
    const one: Said = new Said("");
    one.unit = s.unit;
    const shape = (e: Val) => {
      const f =
        n === 3
          ? triangle(e, e, e)
          : n === 4
            ? rect(e, e).pts
            : [150, 210, 270, 330, 30, 90].map((d) => flat(mul(e, cosDeg(d)), mul(e, sinDeg(d))));
      const c = middle(...f.map((p) => lift(p)));
      return f.map((p) => minus(lift(p), c));
    };
    const [lo, hi] = [shape(big), shape(small)];
    let h = s.after("chieu cao", "cao");
    const e = s.after("canh ben") ?? s.pair(names[0]!, top[0]!);
    if (!h && e) {
      const h2 = sub(mul(e, e), norm2(minus(lo[0]!, hi[0]!)));
      if (h2.n <= 0) throw new LabError("Cạnh bên quá ngắn so với hai đáy");
      h = sqrt(h2);
    }
    h ??= s.guess(big, "chiều cao");
    return done({
      body: body("chóp cụt"),
      points: {
        ...record(names, lo),
        ...record(
          top,
          hi.map((p) => plus(p, p3(ZERO, ZERO, h!))),
        ),
      },
      dots: [],
      title: `Hình chóp cụt đều ${label}`,
    });
  }
  // lăng trụ, hình hộp
  const base = baseOf(s, names);
  const pts = base.pts.map((p) => lift(p));
  const upright = /dung|lang tru (?:tam giac |tu giac |luc giac )?deu/.test(t);
  const foot = upright ? null : footOf(s, top[0]!, names, pts, false);
  let move: P3;
  if (foot) {
    const e = s.pair(names[0]!, top[0]!) ?? s.after("canh ben");
    const d = minus(foot.p, pts[0]!);
    let h = s.after("chieu cao", "cao");
    if (!h && e) {
      const h2 = sub(mul(e, e), norm2(d));
      if (h2.n <= 0) throw new LabError("Cạnh bên quá ngắn, không dựng được lăng trụ");
      h = sqrt(h2);
    }
    if (!h)
      h = heightOf(
        s,
        top[0]!,
        names,
        pts,
        { p: foot.p, ...(foot.at ? { at: foot.at } : {}) },
        false,
      );
    move = plus(d, p3(ZERO, ZERO, h));
  } else {
    const h =
      names.map((x, i) => s.pair(x, top[i]!)).find(Boolean) ??
      s.after("canh ben", "chieu cao", "cao") ??
      s.guess(int(3, 2), "chiều cao");
    const slant = kind === "box" && !/dung/.test(t);
    if (slant) s.assumed.push("hình hộp xiên vẽ minh họa");
    else if (!upright) s.assumed.push("lăng trụ đứng");
    move = slant ? p3(div(h, int(4)), div(h, int(5)), h) : p3(ZERO, ZERO, h);
  }
  const shown = foot?.name && !names.includes(foot.name) ? { [foot.name]: foot.p } : {};
  return done({
    body: body(kind === "box" ? "hộp" : "lăng trụ"),
    points: {
      ...record(names, pts),
      ...record(
        top,
        pts.map((p) => plus(p, move)),
      ),
      ...shown,
    },
    dots: Object.keys(shown),
    title: `Hình ${kind === "box" ? "hộp" : foot || (kind === "prism" && false) ? "lăng trụ" : "lăng trụ đứng"} ${label}, đáy ${base.what}${foot?.how ? `, ${foot.how}` : ""}`,
    rights: base.right ? [base.right.map((i) => names[i]!) as [string, string, string]] : [],
  });
}
function neighbour(names: string[], a: string, b: string) {
  const d = Math.abs(names.indexOf(a) - names.indexOf(b));
  return d === 1 || d === names.length - 1;
}
export { footOnLine, cross as crossOf };
export { times };
