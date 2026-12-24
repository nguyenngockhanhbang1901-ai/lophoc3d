// Exact numbers of the pocket calculator: sums of fractions times √r times a power of π. A value
// always carries its decimal too; the exact part is null as soon as it cannot be told this way.
export interface Term {
  n: bigint;
  d: bigint;
  /** square-free, under the root */
  r: bigint;
  /** power of π */
  p: number;
}
export type Ex = Term[];
export interface Val {
  n: number;
  x: Ex | null;
  /** a complex number: n, x are its real part (value.ts) */
  im?: Val;
  /** a matrix, or a vector as one row */
  m?: Val[][];
  vec?: boolean;
  /** what Verify says */
  t?: boolean;
  /** two answers at once: Pol, Rec, ÷R */
  pair?: [string, Val][];
}

const size = (a: bigint) => (a < 0n ? -a : a);
export function gcd(a: bigint, b: bigint): bigint {
  [a, b] = [size(a), size(b)];
  while (b) [a, b] = [b, a % b];
  return a;
}
const HUGE = 10n ** 40n;
function tidy(list: Term[]): Ex | null {
  const by = new Map<string, Term>();
  for (const t of list) {
    if (!t.n) continue;
    const key = `${t.r}|${t.p}`;
    const had = by.get(key);
    const [n, d] = had ? [had.n * t.d + t.n * had.d, had.d * t.d] : [t.n, t.d];
    const g = gcd(n, d) || 1n;
    const s = d < 0n ? -1n : 1n;
    by.set(key, { ...t, n: (s * n) / g, d: (s * d) / g });
  }
  const out = [...by.values()].filter((t) => t.n);
  if (out.length > 8 || out.some((t) => size(t.n) > HUGE || t.d > HUGE)) return null;
  // the number first, then roots, as one writes it
  return out.sort((a, b) => a.p - b.p || (a.r < b.r ? -1 : 1));
}
export const frac = (n: bigint | number, d: bigint | number = 1n): Ex =>
  tidy([{ n: BigInt(n), d: BigInt(d), r: 1n, p: 0 }]) ?? [];
export const isRational = (x: Ex) =>
  x.length === 0 || (x.length === 1 && x[0]!.r === 1n && !x[0]!.p);
export const toNum = (x: Ex) =>
  x.reduce((s, t) => {
    // big numbers divided first, or both would be infinite
    const q =
      size(t.n) < 10n ** 300n && t.d < 10n ** 300n
        ? Number(t.n) / Number(t.d)
        : Number((t.n * 10n ** 20n) / t.d) / 1e20;
    return s + q * (t.r === 1n ? 1 : Math.sqrt(Number(t.r))) * (t.p ? Math.PI ** t.p : 1);
  }, 0);

const addX = (a: Ex, b: Ex) => tidy([...a, ...b]);
const mulX = (a: Ex, b: Ex): Ex | null => {
  if (a.length * b.length > 32) return null;
  return tidy(
    a.flatMap((s) =>
      b.map((t) => {
        const g = gcd(s.r, t.r);
        return { n: s.n * t.n * g, d: s.d * t.d, r: (s.r / g) * (t.r / g), p: s.p + t.p };
      }),
    ),
  );
};
function invX(a: Ex): Ex | null {
  if (a.length === 1) {
    const t = a[0]!;
    return tidy([{ n: t.d, d: t.n * t.r, r: t.r, p: -t.p }]);
  }
  // (u + v√r): multiplied by u − v√r
  if (a.length === 2 && a[0]!.p === a[1]!.p) {
    const other = [a[0]!, { ...a[1]!, n: -a[1]!.n }];
    const below = mulX(a, other);
    if (!below || below.length !== 1) return null;
    const i = invX(below);
    return i && mulX(other, i);
  }
  return null;
}
/** The largest square in a number: a = s²·r. */
export function squarePart(a: bigint): [bigint, bigint] | null {
  if (a > 10n ** 15n) {
    const s = BigInt(Math.round(Math.sqrt(Number(a))));
    return s * s === a ? [s, 1n] : null;
  }
  let v = Number(a);
  let s = 1;
  for (let i = 2; i * i <= v && i < 40000; i++)
    while (v % (i * i) === 0) [v, s] = [v / (i * i), s * i];
  const q = Math.round(Math.sqrt(v));
  if (q * q === v) return [BigInt(s) * BigInt(q), 1n];
  return [BigInt(s), BigInt(v)];
}
function sqrtX(a: Ex): Ex | null {
  if (!a.length) return [];
  const t = a[0]!;
  if (a.length === 1 && t.r === 1n && t.p % 2 === 0 && t.n > 0n) {
    const s = squarePart(t.n * t.d);
    return s && tidy([{ n: s[0], d: t.d, r: s[1], p: t.p / 2 }]);
  }
  // √(a + b√c) = √u + √v where it comes out even, such as √(4+2√3) = 1+√3
  if (a.length === 2 && t.r === 1n && !t.p && !a[1]!.p && t.n > 0n) {
    const b = a[1]!;
    const inner = addX(mulX([t], [t])!, mulX([{ ...b, n: -b.n }], [b])!);
    if (!inner || !isRational(inner) || (inner[0]?.n ?? 0n) < 0n) return null;
    const m = sqrtX(inner);
    if (!m || !isRational(m)) return null;
    const half = frac(1, 2);
    const u = sqrtX(mulX(addX([t], m)!, half)!);
    const w = sqrtX(mulX(addX([t], mulX(m, frac(-1))!)!, half)!);
    return u && w && addX(u, b.n < 0n ? mulX(w, frac(-1))! : w);
  }
  return null;
}
/** n-th root of a fraction when it is a fraction again. */
function rootX(a: Ex, k: number): Ex | null {
  if (!isRational(a)) return null;
  if (!a.length) return [];
  const one = (v: bigint) => {
    const g = BigInt(Math.round(Math.pow(Number(size(v)), 1 / k)));
    return g ** BigInt(k) === size(v) ? (v < 0n ? -g : g) : null;
  };
  if (a[0]!.n < 0n && k % 2 === 0) return null;
  const [n, d] = [one(a[0]!.n), one(a[0]!.d)];
  return n !== null && d !== null ? frac(n, d) : null;
}

