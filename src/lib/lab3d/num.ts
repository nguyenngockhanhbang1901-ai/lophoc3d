// Numbers of "Dựng hình 3D" (pure): exact values (fractions and roots, from the site's calculator),
// points and vectors made of them, how they are read from a command and written as TeX. A figure
// may be sized in units of a ("cạnh đáy a"): then every length is a multiple of a.
import {
  add,
  abs,
  div,
  int,
  isZero as isNought,
  mul,
  neg,
  PI,
  pow,
  snap,
  sqrt,
  sub,
  type Val,
} from "@/lib/calc/exact";

export { add, abs, div, int, mul, neg, PI, pow, sqrt, sub };
export type { Val };
export class LabError extends Error {}

export const ZERO = int(0);
export const ONE = int(1);
/** Zero: said exactly, or only noise for a value known as a decimal. */
export const isZero = (v: Val) => (v.x ? isNought(v) : Math.abs(v.n) < 1e-9);
export const same = (a: Val, b: Val) => isZero(sub(a, b));

export type P3 = readonly [Val, Val, Val];
export type N3 = readonly [number, number, number];
export const p3 = (x: Val, y: Val, z: Val): P3 => [x, y, z];
export const ints = (x: number, y: number, z: number): P3 => [snap(x), snap(y), snap(z)];
export const num3 = (p: P3): N3 => [p[0].n, p[1].n, p[2].n];
export const plus = (a: P3, b: P3): P3 => [add(a[0], b[0]), add(a[1], b[1]), add(a[2], b[2])];
export const minus = (a: P3, b: P3): P3 => [sub(a[0], b[0]), sub(a[1], b[1]), sub(a[2], b[2])];
export const times = (a: P3, k: Val): P3 => [mul(a[0], k), mul(a[1], k), mul(a[2], k)];
export const dot = (a: P3, b: P3): Val =>
  add(add(mul(a[0], b[0]), mul(a[1], b[1])), mul(a[2], b[2]));
export const cross = (a: P3, b: P3): P3 => [
  sub(mul(a[1], b[2]), mul(a[2], b[1])),
  sub(mul(a[2], b[0]), mul(a[0], b[2])),
  sub(mul(a[0], b[1]), mul(a[1], b[0])),
];
export const norm2 = (a: P3) => dot(a, a);
export const norm = (a: P3) => sqrt(norm2(a));
export const along = (a: P3, b: P3, t: Val): P3 => plus(a, times(minus(b, a), t));
export const middle = (...ps: P3[]): P3 =>
  times(ps.reduce(plus, [ZERO, ZERO, ZERO] as P3), int(1, ps.length));
export const isNull = (v: P3) => v.every(isZero);
export const samePoint = (a: P3, b: P3) => isNull(minus(a, b));
export const parallel = (u: P3, v: P3) => isNull(cross(u, v));

// ── reading ──

/** A polynomial by its monomials: "" = the number, "a", "x", "xx", "xy"… */
export type Poly = Map<string, Val>;
const cleaned = (p: Poly): Poly => new Map([...p].filter(([, v]) => !isZero(v)));
const addP = (a: Poly, b: Poly, k: Val = ONE): Poly => {
  const out = new Map(a);
  for (const [m, v] of b) out.set(m, add(out.get(m) ?? ZERO, mul(v, k)));
  return cleaned(out);
};
const mulP = (a: Poly, b: Poly): Poly => {
  let out: Poly = new Map();
  for (const [m, v] of a)
    for (const [n, w] of b) out = addP(out, new Map([[[...(m + n)].sort().join(""), mul(v, w)]]));
  return out;
};
const constant = (p: Poly): Val | null =>
  p.size === 0 ? ZERO : p.size === 1 && p.has("") ? p.get("")! : null;

