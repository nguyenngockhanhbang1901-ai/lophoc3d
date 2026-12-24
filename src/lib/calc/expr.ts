// What is typed on the calculator: a row of signs and of shapes with rows inside (fraction, root,
// power, integral…), the cursor in it, and its value.
import {
  CalcError,
  PI,
  add,
  div,
  gcd,
  int,
  isRational,
  made,
  mathError,
  mul,
  neg,
  pow,
  root,
  snap,
  sqrt,
  sub,
  syntaxError,
  whole,
  type Val,
} from "./exact";

export type Shape = "frac" | "sqrt" | "root" | "pow" | "abs" | "logb" | "int" | "diff" | "sum";
export type Node = { k: "c"; v: string } | { k: Shape; s: Row[] };
export type Row = Node[];
export const c = (v: string): Node => ({ k: "c", v });
/** "12+x" → signs; for tests and ready rows */
export const signs = (t: string): Row => [...t].map(c);
const SLOTS: Record<Shape, number> = {
  frac: 2,
  sqrt: 1,
  root: 2,
  pow: 1,
  abs: 1,
  logb: 2,
  int: 3,
  diff: 2,
  sum: 3,
};
export const shape = (k: Shape, ...s: Row[]): Node => ({
  k,
  s: Array.from({ length: SLOTS[k] }, (_, i) => s[i] ?? []),
});

// ---------- the cursor ----------
export interface Ed {
  row: Row;
  /** into which node of the row, and which of its rows */
  path: [number, number][];
  pos: number;
}
export const blank = (row: Row = []): Ed => ({ row, path: [], pos: row.length });
const here = (e: Ed): Row => e.path.reduce((r, [i, s]) => (r[i] as { s: Row[] }).s[s]!, e.row);
function change(row: Row, path: Ed["path"], fn: (r: Row) => Row): Row {
  const [first, ...rest] = path;
  if (!first) return fn(row);
  return row.map((n, i) =>
    i === first[0] && n.k !== "c"
      ? { ...n, s: n.s.map((r, j) => (j === first[1] ? change(r, rest, fn) : r)) }
      : n,
  );
}
export function put(e: Ed, ...nodes: Node[]): Ed {
  const row = change(e.row, e.path, (r) => [...r.slice(0, e.pos), ...nodes, ...r.slice(e.pos)]);
  return { ...e, row, pos: e.pos + nodes.length };
}
/** A shape with the cursor in its first empty row. */
export function putShape(e: Ed, n: Node): Ed {
  const next = put(e, n);
  if (n.k === "c") return next;
  const s = n.s.findIndex((r) => !r.length);
  return s < 0 ? next : { ...next, path: [...e.path, [e.pos, s]], pos: 0 };
}
export function left(e: Ed): Ed | null {
  const r = here(e);
  if (e.pos > 0) {
    const n = r[e.pos - 1]!;
    if (n.k === "c") return { ...e, pos: e.pos - 1 };
    const s = n.s.length - 1;
    return { ...e, path: [...e.path, [e.pos - 1, s]], pos: n.s[s]!.length };
  }
  const up = e.path.at(-1);
  if (!up) return null;
  const outer: Ed = { ...e, path: e.path.slice(0, -1), pos: up[0] };
  if (!up[1]) return outer;
  const n = here(outer)[up[0]] as { s: Row[] };
  return { ...e, path: [...outer.path, [up[0], up[1] - 1]], pos: n.s[up[1] - 1]!.length };
}
export function right(e: Ed): Ed | null {
  const r = here(e);
  if (e.pos < r.length) {
    const n = r[e.pos]!;
    return n.k === "c" ? { ...e, pos: e.pos + 1 } : { ...e, path: [...e.path, [e.pos, 0]], pos: 0 };
  }
  const up = e.path.at(-1);
  if (!up) return null;
  const outer: Ed = { ...e, path: e.path.slice(0, -1), pos: up[0] };
  const n = here(outer)[up[0]] as { s: Row[] };
  return up[1] + 1 < n.s.length
    ? { ...e, path: [...outer.path, [up[0], up[1] + 1]], pos: 0 }
    : { ...outer, pos: up[0] + 1 };
}
/** From a numerator down to its denominator, from the bounds to what is under the integral… */
export function vertical(e: Ed, by: -1 | 1): Ed | null {
  const WAYS: Partial<Record<Shape, Record<string, number>>> = {
    frac: { "0,1": 1, "1,-1": 0 },
    root: { "0,1": 1, "1,-1": 0 },
    logb: { "0,-1": 1, "1,1": 0 },
    int: { "0,1": 1, "0,-1": 2, "1,-1": 2, "2,1": 1 },
    sum: { "0,1": 1, "0,-1": 2, "1,-1": 2, "2,1": 1 },
    diff: { "0,1": 1, "1,-1": 0 },
  };
  for (let d = e.path.length - 1; d >= 0; d--) {
    const [i, s] = e.path[d]!;
    const outer = e.path.slice(0, d);
    const n = here({ ...e, path: outer })[i] as Exclude<Node, { k: "c" }>;
    const to = WAYS[n.k]?.[`${s},${by}`];
    if (to !== undefined) return { ...e, path: [...outer, [i, to]], pos: n.s[to]!.length };
    if (n.k === "pow" && by === 1) return { ...e, path: outer, pos: i + 1 };
  }
  return null;
}
export function erase(e: Ed): Ed {
  if (e.pos > 0) {
    const n = here(e)[e.pos - 1]!;
    if (n.k === "c" || n.s.every((r) => !r.length))
      return {
        ...e,
        row: change(e.row, e.path, (r) => r.filter((_, i) => i !== e.pos - 1)),
        pos: e.pos - 1,
      };
    return left(e)!;
  }
  const up = e.path.at(-1);
  if (!up) return e;
  // the shape goes, what was in it stays
  const outer = e.path.slice(0, -1);
  let kept = 0;
  const row = change(e.row, outer, (r) =>
    r.flatMap((n, i) => {
      if (i !== up[0] || n.k === "c") return [n];
      kept = n.s.slice(0, up[1]).reduce((m, x) => m + x.length, 0);
      return n.s.flat();
    }),
  );
  return { row, path: outer, pos: up[0] + kept };
}

