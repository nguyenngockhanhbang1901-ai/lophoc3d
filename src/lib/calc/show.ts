// How a value is told on the screen.
import { isRational, made, type Ex, type Val } from "./exact";
import { angle, c, shape, signs, type Row, type Unit } from "./expr";
import { argument, gAbs } from "./value";

export type Form =
  "std" | "dec" | "rec" | "mixed" | "improper" | "factor" | "dms" | "eng" | "polar" | "rect";
/** what SETUP decides about numbers */
export interface Fmt {
  /** Fix n, Sci n, Norm 1, Norm 2 */
  num: { k: "fix" | "sci" | "norm"; n: number };
  mixed: boolean;
  /** k, M, m, μ after the number */
  eng: boolean;
  sep: boolean;
  polar: boolean;
  unit: Unit;
  /** ENG and ← pressed again: steps of 10³ */
  step: number;
}
export const FMT: Fmt = {
  num: { k: "norm", n: 1 },
  mixed: false,
  eng: false,
  sep: false,
  polar: false,
  unit: "d",
  step: 0,
};
const word = (t: string): Row => [...t].map((v) => c(v === "-" ? "neg" : v));

const tens = (m: string, e: number): Row => [
  ...word(m),
  c("×"),
  ...signs("10"),
  shape("pow", word(`${e}`)),
];
const LETTER: Record<number, string> = {
  18: "E",
  15: "P",
  12: "T",
  9: "G",
  6: "M",
  3: "k",
  [-3]: "m",
  [-6]: "μ",
  [-9]: "n",
  [-12]: "p",
  [-15]: "f",
};
/** 1234567 → 1 234 567 */
const grouped = (t: string) =>
  t.replace(/^(-?\d+)/, (d) => d.replace(/\B(?=(\d{3})+$)/g, "\u2009"));
