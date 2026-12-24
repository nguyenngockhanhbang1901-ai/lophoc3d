// Equations, systems, inequalities and one-variable statistics of the calculator.
import { add, div, int, isRational, isZero, mul, neg, snap, sqrt, sub, type Val } from "./exact";

/** re, or re ± im·i */
export interface Root {
  re: Val;
  im: Val | null;
}
/** a, b, c… of a·xⁿ + b·xⁿ⁻¹ + …; roots as on the calculator, equal ones told once. */
export function polyRoots(k: Val[]): Root[] {
  const same = (l: Root[]) =>
    l.filter(
      (r, i) =>
        l.findIndex(
          (q) =>
            Math.abs(q.re.n - r.re.n) < 1e-9 * Math.max(1, Math.abs(r.re.n)) &&
            Math.abs((q.im?.n ?? 0) - (r.im?.n ?? 0)) < 1e-9,
        ) === i,
    );
  return same(all(k));
}
function all(k: Val[]): Root[] {
  const n = k.length - 1;
  if (n === 1) return [{ re: neg(div(k[1]!, k[0]!)), im: null }];
  if (n === 2) {
    const [a, b, c] = k as [Val, Val, Val];
    const d = sub(mul(b, b), mul(int(4), mul(a, c)));
    const two = mul(int(2), a);
    const mid = neg(div(b, two));
    if (isZero(d)) return [{ re: mid, im: null }];
    const s = div(sqrt(d.n < 0 ? neg(d) : d), two.n < 0 ? neg(two) : two);
    return d.n < 0
      ? [
          { re: mid, im: s },
          { re: mid, im: neg(s) },
        ]
      : [
          { re: add(mid, s), im: null },
          { re: sub(mid, s), im: null },
        ];
  }
  // a fraction among the roots is taken out exactly
  const near = numeric(k.map((v) => v.n));
  for (const z of near) {
    if (Math.abs(z[1]) > 1e-6) continue;
    const r = k.every((v) => v.x && isRational(v.x)) ? snap(z[0], 1e-6, 400) : null;
    if (!r?.x) continue;
    const down: Val[] = [];
    let carry = int(0);
    for (const v of k) down.push((carry = add(mul(carry, r), v)));
    if (!isZero(down.pop()!)) continue;
    return [{ re: r, im: null }, ...all(down)];
  }
  return near.map(([re, im]) => ({
    re: snap(re, 1e-13),
    im: Math.abs(im) < 1e-7 ? null : { n: im, x: null },
  }));
}
/** Durand–Kerner, then a little Newton on the real ones. */
function numeric(k: number[]): [number, number][] {
  const n = k.length - 1;
  const a = k.map((v) => v / k[0]!);
  type Z = [number, number];
  const times = (p: Z, q: Z): Z => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
  const f = (z: Z) =>
    a.slice(1).reduce(
      (s: Z, v): Z => {
        const t = times(s, z);
        return [t[0] + v, t[1]];
      },
      [1, 0],
    );
  const size = 1 + Math.max(...a.slice(1).map(Math.abs));
  let z = Array.from({ length: n }, (_, i): Z => {
    const t = (2 * Math.PI * i) / n + 0.4;
    return [Math.min(size, 3) * Math.cos(t), Math.min(size, 3) * Math.sin(t)];
  });
  for (let step = 0; step < 600; step++) {
    let moved = 0;
    z = z.map((p, i) => {
      const below = z.reduce(
        (s: Z, q, j) => (i === j ? s : times(s, [p[0] - q[0], p[1] - q[1]])),
        [1, 0],
      );
      const m = below[0] ** 2 + below[1] ** 2 || 1e-300;
      const y = times(f(p), [below[0] / m, -below[1] / m]);
      moved = Math.max(moved, Math.hypot(...y));
      return [p[0] - y[0], p[1] - y[1]];
    });
    if (moved < 1e-15) break;
  }
  return z
    .map(([x, y]): Z => {
      if (Math.abs(y) > 1e-6) return [x, y];
      for (let i = 0; i < 6; i++) {
        let [v, d] = [1, 0];
        for (const c of a.slice(1)) [v, d] = [v * x + c, d * x + v];
        if (Math.abs(d) < 1e-7) break;
        x -= v / d;
      }
      return [x, 0];
    })
    .sort((p, q) => q[0] - p[0] || q[1] - p[1]);
}
export const valueAt = (k: Val[], x: Val) => k.reduce((s, v) => add(mul(s, x), v), int(0));
export const slope = (k: Val[]): Val[] =>
  k.slice(0, -1).map((v, i) => mul(v, int(k.length - 1 - i)));