// ---------- its value ----------
export interface Env {
  deg: boolean;
  vars: Record<string, Val>;
  ans: Val;
  /** f(x), g(x) set by the teacher */
  fns?: { f: Row; g: Row };
}
type F = (env: Env) => Val;
export const VARS = ["A", "B", "C", "D", "E", "F", "M", "x", "y", "z"];

const FIFTEENTHS = (() => {
  // sin of 0°, 15°, … 90°
  const [r2, r3, r6] = [2, 3, 6].map((n) => sqrt(int(n))) as [Val, Val, Val];
  const q = int(1, 4);
  const h = int(1, 2);
  return [int(0), mul(q, sub(r6, r2)), h, mul(h, r2), mul(h, r3), mul(q, add(r6, r2)), int(1)];
})();
/** The angle in steps of 15°, when it is one of those. */
function steps(a: Val, deg: boolean): number | null {
  if (!a.x) return null;
  const v = deg ? div(a, int(15)) : div(mul(a, int(12)), PI);
  return v.x && isRational(v.x) && Number.isInteger(v.n) && Math.abs(v.n) < 1e9 ? v.n : null;
}
function sine(a: Val, deg: boolean, shift = 0): Val {
  const k = steps(a, deg);
  if (k === null)
    return made(Math.sin((deg ? (a.n * Math.PI) / 180 : a.n) + (shift * Math.PI) / 12), null);
  const t = (((k + shift) % 24) + 24) % 24;
  const half = t % 12;
  const v = FIFTEENTHS[half <= 6 ? half : 12 - half]!;
  return t >= 12 ? neg(v) : v;
}
const cosine = (a: Val, deg: boolean) => sine(a, deg, 6);
/** An angle found again: a multiple of π/12, or whole degrees. */
function angle(rad: number, deg: boolean, of: Val): Val {
  if (deg) return snap((rad * 180) / Math.PI, 1e-12, 1);
  const k = (rad * 12) / Math.PI;
  return of.x && Math.abs(k - Math.round(k)) < 1e-11
    ? mul(int(Math.round(k), 12), PI)
    : made(rad, null);
}
export function factorial(v: Val): Val {
  const n = whole(v);
  if (n === null || n < 0 || n > 69) throw mathError();
  let r = 1n;
  for (let i = 2n; i <= BigInt(n); i++) r *= i;
  // too long to be kept exact
  return n <= 34 ? int(r) : made(Number(r), null);
}
function choose(a: Val, b: Val, order: boolean): Val {
  const [n, k] = [whole(a), whole(b)];
  if (n === null || k === null || k < 0 || n < k || n > 1e10) throw mathError();
  let r = 1n;
  const m = order ? k : Math.min(k, n - k);
  if (m > 5000) throw mathError();
  for (let i = 0; i < m; i++) {
    r *= BigInt(n - i);
    if (!order) r /= BigInt(i + 1);
  }
  return r < 10n ** 40n ? int(r) : made(Number(r), null);
}
const asWhole = (v: Val) => {
  const n = whole(v);
  if (n === null || Math.abs(n) > 1e15) throw mathError();
  return BigInt(n);
};
const CALLS: Record<string, (a: Val[], env: Env) => Val> = {
  sin: ([a], e) => sine(a!, e.deg),
  cos: ([a], e) => cosine(a!, e.deg),
  tan: ([a], e) => div(sine(a!, e.deg), cosine(a!, e.deg)),
  "sin⁻¹": ([a], e) => {
    if (Math.abs(a!.n) > 1) throw mathError();
    return angle(Math.asin(a!.n), e.deg, a!);
  },
  "cos⁻¹": ([a], e) => {
    if (Math.abs(a!.n) > 1) throw mathError();
    return angle(Math.acos(a!.n), e.deg, a!);
  },
  "tan⁻¹": ([a], e) => angle(Math.atan(a!.n), e.deg, a!),
  log: (a) => logOf(a[1] ?? a[0]!, a[1] ? a[0]! : int(10)),
  ln: ([a]) => logOf(a!, null),
  GCD: ([a, b]) => int(gcd(asWhole(a!), asWhole(b!))),
  LCM: ([a, b]) => {
    const [m, n] = [asWhole(a!), asWhole(b!)];
    return m && n ? int((m * n) / gcd(m, n)) : int(0);
  },
  Int: ([a]) => int(Math.trunc(whole(a!) ?? a!.n)),
  Rnd: ([a]) => snap(Number(a!.n.toPrecision(10)), 0, 1),
  "RanInt#": ([a, b]) => {
    const [m, n] = [Number(asWhole(a!)), Number(asWhole(b!))];
    if (m > n) throw mathError();
    return int(m + Math.floor(Math.random() * (n - m + 1)));
  },
};
for (const name of ["f", "g"] as const)
  CALLS[name] = ([x], e) => {
    const row = e.fns?.[name];
    if (!row?.length) throw syntaxError();
    return compile(row)({ ...e, vars: { ...e.vars, x: x! } });
  };
