// How a value is told on the screen.
import { isRational, type Ex, type Val } from "./exact";
import { c, shape, signs, type Row } from "./expr";

export type Form = "std" | "dec" | "mixed" | "factor" | "dms" | "eng";
const word = (t: string): Row => [...t].map((v) => c(v === "-" ? "neg" : v));

/** Ten digits; very small and very large with a power of ten. */
export function decimal(n: number, fix: number | null = null): Row {
  if (n === 0) return word(fix ? (0).toFixed(fix) : "0");
  const v = Math.abs(n);
  if (fix !== null && v < 1e10) return word(n.toFixed(fix));
  const s = Number(n.toPrecision(10));
  if (Math.abs(s) >= 1e10 || v < 1e-2) {
    const [m, e] = s.toExponential().split("e") as [string, string];
    return [...word(m), c("×"), ...signs("10"), shape("pow", word(e.replace("+", "")))];
  }
  return word(String(s));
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
      return [...minus, ...word(`${a / d}`), shape("frac", word(`${a % d}`), word(`${d}`))];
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
export function show(v: Val, form: Form, fix: number | null = null): Row {
  if (form === "factor") {
    const f = factors(v.n);
    if (f)
      return f.flatMap(([p, k], i): Row => [
        ...(i ? [c("×")] : []),
        ...word(`${p}`),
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
    const e = Math.floor(Math.log10(Math.abs(v.n)) / 3) * 3;
    return [
      ...word(String(Number((v.n / 10 ** e).toPrecision(10)))),
      c("×"),
      ...signs("10"),
      shape("pow", word(`${e}`)),
    ];
  }
  if (form !== "dec" && form !== "eng" && fix === null && v.x) {
    const r = exactRow(v.x, form === "mixed");
    if (r) return r;
  }
  return decimal(v.n, fix);
}
/** Plain words, for reading aloud and tests. */
export const textOf = (r: Row): string =>
  r
    .map((n) => {
      if (n.k === "c") return n.v === "neg" ? "-" : n.v;
      const s = n.s.map(textOf);
      if (n.k === "frac") return `(${s[0]})/(${s[1]})`;
      if (n.k === "sqrt") return `√(${s[0]})`;
      if (n.k === "pow") return `^(${s[0]})`;
      if (n.k === "abs") return `|${s[0]}|`;
      return `${n.k}(${s.join("; ")})`;
    })
    .join("");
