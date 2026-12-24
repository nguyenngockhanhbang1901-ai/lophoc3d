// Probability distributions and regression.
import { CalcError, mathError, snap, type Val } from "./exact";
import { statistics } from "./solve";

/** the area left of t under the standard normal curve */
export function phi(t: number): number {
  if (t < -38) return 0;
  if (t > 38) return 1;
  const a = Math.abs(t);
  let tail: number;
  if (a < 5) {
    // series
    let [term, sum] = [a, a];
    for (let k = 1; k < 300 && term > 1e-18; k++) {
      term *= (a * a) / (2 * k + 1);
      sum += term;
    }
    tail = 0.5 - (sum * Math.exp((-a * a) / 2)) / Math.sqrt(2 * Math.PI);
  } else {
    let f = 0;
    for (let k = 60; k > 0; k--) f = k / (a + f);
    tail = Math.exp((-a * a) / 2) / Math.sqrt(2 * Math.PI) / (a + f);
  }
  return t < 0 ? tail : 1 - tail;
}
const logFact = (n: number) => {
  let s = 0;
  for (let i = 2; i <= n; i++) s += Math.log(i);
  return s;
};
const binomial = (x: number, n: number, p: number) => {
  if (x < 0 || x > n) return 0;
  if (p === 0) return x ? 0 : 1;
  if (p === 1) return x === n ? 1 : 0;
  return Math.exp(
    logFact(n) - logFact(x) - logFact(n - x) + x * Math.log(p) + (n - x) * Math.log(1 - p),
  );
};
const poisson = (x: number, l: number) => Math.exp(-l + x * Math.log(l) - logFact(x));
export interface Dist {
  name: string;
  fields: string[];
  first: number[];
  /** x may be a list */
  list: boolean;
  f: (v: number[]) => number;
}
const whole = (...v: number[]) => {
  if (v.some((n) => !Number.isInteger(n) || n < 0 || n > 1e5)) throw mathError();
};
const need = (ok: boolean) => {
  if (!ok) throw mathError();
};
export const DISTS: Record<string, Dist> = {
  npd: {
    name: "Chuẩn, mật độ (Normal PD)",
    fields: ["x", "σ", "μ"],
    first: [0, 1, 0],
    list: false,
    f: ([x, s, m]) => {
      need(s! > 0);
      return Math.exp(-(((x! - m!) / s!) ** 2) / 2) / (s! * Math.sqrt(2 * Math.PI));
    },
  },
  ncd: {
    name: "Chuẩn, tích lũy (Normal CD)",
    fields: ["Cận dưới", "Cận trên", "σ", "μ"],
    first: [0, 0, 1, 0],
    list: false,
    f: ([a, b, s, m]) => {
      need(s! > 0);
      const [p, q] = [(a! - m!) / s!, (b! - m!) / s!];
      // the smaller tails, so that nothing is lost far out
      return p > 0 ? phi(-p) - phi(-q) : phi(q) - phi(p);
    },
  },
  inv: {
    name: "Chuẩn, ngược (Inverse Normal)",
    fields: ["Diện tích", "σ", "μ"],
    first: [0, 1, 0],
    list: false,
    f: ([p, s, m]) => {
      need(s! > 0 && p! > 0 && p! < 1);
      let [lo, hi] = [-38, 38];
      for (let i = 0; i < 200; i++) {
        const mid = (lo + hi) / 2;
        if (phi(mid) < p!) lo = mid;
        else hi = mid;
      }
      const t = (lo + hi) / 2;
      return m! + s! * (Math.abs(t) < 1e-12 ? 0 : t);
    },
  },
  bpd: {
    name: "Nhị thức, P(X = x) (Binomial PD)",
    fields: ["x", "N", "p"],
    first: [0, 0, 0],
    list: true,
    f: ([x, n, p]) => {
      whole(x!, n!);
      need(p! >= 0 && p! <= 1 && x! <= n!);
      return binomial(x!, n!, p!);
    },
  },
  bcd: {
    name: "Nhị thức, P(X ≤ x) (Binomial CD)",
    fields: ["x", "N", "p"],
    first: [0, 0, 0],
    list: true,
    f: ([x, n, p]) => {
      whole(x!, n!);
      need(p! >= 0 && p! <= 1 && x! <= n!);
      let s = 0;
      for (let i = 0; i <= x!; i++) s += binomial(i, n!, p!);
      return Math.min(1, s);
    },
  },
  ppd: {
    name: "Poisson, P(X = x) (Poisson PD)",
    fields: ["x", "λ"],
    first: [0, 0],
    list: true,
    f: ([x, l]) => {
      whole(x!);
      need(l! > 0);
      return poisson(x!, l!);
    },
  },
  pcd: {
    name: "Poisson, P(X ≤ x) (Poisson CD)",
    fields: ["x", "λ"],
    first: [0, 0],
    list: true,
    f: ([x, l]) => {
      whole(x!);
      need(l! > 0);
      let s = 0;
      for (let i = 0; i <= x!; i++) s += poisson(i, l!);
      return Math.min(1, s);
    },
  },
};