/** 2x − y + √3/2, (x−1)² + 4, a√3/2 … Letters are unknowns; null when it is not a formula. */
export function readPoly(text: string): Poly | null {
  const s = text
    .replace(/\s+/g, "")
    .replace(/[−–]/g, "-")
    .replace(/[·×*]/g, "*")
    .replace(/:/g, "/")
    .replace(/²/g, "^2")
    .replace(/(\d),(\d)/g, "$1.$2");
  if (!s || s.length > 200) return null;
  let i = 0;
  const fail = () => {
    throw new LabError("formula");
  };
  function sum(): Poly {
    let out: Poly = new Map();
    let sign = ONE;
    if (s[i] === "-" || s[i] === "+") sign = s[i++] === "-" ? int(-1) : ONE;
    out = addP(out, product(), sign);
    while (s[i] === "+" || s[i] === "-") {
      const k = s[i++] === "-" ? int(-1) : ONE;
      out = addP(out, product(), k);
    }
    return out;
  }
  function product(): Poly {
    let out = power();
    for (;;) {
      const ch = s[i];
      if (ch === "*") {
        i++;
        out = mulP(out, power());
      } else if (ch === "/") {
        i++;
        const by = constant(power());
        if (!by || isZero(by)) return fail();
        out = mulP(out, new Map([["", div(ONE, by)]]));
      } else if (ch && /[0-9.a-z√(]/.test(ch)) out = mulP(out, power());
      else return out;
    }
  }
  function power(): Poly {
    const base = atom();
    if (s[i] !== "^") return base;
    i++;
    const e = Number(s[i++]);
    if (e !== 2 && e !== 3) return fail();
    return e === 2 ? mulP(base, base) : mulP(mulP(base, base), base);
  }
  function atom(): Poly {
    const ch = s[i];
    if (ch === "(") {
      i++;
      const v = sum();
      if (s[i++] !== ")") return fail();
      return v;
    }
    if (ch === "√") {
      i++;
      const v = constant(s[i] === "-" ? fail() : atom());
      if (!v || v.n < 0) return fail();
      return cleaned(new Map([["", sqrt(v)]]));
    }
    const m = /^\d+(?:\.\d+)?/.exec(s.slice(i));
    if (m) {
      i += m[0].length;
      const [w, f = ""] = m[0].split(".");
      return cleaned(new Map([["", int(BigInt(w! + f), 10n ** BigInt(f.length))]]));
    }
    if (ch && /[a-z]/.test(ch)) {
      i++;
      return new Map([[ch, ONE]]);
    }
    return fail();
  }
  try {
    const v = sum();
    return i === s.length ? v : null;
  } catch {
    return null;
  }
}

/** A number: 3/4, √2, 1,5 … */
export function readNumber(text: string): Val | null {
  const p = readPoly(text);
  return p && constant(p);
}
export type Len = { v: Val; unit: "" | "a" };
/** A length: 2, √3, a, 2a, a√3/2. */
export function readLength(text: string): Len | null {
  const p = readPoly(text);
  if (!p || p.size !== 1) return null;
  const [m, v] = [...p][0]!;
  return (m === "" || m === "a") && v.n > 0 ? { v, unit: m } : null;
}

// ── writing ──

const decimals = (n: number, digits = 2) => {
  const t = n.toFixed(digits).replace(/\.?0+$/, "");
  return (t === "-0" ? "0" : t).replace(".", "{,}");
};
/** Whether it is known exactly. */
export const isExact = (v: Val) => v.x !== null;
/** a, a², a³ after a number that is measured in a. */
const letter = (unit: string, power: number) =>
  unit && power ? (power === 1 ? unit : `${unit}^${power}`) : "";

/** The value as TeX, with its unit (power 2 for areas, 3 for volumes, 0 for plain numbers). */
export function tex(v: Val, unit = "", power = 0): string {
  const u = letter(unit, power);
  if (!v.x) return `${decimals(v.n)}${u}`;
  if (!v.x.length) return "0";
  const abs = (b: bigint) => (b < 0n ? -b : b);
  const den = v.x.reduce((d, t) => (d * t.d) / gcd(d, t.d), 1n);
  const terms = v.x.map((t) => {
    const n = (abs(t.n) * den) / t.d;
    const rest = `${t.p ? (t.p === 1 ? "\\pi " : `\\pi^${t.p}`) : ""}`;
    const root = t.r === 1n ? "" : `\\sqrt{${t.r}}`;
    return { minus: t.n < 0n, n, rest, root };
  });
  const bare = (t: (typeof terms)[number], tail = "") => {
    const letters = `${t.rest}${tail}${t.root}`;
    return `${t.n === 1n && letters ? "" : t.n}${letters}`;
  };
  if (terms.length === 1) {
    const t = terms[0]!;
    const top = bare(t, u);
    return `${t.minus ? "-" : ""}${den === 1n ? top : `\\dfrac{${top}}{${den}}`}`;
  }
  const sum = terms.map((t, i) => `${t.minus ? "-" : i ? "+" : ""}${bare(t)}`).join("");
  const top = u ? `${u}(${sum})` : sum;
  return den === 1n ? top : `\\dfrac{${top}}{${den}}`;
}
function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a || 1n;
}
/** "= √2/6" or "≈ 0,24": whichever is true. */
export const equals = (v: Val, unit = "", power = 0) =>
  `${isExact(v) ? "=" : "\\approx"} ${tex(v, unit, power)}`;