/** Ten digits; very small and very large with a power of ten. */
export function decimal(n: number, f: Fmt = FMT): Row {
  const { k, n: digits } = f.num;
  const plain = (t: string) => word(f.sep ? grouped(t) : t);
  if (f.eng && n) {
    const e = Math.floor(Math.log10(Math.abs(Number(n.toPrecision(10)))) / 3) * 3;
    if (LETTER[e]) return [...plain(String(Number((n / 10 ** e).toPrecision(10)))), c(LETTER[e]!)];
  }
  if (k === "sci") {
    const [m, e] = n.toExponential((digits || 10) - 1).split("e") as [string, string];
    return tens(m, Number(e));
  }
  if (k === "fix" && Math.abs(n) < 1e10) return plain(n.toFixed(digits));
  if (n === 0) return word("0");
  const v = Math.abs(n);
  const s = Number(n.toPrecision(10));
  if (Math.abs(s) >= 1e10 || v < (digits === 2 ? 1e-9 : 1e-2)) {
    const [m, e] = s.toExponential().split("e") as [string, string];
    return tens(m, Number(e));
  }
  // 0.00000012 and not 1.2e-7
  return plain(/e/.test(String(s)) ? s.toFixed(18).replace(/0+$/, "") : String(s));
}
/** 1/3 = 0,(3); null when there is no such part or it is too long. */
export function recurring(x: Ex): Row | null {
  if (!isRational(x) || !x.length) return null;
  const { n, d } = x[0]!;
  const a = n < 0n ? -n : n;
  let r = a % d;
  const seen = new Map<bigint, number>();
  let out = "";
  while (r && !seen.has(r) && out.length < 60) {
    seen.set(r, out.length);
    r *= 10n;
    out += `${r / d}`;
    r %= d;
  }
  if (!r || out.length >= 60) return null;
  const from = seen.get(r)!;
  const w = `${a / d}`;
  if (w.length + out.length > 30) return null;
  return [
    ...(n < 0n ? [c("neg")] : []),
    ...word(`${w}.${out.slice(0, from)}`),
    shape("rec", word(out.slice(from))),
  ];
}
/** Fraction, root, multiple of π; null when it is too long for the screen. */
export function exactRow(x: Ex, mixed = false): Row | null {
  if (!x.length) return word("0");
  const abs = (a: bigint) => (a < 0n ? -a : a);
  if (isRational(x)) {
    const { n, d } = x[0]!;
    const long = `${abs(n)}`.length + (d === 1n ? 0 : `${d}`.length + 1);
    if (long > 10) return null;
    if (d === 1n) return word(`${n}`);
    const minus: Row = n < 0n ? [c("neg")] : [];
    const a = abs(n);
    if (mixed && a > d)
      return [...minus, shape("mixed", word(`${a / d}`), word(`${a % d}`), word(`${d}`))];
    return [...minus, shape("frac", word(`${a}`), word(`${d}`))];
  }
  if (x.length > 2 || x.some((t) => t.p !== x[0]!.p || t.p < 0 || t.p > 3)) return null;
  if (x.some((t) => t.d > 999n || abs(t.n) > 9999n || t.r > 9999n)) return null;
  const D = x.reduce((m, t) => {
    let [a, b] = [m, t.d];
    while (b) [a, b] = [b, a % b];
    return (m / a) * t.d;
  }, 1n);
  const p = x[0]!.p;
  const pi: Row = p ? [c("π"), ...(p > 1 ? [shape("pow", word(`${p}`))] : [])] : [];
  const minus = x.length === 1 && x[0]!.n < 0n;
  const top = x.flatMap((t, i): Row => {
    const k = (t.n * D) / t.d;
    const a = abs(k);
    const lead: Row = i ? [c(k < 0n ? "-" : "+")] : k < 0n && !minus ? [c("neg")] : [];
    const one = a === 1n && (t.r > 1n || (p > 0 && D === 1n));
    return [
      ...lead,
      ...(one ? [] : word(`${a}`)),
      ...(t.r > 1n ? [shape("sqrt", word(`${t.r}`))] : []),
    ];
  });
  const body: Row =
    D === 1n
      ? x.length > 1 && p
        ? [c("("), ...top, c(")")]
        : top
      : [shape("frac", top.length ? top : word("1"), word(`${D}`))];
  return [...(minus ? [c("neg")] : []), ...body, ...pi];
}
export function factors(n: number): [number, number][] | null {
  if (!Number.isInteger(n) || n < 2 || n >= 1e10) return null;
  const out: [number, number][] = [];
  for (let p = 2; p * p <= n; p++) {
    let k = 0;
    while (n % p === 0) [n, k] = [n / p, k + 1];
    if (k) out.push([p, k]);
  }
  if (n > 1) out.push([n, 1]);
  return out;
}
export function show(v: Val, form: Form, f: Fmt = FMT): Row {
  if (v.t !== undefined) return [c(v.t ? "Đúng" : "Sai")];
  if (v.m) return [c(v.vec ? "Vectơ" : "Ma trận")];
  if (v.im) {
    if (form === "polar" || (f.polar && form !== "rect"))
      return [
        ...show(gAbs(v), form === "dec" ? "dec" : "std", f),
        c("∠"),
        ...show(angle(argument(v), f.unit), form === "dec" ? "dec" : "std", f),
      ];
    const [a, b] = [{ n: v.n, x: v.x }, v.im];
    const own: Form = form === "rect" ? "std" : form;
    const low = b.n < 0;
    const size = made(Math.abs(b.n), b.x && (low ? b.x.map((t) => ({ ...t, n: -t.n })) : b.x));
    return [
      ...(a.n === 0 ? (low ? [c("neg")] : []) : [...show(a, own, f), c(low ? "-" : "+")]),
      ...(Math.abs(size.n - 1) < 1e-13 ? [] : show(size, own, f)),
      c("i"),
    ];
  }
  if (form === "factor") {
    const p = factors(v.n);
    if (p)
      return p.flatMap(([q, k], i): Row => [
        ...(i ? [c("×")] : []),
        ...word(`${q}`),
        ...(k > 1 ? [shape("pow", word(`${k}`))] : []),
      ]);
  }
  if (form === "dms" && Math.abs(v.n) < 1e7) {
    // hundredths of a second, rounded once
    const all = Math.round(Math.abs(v.n) * 360000);
    const [d, m, s] = [Math.floor(all / 360000), Math.floor(all / 6000) % 60, (all % 6000) / 100];
    return word(`${v.n < 0 && all ? "-" : ""}${d}°${m}'${s}"`);
  }
  if (form === "eng" && v.n) {
    const e = Math.floor(Math.log10(Math.abs(Number(v.n.toPrecision(10)))) / 3) * 3 - 3 * f.step;
    const m = Number((v.n / 10 ** e).toPrecision(10));
    return tens(/e/.test(String(m)) ? m.toFixed(12).replace(/0+$/, "") : String(m), e);
  }
  if (form === "rec" && v.x) {
    const r = recurring(v.x);
    if (r) return r;
  }
  if (form !== "dec" && form !== "rec" && v.x) {
    const r = exactRow(v.x, form === "mixed" || (f.mixed && form !== "improper"));
    if (
      r &&
      !(isRational(v.x) && (v.x[0]?.d ?? 1n) === 1n && (f.num.k !== "norm" || f.eng || f.sep))
    )
      return r;
  }
  return decimal(v.n, f);
}
/** Plain words, for reading aloud and tests. */
export const textOf = (r: Row): string =>
  r
    .map((n) => {
      if (n.k === "c") return n.v === "neg" ? "-" : n.v;
      const s = n.s.map(textOf);
      if (n.k === "frac") return `(${s[0]})/(${s[1]})`;
      if (n.k === "mixed") return `${s[0]}_(${s[1]})/(${s[2]})`;
      if (n.k === "rec") return `(${s[0]})`;
      if (n.k === "sqrt") return `√(${s[0]})`;
      if (n.k === "pow") return `^(${s[0]})`;
      if (n.k === "abs") return `|${s[0]}|`;
      return `${n.k}(${s.join("; ")})`;
    })
    .join("");