/** Rows a, b, …, right side. */
export function system(rows: Val[][]): Val[] | "none" | "many" {
  const m = rows.map((r) => [...r]);
  const n = m.length;
  let at = 0;
  for (let col = 0; col < n; col++) {
    let best = at;
    for (let i = at; i < n; i++) if (Math.abs(m[i]![col]!.n) > Math.abs(m[best]![col]!.n)) best = i;
    if (at >= n || isZero(m[best]![col]!)) continue;
    [m[at], m[best]] = [m[best]!, m[at]!];
    const lead = m[at]![col]!;
    m[at] = m[at]!.map((v) => div(v, lead));
    for (let i = 0; i < n; i++) {
      if (i === at || isZero(m[i]![col]!)) continue;
      const k = m[i]![col]!;
      m[i] = m[i]!.map((v, j) => sub(v, mul(k, m[at]![j]!)));
    }
    at++;
  }
  if (at === n) return m.map((r) => r[n]!);
  return m.slice(at).some((r) => !isZero(r[n]!)) ? "none" : "many";
}

export type Sign = ">" | "<" | "≥" | "≤";
/** Where the polynomial has that sign: pieces from … to …; null for an end without bound. */
export function inequality(k: Val[], s: Sign): { from: Val | null; to: Val | null }[] {
  const cut = polyRoots(k)
    .filter((r) => !r.im)
    .map((r) => r.re)
    .sort((a, b) => a.n - b.n);
  const wide = s === "≥" || s === "≤";
  const up = s === ">" || s === "≥";
  const f = (x: number) => k.reduce((v, c) => v * x + c.n, 0);
  const good = (x: number) => f(x) > 0 === up;
  const ends = [null, ...cut, null];
  const out: { from: Val | null; to: Val | null }[] = [];
  for (let i = 0; i + 1 < ends.length; i++) {
    const [a, b] = [ends[i]!, ends[i + 1]!];
    const mid = !a && !b ? 0 : !a ? b.n - 1 : !b ? a.n + 1 : (a.n + b.n) / 2;
    const last = out.at(-1);
    if (good(mid)) {
      // one piece when the point between belongs too
      if (last && wide && last.to && a && last.to.n === a.n) last.to = b;
      else out.push({ from: a, to: b });
    } else if (wide && a && last?.to?.n !== a.n) out.push({ from: a, to: a });
    if (!good(mid) && wide && b && i + 2 === ends.length) out.push({ from: b, to: b });
  }
  return out;
}

export function statistics(data: { x: Val; f: number }[]): [string, Val][] | null {
  const n = data.reduce((s, d) => s + d.f, 0);
  if (!n || data.some((d) => d.f < 0)) return null;
  const sum = data.reduce((s, d) => add(s, mul(d.x, snap(d.f))), int(0));
  const squares = data.reduce((s, d) => add(s, mul(mul(d.x, d.x), snap(d.f))), int(0));
  const mean = div(sum, snap(n));
  const variance = sub(div(squares, snap(n)), mul(mean, mean));
  const out: [string, Val][] = [
    ["x̄", mean],
    ["Σx", sum],
    ["Σx²", squares],
    ["σ²x", variance],
    ["σx", sqrt(variance.n < 0 ? int(0) : variance)],
  ];
  if (n > 1) {
    const s2 = div(mul(variance, snap(n)), snap(n - 1));
    out.push(["s²x", s2], ["sx", sqrt(s2.n < 0 ? int(0) : s2)]);
  }
  out.push(["n", snap(n)]);
  const sorted = data.filter((d) => d.f > 0).sort((a, b) => a.x.n - b.x.n);
  out.push(["min(x)", sorted[0]!.x]);
  if (sorted.every((d) => Number.isInteger(d.f))) {
    /** the i-th of all values, from 0 */
    const nth = (i: number) => {
      let k = 0;
      return sorted.find((d) => (k += d.f) > i)!.x;
    };
    const middle = (from: number, m: number) =>
      m % 2 ? nth(from + (m - 1) / 2) : div(add(nth(from + m / 2 - 1), nth(from + m / 2)), int(2));
    const half = Math.floor(n / 2);
    if (half) out.push(["Q₁", middle(0, half)]);
    out.push(["Med", middle(0, n)]);
    if (half) out.push(["Q₃", middle(n - half, half)]);
  }
  out.push(["max(x)", sorted.at(-1)!.x]);
  return out;
}