// ---------- two variables ----------
export const REGS: [string, string][] = [
  ["y=a+bx", "lin"],
  ["y=a+bx+cx²", "quad"],
  ["y=a+b·ln(x)", "ln"],
  ["y=a·e^(bx)", "e"],
  ["y=a·b^x", "ab"],
  ["y=a·x^b", "pow"],
  ["y=a+b/x", "inv"],
];
export interface Point {
  x: Val;
  y: Val;
  f: number;
}
const near = (n: number) => snap(Number(n.toPrecision(13)), 1e-11, 60);
function line(p: { x: number; y: number; f: number }[]) {
  const s = (g: (q: (typeof p)[0]) => number) => p.reduce((t, q) => t + q.f * g(q), 0);
  const n = s(() => 1);
  const [sx, sy, sxx, sxy, syy] = [
    s((q) => q.x),
    s((q) => q.y),
    s((q) => q.x * q.x),
    s((q) => q.x * q.y),
    s((q) => q.y * q.y),
  ];
  const d = n * sxx - sx * sx;
  if (!d) throw mathError();
  const b = (n * sxy - sx * sy) / d;
  return { a: (sy - b * sx) / n, b, r: (n * sxy - sx * sy) / Math.sqrt(d * (n * syy - sy * sy)) };
}
export interface Fit {
  a: number;
  b: number;
  c?: number;
  r?: number;
  y: (x: number) => number;
  x: (y: number) => number[];
}
export function regress(kind: string, data: Point[]): Fit {
  const p = data.map((d) => ({ x: d.x.n, y: d.y.n, f: d.f }));
  const ln = (v: number) => {
    if (v <= 0) throw mathError();
    return Math.log(v);
  };
  const by = (gx: (x: number) => number, gy: (y: number) => number) =>
    line(p.map((q) => ({ x: gx(q.x), y: gy(q.y), f: q.f })));
  const id = (v: number) => v;
  switch (kind) {
    case "ln": {
      const { a, b, r } = by(ln, id);
      return { a, b, r, y: (x) => a + b * ln(x), x: (y) => [Math.exp((y - a) / b)] };
    }
    case "e": {
      const { a, b, r } = by(id, ln);
      const A = Math.exp(a);
      return { a: A, b, r, y: (x) => A * Math.exp(b * x), x: (y) => [(ln(y) - a) / b] };
    }
    case "ab": {
      const { a, b, r } = by(id, ln);
      const [A, B] = [Math.exp(a), Math.exp(b)];
      return { a: A, b: B, r, y: (x) => A * B ** x, x: (y) => [(ln(y) - a) / b] };
    }
    case "pow": {
      const { a, b, r } = by(ln, ln);
      const A = Math.exp(a);
      return { a: A, b, r, y: (x) => A * x ** b, x: (y) => [Math.exp((ln(y) - a) / b)] };
    }
    case "inv": {
      const { a, b, r } = by((x) => {
        if (!x) throw mathError();
        return 1 / x;
      }, id);
      return { a, b, r, y: (x) => a + b / x, x: (y) => [b / (y - a)] };
    }
    case "quad": {
      const s = (k: number, l = 0) => p.reduce((t, q) => t + q.f * q.x ** k * q.y ** l, 0);
      const m = [0, 1, 2].map((i) => [s(i), s(i + 1), s(i + 2), s(i, 1)]);
      for (let i = 0; i < 3; i++) {
        const at = m
          .slice(i)
          .reduce((w, r, k) => (Math.abs(r[i]!) > Math.abs(m[w]![i]!) ? i + k : w), i);
        [m[i], m[at]] = [m[at]!, m[i]!];
        if (Math.abs(m[i]![i]!) < 1e-12) throw mathError();
        for (let k = 0; k < 3; k++) {
          if (k === i) continue;
          const t = m[k]![i]! / m[i]![i]!;
          m[k] = m[k]!.map((v, j) => v - t * m[i]![j]!);
        }
      }
      const [a, b, c] = m.map((r, i) => r[3]! / r[i]!) as [number, number, number];
      return {
        a,
        b,
        c,
        y: (x) => a + b * x + c * x * x,
        x: (y) => {
          const d = b * b - 4 * c * (a - y);
          if (d < 0) throw mathError();
          return [(-b + Math.sqrt(d)) / (2 * c), (-b - Math.sqrt(d)) / (2 * c)];
        },
      };
    }
    default: {
      const { a, b, r } = by(id, id);
      return { a, b, r, y: (x) => a + b * x, x: (y) => [(y - a) / b] };
    }
  }
}
/** Everything the sample can be asked for, by its name on the screen. */
export function sample(kind: string, data: Point[]) {
  const two = kind !== "one";
  const s = (g: (d: Point) => number) => near(data.reduce((t, d) => t + d.f * g(d), 0));
  const one = statistics(data.map((d) => ({ x: d.x, f: d.f })));
  if (!one) throw new CalcError("Chưa có số liệu");
  const names = new Map<string, Val>(one);
  if (two) {
    const other = statistics(data.map((d) => ({ x: d.y, f: d.f })))!;
    for (const k of ["Q₁", "Med", "Q₃"]) names.delete(k);
    for (const [k, v] of other)
      if (k !== "n" && !/^(Q|Med)/.test(k)) names.set(k.replace("x", "y").normalize("NFC"), v);
    names.set(
      "Σxy",
      s((d) => d.x.n * d.y.n),
    );
    names.set(
      "Σx³",
      s((d) => d.x.n ** 3),
    );
    names.set(
      "Σx²y",
      s((d) => d.x.n ** 2 * d.y.n),
    );
    names.set(
      "Σx⁴",
      s((d) => d.x.n ** 4),
    );
  }
  const fit = two ? () => regress(kind, data) : null;
  return {
    names,
    fit,
    get(name: string): Val {
      if (fit && ["a", "b", "c", "r"].includes(name)) {
        const v = fit()[name as "a"];
        if (v === undefined) throw mathError();
        return near(v);
      }
      const v = names.get(name.normalize("NFC"));
      if (!v) throw mathError();
      return v;
    },
    post(name: string, v: Val): Val {
      if (name === "P") return near(phi(v.n));
      if (name === "Q") return near(v.n < 0 ? 0.5 - phi(v.n) : phi(v.n) - 0.5);
      if (name === "R") return near(phi(-v.n));
      if (name === "▸t") return near((v.n - names.get("x̄")!.n) / names.get("σx")!.n);
      if (!fit) throw mathError();
      if (name === "ŷ") return near(fit().y(v.n));
      const x = fit().x(v.n);
      return near(name === "x̂₂" ? (x[1] ?? NaN) : x[0]!);
    },
  };
}