const TWO = new Set(["GCD", "LCM", "RanInt#"]);
function logOf(a: Val, base: Val | null): Val {
  if (a.n <= 0 || (base && (base.n <= 0 || base.n === 1))) throw mathError();
  return snap(base ? Math.log(a.n) / Math.log(base.n) : Math.log(a.n));
}

// Gauss–Legendre, halved until two answers agree
const GX = [
  0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845,
  0.9739065285171717,
];
const GW = [
  0.2955242247147529, 0.2692667193099963, 0.219086362515982, 0.1494513491505806, 0.0666713443086881,
];
function integrate(f: (x: number) => number, a: number, b: number): number {
  const one = (l: number, r: number) => {
    const [m, h] = [(l + r) / 2, (r - l) / 2];
    return h * GX.reduce((s, x, i) => s + GW[i]! * (f(m - h * x) + f(m + h * x)), 0);
  };
  const go = (l: number, r: number, was: number, depth: number): number => {
    const m = (l + r) / 2;
    const [p, q] = [one(l, m), one(m, r)];
    if (!Number.isFinite(p + q)) throw mathError();
    if (depth >= 24 || Math.abs(p + q - was) <= 1e-13 * Math.max(1, Math.abs(p + q))) return p + q;
    return go(l, m, p, depth + 1) + go(m, r, q, depth + 1);
  };
  return go(a, b, one(a, b), 0);
}