export class CalcError extends Error {}
export const mathError = () => new CalcError("Math ERROR");
export const syntaxError = () => new CalcError("Syntax ERROR");
export function made(n: number, x: Ex | null): Val {
  const v = x ? toNum(x) : n;
  if (!Number.isFinite(v) || Math.abs(v) >= 1e100) throw mathError();
  return { n: v, x };
}
export const int = (n: number | bigint, d: number | bigint = 1) => made(0, frac(n, d));
export const PI: Val = { n: Math.PI, x: [{ n: 1n, d: 1n, r: 1n, p: 1 }] };
/** A decimal that is a short fraction, said as one: 0.3333… → 1/3. */
export function snap(n: number, tol = 1e-12, most = 120): Val {
  if (!Number.isFinite(n) || Math.abs(n) >= 1e100) throw mathError();
  for (let d = 1; d <= most; d++) {
    const k = Math.round(n * d);
    if (Math.abs(k) < 1e9 && Math.abs(n * d - k) <= tol * Math.max(1, Math.abs(k)))
      return int(k, d);
  }
  return { n, x: null };
}
export const add = (a: Val, b: Val): Val => {
  const n = a.n + b.n;
  // what is left of two equal numbers is only noise
  const noise = Math.abs(n) < 4e-15 * Math.max(Math.abs(a.n), Math.abs(b.n));
  return made(noise ? 0 : n, a.x && b.x && addX(a.x, b.x));
};
export const neg = (a: Val): Val => made(-a.n, a.x && mulX(a.x, frac(-1)));
export const sub = (a: Val, b: Val) => add(a, neg(b));
export const mul = (a: Val, b: Val): Val => made(a.n * b.n, a.x && b.x && mulX(a.x, b.x));
export const isZero = (a: Val) => (a.x ? a.x.length === 0 : Math.abs(a.n) < 1e-13);
export function div(a: Val, b: Val): Val {
  if (b.x ? !b.x.length : b.n === 0) throw mathError();
  const i = b.x && invX(b.x);
  return made(a.n / b.n, a.x && i && mulX(a.x, i));
}
export function sqrt(a: Val): Val {
  if (a.n < 0) throw mathError();
  return made(Math.sqrt(a.n), a.x && sqrtX(a.x));
}
export function root(a: Val, k: Val): Val {
  const n = k.n;
  if (!n) throw mathError();
  if (n === 2) return sqrt(a);
  const odd = Number.isInteger(n) && Math.abs(n % 2) === 1;
  if (a.n < 0 && !odd) throw mathError();
  const v = Math.sign(a.n) * Math.pow(Math.abs(a.n), 1 / n);
  return made(v, a.x && Number.isInteger(n) && n > 0 && n < 100 ? rootX(a.x, n) : null);
}
export function pow(a: Val, b: Val): Val {
  const e = b.n;
  if (a.n === 0 && e <= 0) throw mathError();
  if (Number.isInteger(e) && Math.abs(e) <= 400) {
    let x: Ex | null = a.x ? frac(1) : null;
    for (let i = 0; x && a.x && i < Math.abs(e); i++) x = mulX(x, a.x);
    if (x && e < 0) x = invX(x);
    return made(Math.pow(a.n, e), x);
  }
  const t = b.x && isRational(b.x) ? b.x[0] : undefined;
  if (t && t.d < 100n && size(t.n) < 100n) {
    // 8^(2/3), (−8)^(1/3)
    return pow(root(a, int(t.d)), int(t.n));
  }
  if (a.n < 0) throw mathError();
  const v = Math.pow(a.n, e);
  return snap(v);
}
export const whole = (v: Val): number | null =>
  Math.abs(v.n - Math.round(v.n)) < 1e-10 ? Math.round(v.n) : null;

export const abs = (v: Val) => (v.n < 0 ? neg(v) : v);