/** The decimal of an exact value that is not a short number itself, to go beside it. */
export const near = (v: Val) =>
  v.x && v.x.some((t) => t.r !== 1n || t.p || t.d > 100n) ? decimals(v.n) : "";

export const tuple = (p: P3) => `(${p.map((v) => tex(v)).join(";\\,")})`;
/** S, A', G₁, d1 → TeX */
export const nameTex = (n: string) => n.replace(/(\d+)/g, "_{$1}").replace(/^Δ/, "\\Delta ");

const TABLE: [number, Val][] = [
  [0, ZERO],
  [30, int(1, 2)],
  [45, div(sqrt(int(2)), int(2))],
  [60, div(sqrt(int(3)), int(2))],
  [90, ONE],
];
/** sin of whole angles: exact for the well-known ones. */
export function sinDeg(deg: number): Val {
  const d = ((deg % 360) + 360) % 360;
  if (d > 180) return neg(sinDeg(d - 180));
  const e = d > 90 ? 180 - d : d;
  return TABLE.find(([k]) => k === e)?.[1] ?? { n: Math.sin((e * Math.PI) / 180), x: null };
}
export const cosDeg = (deg: number) => sinDeg(90 - deg);
export const tanDeg = (deg: number) => div(sinDeg(deg), cosDeg(deg));

/** An angle of 0–180° told by its cosine. */
export function angleOf(cos: Val): { deg: number; exact: boolean } {
  const deg = (Math.acos(Math.max(-1, Math.min(1, cos.n))) * 180) / Math.PI;
  const whole = Math.round(deg);
  const exact = Math.abs(deg - whole) < 1e-7 && whole % 15 === 0;
  return { deg: exact ? whole : deg, exact };
}
export const degTex = (a: { deg: number; exact: boolean }) =>
  a.exact ? `= ${a.deg}^\\circ` : `\\approx ${decimals(a.deg)}^\\circ`;

/** A direction with small whole numbers when it has them: (½; ½; 0) → (1; 1; 0). */
export function neat(v: P3): P3 {
  const xs = v.map((c) => c.x);
  // all of the form q·√r with the same r
  const roots = new Set(xs.flatMap((x) => (x ?? []).map((t) => `${t.r}|${t.p}`)));
  if (xs.some((x) => !x || x.length > 1) || roots.size !== 1) return v;
  const terms = xs.map((x) => x![0]);
  const den = terms.reduce((d, t) => (t ? (d * t.d) / gcd(d, t.d) : d), 1n);
  const whole = terms.map((t) => (t ? (t.n * den) / t.d : 0n));
  const g = whole.reduce((d, n) => gcd(d, n), 0n) || 1n;
  const first = whole.find((n) => n !== 0n)!;
  const s = first < 0n ? -1n : 1n;
  return whole.map((n) => int((s * n) / g)) as unknown as P3;
}