/** Reads the row; throws "Syntax ERROR" when it makes no sense. */
export function compile(row: Row): F {
  let i = 0;
  const at = () => row[i];
  const sign = (n = at()) => (n?.k === "c" ? n.v : "");
  const isDigit = (v: string) => /^[\d.]$/.test(v);

  const sum = (): F => {
    let l = product();
    while (["+", "-", "neg"].includes(sign())) {
      const minus = sign() !== "+";
      i++;
      const [a, b] = [l, product()];
      l = (e) => (minus ? sub(a(e), b(e)) : add(a(e), b(e)));
    }
    return l;
  };
  const product = (): F => {
    let l = pick();
    while (sign() === "×" || sign() === "÷") {
      const over = sign() === "÷";
      i++;
      const [a, b] = [l, pick()];
      l = (e) => (over ? div(a(e), b(e)) : mul(a(e), b(e)));
    }
    return l;
  };
  const pick = (): F => {
    let l = side();
    while (sign() === "P" || sign() === "C'") {
      const order = sign() === "P";
      i++;
      const [a, b] = [l, side()];
      l = (e) => choose(a(e), b(e), order);
    }
    return l;
  };
  // no sign between them: 2π, 3x, 2(1+2); stronger than ×, ÷
  const side = (): F => {
    let l = minus();
    while (at() && starts()) {
      const [a, b] = [l, tail()];
      l = (e) => mul(a(e), b(e));
    }
    return l;
  };
  const starts = () => {
    const n = at()!;
    if (n.k !== "c") return n.k !== "pow";
    return (
      isDigit(n.v) ||
      n.v === "(" ||
      n.v.endsWith("(") ||
      VARS.includes(n.v) ||
      ["π", "e", "Ans", "Ran#", "E"].includes(n.v)
    );
  };
  const minus = (): F => {
    if (sign() === "neg" || sign() === "-") {
      i++;
      const a = minus();
      return (e) => neg(a(e));
    }
    return tail();
  };
  const tail = (): F => {
    let l = atom();
    for (;;) {
      const n = at();
      const a = l;
      if (n?.k === "pow") {
        const p = compile(n.s[0]!);
        l = (e) => pow(a(e), p(e));
      } else if (sign() === "!") l = (e) => factorial(a(e));
      else if (sign() === "%") l = (e) => div(a(e), int(100));
      else return l;
      i++;
    }
  };
  const number = (): Val => {
    let t = "";
    while (isDigit(sign())) t += sign(row[i++]);
    if (t && !/^(\d+\.?\d*|\.\d+)$/.test(t)) throw syntaxError();
    let ten = 0;
    if (sign() === "E") {
      i++;
      let m = "";
      if (["neg", "-", "+"].includes(sign())) m = sign(row[i++]) === "+" ? "" : "-";
      let d = "";
      while (/^\d$/.test(sign())) d += sign(row[i++]);
      if (!d || d.length > 3) throw syntaxError();
      ten = Number(m + d);
    }
    const [w = "", f = ""] = (t || "1").split(".");
    const down = f.length - ten;
    const n = BigInt(w + f || "0");
    if (Math.abs(down) > 120) throw mathError();
    return down > 0 ? int(n, 10n ** BigInt(down)) : int(n * 10n ** BigInt(-down));
  };
  const atom = (): F => {
    const n = at();
    if (!n) throw syntaxError();
    if (n.k !== "c") {
      if (n.k === "pow") throw syntaxError();
      i++;
      return shapeOf(n);
    }
    if (isDigit(n.v) || n.v === "E") {
      let v = number();
      // 12°30°15° : degrees, minutes, seconds
      if (sign() === "°") {
        i++;
        for (const part of [60, 3600]) {
          if (!isDigit(sign())) break;
          v = add(v, div(number(), int(part)));
          if (sign() !== "°") throw syntaxError();
          i++;
        }
      }
      return () => v;
    }
    i++;
    if (n.v === "(") {
      const a = sum();
      close();
      return a;
    }
    if (n.v === "π") return () => PI;
    if (n.v === "e") return () => ({ n: Math.E, x: null });
    if (n.v === "Ans") return (e) => e.ans;
    if (n.v === "Ran#") return () => int(Math.floor(Math.random() * 1000), 1000);
    if (VARS.includes(n.v)) return (e) => e.vars[n.v] ?? int(0);
    const name = n.v.slice(0, -1);
    const call = n.v.endsWith("(") ? CALLS[name] : undefined;
    if (!call) throw syntaxError();
    const args = [sum()];
    while (sign() === ",") {
      i++;
      args.push(sum());
    }
    close();
    if (
      args.length > 2 ||
      (TWO.has(name) ? args.length !== 2 : args.length === 2 && name !== "log")
    )
      throw syntaxError();
    return (e) =>
      call(
        args.map((a) => a(e)),
        e,
      );
  };
  // the last bracket may be left out, as on the real one
  const close = () => {
    if (sign() === ")") i++;
    else if (at()) throw syntaxError();
  };
  const shapeOf = (n: Exclude<Node, { k: "c" }>): F => {
    const [a, b, d] = n.s.map(compile) as [F, F, F];
    const under = (f: F, e: Env) => (x: Val) => f({ ...e, vars: { ...e.vars, x } });
    switch (n.k) {
      case "frac":
        return (e) => div(a(e), b(e));
      case "sqrt":
        return (e) => sqrt(a(e));
      case "root":
        return (e) => root(b(e), a(e));
      case "abs":
        return (e) => {
          const v = a(e);
          return v.n < 0 ? neg(v) : v;
        };
      case "logb":
        return (e) => logOf(b(e), a(e));
      case "int":
        return (e) => {
          const f = under(a, { ...e, deg: e.deg });
          const [l, r] = [b(e).n, d(e).n];
          return snap(l === r ? 0 : integrate((x) => f({ n: x, x: null }).n, l, r), 1e-11);
        };
      case "diff":
        return (e) => {
          const f = under(a, e);
          const x = b(e).n;
          const g = (h: number) =>
            (f({ n: x + h, x: null }).n - f({ n: x - h, x: null }).n) / (2 * h);
          const h = 1e-3 * Math.max(1, Math.abs(x));
          const [p, q, r] = [g(h), g(h / 2), g(h / 4)];
          const [u, v] = [(4 * q - p) / 3, (4 * r - q) / 3];
          const w = (16 * v - u) / 15;
          if (Math.abs(p - w) > 0.2 * Math.max(1, Math.abs(w))) throw mathError();
          return snap(Number(w.toPrecision(11)), 1e-9);
        };
      case "sum":
        return (e) => {
          const f = under(a, e);
          const [l, r] = [whole(b(e)), whole(d(e))];
          if (l === null || r === null || l > r || r - l > 1e5) throw mathError();
          let s = int(0);
          for (let x = l; x <= r; x++) s = add(s, f(int(x)));
          return s;
        };
      default:
        throw syntaxError();
    }
  };
  const all = sum();
  if (i < row.length) throw syntaxError();
  return all;
}
/** The value, or what the screen says instead. */
export function valueOf(row: Row, env: Env): Val | string {
  try {
    return compile(row)(env);
  } catch (e) {
    return e instanceof CalcError ? e.message : "Math ERROR";
  }
}
/** The two sides of "="; no "=" means "= 0". */
export function sides(row: Row): [Row, Row] {
  const k = row.findIndex((n) => n.k === "c" && n.v === "=");
  return k < 0 ? [row, [c("0")]] : [row.slice(0, k), row.slice(k + 1)];
}
/** Letters whose value matters, in the order they are met; x under ∫, Σ, d/dx is its own. */
export function lettersOf(row: Row): string[] {
  const out = new Set<string>();
  const go = (r: Row, own: boolean) =>
    r.forEach((n) => {
      if (n.k === "c") {
        if (VARS.includes(n.v) && !(own && n.v === "x")) out.add(n.v);
      } else n.s.forEach((s, k) => go(s, own || (k === 0 && ["int", "diff", "sum"].includes(n.k))));
    });
  go(row, false);
  return [...out];
}
/** x where f(x) = 0, from a start; null when none is found. */
export function solve(f: (x: number) => number, start: number): number | null {
  const safe = (x: number) => {
    try {
      return f(x);
    } catch {
      return NaN;
    }
  };
  const newton = (x: number) => {
    for (let i = 0; i < 80; i++) {
      const y = safe(x);
      if (!Number.isFinite(y)) return null;
      if (y === 0) return x;
      const h = 1e-6 * Math.max(1, Math.abs(x));
      const slope = (safe(x + h) - safe(x - h)) / (2 * h);
      if (!Number.isFinite(slope) || slope === 0) x += 0.1 + Math.abs(x) * 0.01;
      else {
        const next = x - y / slope;
        if (Math.abs(next - x) <= 1e-15 * Math.max(1, Math.abs(next))) return next;
        x = next;
      }
    }
    return Math.abs(safe(x)) < 1e-9 ? x : null;
  };
  for (const s of [0, 0.5, -0.5, 1, -1, 3, -3, 10, -10]) {
    const x = newton(start + s);
    if (x !== null) {
      // a whole or short number a hair away is meant
      const near = Number(x.toPrecision(11));
      const better = Math.abs(safe(near)) <= Math.abs(safe(x)) + 1e-12 ? near : x;
      return Math.abs(better) < 1e-12 && Math.abs(safe(0)) < 1e-12 ? 0 : better;
    }
  }
  return null;
}
