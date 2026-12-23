// Function graphs on a slide: the formula as the teacher types it (2x^2 - 3sin x + m), read by a
// small parser of its own (never run as code), and the curve cut where the function breaks.
import { z } from "zod";

const n = z.number().min(-10_000).max(10_000);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const MAX_FUNCTIONS = 6;
export const MAX_PARAMS = 3;
const graphFnSchema = z.object({
  expr: z.string().max(200),
  color,
  /** drawn only from … to … (one formula of a function given by several) */
  from: n.optional(),
  to: n.optional(),
  /** the end is not included: a hollow dot */
  openFrom: z.boolean().optional(),
  openTo: z.boolean().optional(),
});
export const graphSchema = z.object({
  xMin: n,
  xMax: n,
  yMin: n,
  yMax: n,
  grid: z.boolean().optional(),
  /** the formulas written in a corner */
  legend: z.boolean().optional(),
  fns: z.array(graphFnSchema).max(MAX_FUNCTIONS),
  params: z
    .array(z.object({ name: z.string().regex(/^[a-df-wyz]$/), min: n, max: n, value: n }))
    .max(MAX_PARAMS)
    .optional(),
});
export type Graph = z.infer<typeof graphSchema>;
export type GraphFn = z.infer<typeof graphFnSchema>;

export const GRAPH_COLORS = ["#2563eb", "#dc2626", "#059669", "#d97706", "#7c3aed", "#0f172a"];

export const newGraph = (): Graph => ({
  // 10 × 8 units, the shape of a new graph's box: both axes have the same scale
  xMin: -5,
  xMax: 5,
  yMin: -2,
  yMax: 6,
  grid: true,
  legend: true,
  fns: [{ expr: "x^2 - 2x", color: GRAPH_COLORS[0]! }],
});

type Vars = Record<string, number>;
type Node = (v: Vars) => number;
export type Parsed = { ok: true; at: Node; params: string[] } | { ok: false; error: string };

const FUNCTIONS: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  cot: (x) => Math.cos(x) / Math.sin(x),
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
};
const NAMES = Object.keys(FUNCTIONS).sort((a, b) => b.length - a.length);

type Token = { t: "num"; v: number } | { t: "fn" | "var" | "op"; v: string };

function tokenize(source: string): Token[] {
  let s = source
    .toLowerCase()
    .replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=/, "")
    .replace(/[−–]/g, "-")
    .replace(/[·×]/g, "*")
    .replace(/:/g, "/")
    .replace(/√/g, "sqrt")
    .replace(/π/g, "pi")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/[[{]/g, "(")
    .replace(/[\]}]/g, ")");
  const out: Token[] = [];
  while (s.length) {
    const space = /^\s+/.exec(s);
    if (space) {
      s = s.slice(space[0].length);
      continue;
    }
    const num = /^(\d+(\.\d+)?|\.\d+)/.exec(s);
    if (num) {
      out.push({ t: "num", v: Number(num[0]) });
      s = s.slice(num[0].length);
      continue;
    }
    const name = NAMES.find((f) => s.startsWith(f));
    if (name) {
      out.push({ t: "fn", v: name });
      s = s.slice(name.length);
      continue;
    }
    if (s.startsWith("pi")) {
      out.push({ t: "num", v: Math.PI });
      s = s.slice(2);
      continue;
    }
    const c = s[0]!;
    if (c === "e") out.push({ t: "num", v: Math.E });
    else if (/[a-z]/.test(c)) out.push({ t: "var", v: c });
    else if ("+-*/^()|".includes(c)) out.push({ t: "op", v: c });
    else throw new Error(`Không hiểu ký hiệu “${c}”`);
    s = s.slice(1);
  }
  return out;
}

/** Real powers: (-8)^(1/3) has no value here, as in the textbook. */
const pow = (a: number, b: number) => Math.pow(a, b);

export function parseFormula(source: string): Parsed {
  try {
    const tokens = tokenize(source);
    if (!tokens.length) return { ok: false, error: "Chưa nhập công thức" };
    const params = new Set<string>();
    let i = 0;
    let bars = 0;
    const peek = () => tokens[i];
    const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
    const eat = (v: string, why: string) => {
      if (!isOp(v)) throw new Error(why);
      i++;
    };
    const sum = (): Node => {
      let a = product();
      while (isOp("+") || isOp("-")) {
        const minus = tokens[i++]!.v === "-";
        const l = a;
        const r = product();
        a = minus ? (v) => l(v) - r(v) : (v) => l(v) + r(v);
      }
      return a;
    };
    /** the next token starts a factor written without a multiplication sign */
    const factorNext = () => {
      const t = peek();
      return !!t && (t.t !== "op" || t.v === "(" || (t.v === "|" && bars === 0));
    };
    const product = (): Node => {
      let a = unary();
      for (;;) {
        const l = a;
        if (isOp("*")) {
          i++;
          const r = unary();
          a = (v) => l(v) * r(v);
        } else if (isOp("/")) {
          i++;
          const r = unary();
          a = (v) => l(v) / r(v);
        } else if (factorNext()) {
          const r = power();
          a = (v) => l(v) * r(v);
        } else return a;
      }
    };
    const unary = (): Node => {
      if (isOp("-")) {
        i++;
        const a = unary();
        return (v) => -a(v);
      }
      if (isOp("+")) {
        i++;
        return unary();
      }
      return power();
    };
    const power = (): Node => {
      const base = atom();
      if (!isOp("^")) return base;
      i++;
      const e = unary();
      return (v) => pow(base(v), e(v));
    };
    /** sin 2x, ln x: what follows without brackets, up to a sign or another function */
    const looseArgument = (): Node => {
      let a = power();
      while (peek() && (peek()!.t === "num" || peek()!.t === "var")) {
        const l = a;
        const r = power();
        a = (v) => l(v) * r(v);
      }
      return a;
    };
    const atom = (): Node => {
      const t = tokens[i++];
      if (!t) throw new Error("Công thức còn thiếu ở cuối");
      if (t.t === "num") return () => t.v;
      if (t.t === "var") {
        if (t.v !== "x") params.add(t.v);
        return (v) => v[t.v] ?? NaN;
      }
      if (t.t === "fn") {
        const f = FUNCTIONS[t.v]!;
        // sin^2 x
        let e: Node | null = null;
        if (isOp("^")) {
          i++;
          e = atom();
        }
        let arg: Node;
        if (isOp("(")) {
          i++;
          arg = sum();
          eat(")", "Thiếu dấu đóng ngoặc )");
        } else if (!peek()) throw new Error(`Sau ${t.v} cần có biểu thức`);
        else arg = isOp("|") ? atom() : looseArgument();
        return e ? (v) => pow(f(arg(v)), e(v)) : (v) => f(arg(v));
      }
      if (t.v === "(") {
        const saved = bars;
        bars = 0;
        const a = sum();
        bars = saved;
        eat(")", "Thiếu dấu đóng ngoặc )");
        return a;
      }
      if (t.v === "|") {
        bars++;
        const a = sum();
        bars--;
        eat("|", "Thiếu dấu | đóng giá trị tuyệt đối");
        return (v) => Math.abs(a(v));
      }
      throw new Error(`Dấu “${t.v}” đặt chưa đúng chỗ`);
    };
    const at = sum();
    if (i < tokens.length) throw new Error(`Dấu “${tokens[i]!.v}” đặt chưa đúng chỗ`);
    if (params.size > MAX_PARAMS) throw new Error(`Tối đa ${MAX_PARAMS} tham số`);
    return { ok: true, at, params: [...params].sort() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Công thức chưa đúng" };
  }
}

/** The sliders the formulas need: known ones keep their range, new letters start at 1 in −5…5. */
export function paramsFor(fns: Pick<GraphFn, "expr">[], had: Graph["params"] = []) {
  const names = new Set<string>();
  for (const f of fns) {
    const p = parseFormula(f.expr);
    if (p.ok) for (const name of p.params) names.add(name);
  }
  return [...names]
    .sort()
    .slice(0, MAX_PARAMS)
    .map((name) => had.find((p) => p.name === name) ?? { name, min: -5, max: 5, value: 1 });
}

export interface Curve {
  /** unbroken pieces, each a list of [x, y] */
  pieces: [number, number][][];
  /** hollow dots (value missing or end not included) and full ones */
  dots: { x: number; y: number; open: boolean }[];
}

const SAMPLES = 480;

/** The curve of one function over the window, cut at poles, jumps and holes. */
export function curveOf(
  at: Node,
  fn: Pick<GraphFn, "from" | "to" | "openFrom" | "openTo">,
  view: Pick<Graph, "xMin" | "xMax" | "yMin" | "yMax">,
  params: Vars,
): Curve {
  const lo = Math.max(view.xMin, fn.from ?? -Infinity);
  const hi = Math.min(view.xMax, fn.to ?? Infinity);
  const out: Curve = { pieces: [], dots: [] };
  if (!(hi > lo)) return out;
  const tall = view.yMax - view.yMin;
  const f = (x: number) => at({ ...params, x });
  const width = hi - lo;
  // whole and half numbers are where a school function usually has its holes
  const xs = new Set<number>([lo, hi]);
  for (let i = 1; i < SAMPLES; i++) xs.add(lo + (width * i) / SAMPLES);
  if (width <= 200) for (let k = Math.ceil(lo * 2); k <= Math.floor(hi * 2); k++) xs.add(k / 2);
  const list = [...xs].sort((a, b) => a - b);
  const clamp = (y: number) => Math.min(view.yMax + 3 * tall, Math.max(view.yMin - 3 * tall, y));
  let piece: [number, number][] = [];
  const cut = () => {
    if (piece.length > 1) out.pieces.push(piece);
    piece = [];
  };
  /** the step hides a break: halving it does not make the gap smaller */
  const breaks = (a: number, ya: number, b: number, yb: number) => {
    const gap = Math.abs(yb - ya);
    if (gap < tall * 0.04) return false;
    let [l, yl, r, yr] = [a, ya, b, yb];
    for (let k = 0; k < 24; k++) {
      const m = (l + r) / 2;
      const ym = f(m);
      if (!Number.isFinite(ym)) return true;
      if (Math.abs(ym - yl) > Math.abs(yr - ym)) [r, yr] = [m, ym];
      else [l, yl] = [m, ym];
    }
    return Math.abs(yr - yl) > gap * 0.4;
  };
  let before: [number, number] | null = null;
  for (const x of list) {
    const y = f(x);
    if (!Number.isFinite(y)) {
      // a hole: both sides go to the same value
      const e = width * 1e-7;
      const l = f(x - e);
      const r = f(x + e);
      if (Number.isFinite(l) && Number.isFinite(r) && Math.abs(l - r) < tall * 1e-3) {
        const y0 = (l + r) / 2;
        // the line runs up to the hollow dot on both sides
        if (x > lo && x < hi) {
          piece.push([x, clamp(y0)]);
          out.dots.push({ x, y: y0, open: true });
          before = [x, y0];
          continue;
        }
      }
      cut();
      before = null;
      continue;
    }
    if (before && breaks(before[0], before[1], x, y)) cut();
    piece.push([x, clamp(y)]);
    before = [x, y];
  }
  cut();
  for (const [x, open] of [
    [fn.from, fn.openFrom],
    [fn.to, fn.openTo],
  ] as const) {
    if (x === undefined || x < view.xMin || x > view.xMax) continue;
    let y = f(x);
    if (!Number.isFinite(y)) y = f(x + (x === fn.from ? 1 : -1) * width * 1e-7);
    if (Number.isFinite(y)) out.dots.push({ x, y, open: !!open });
  }
  return out;
}

/** 1, 2, 5, 10… so an axis has about eight marks. */
export function tickStep(length: number): number {
  const raw = length / 8;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
export function ticks(min: number, max: number): number[] {
  const step = tickStep(max - min);
  const out: number[] = [];
  for (let k = Math.ceil(min / step); k * step <= max + 1e-9; k++)
    out.push(Math.round(k * step * 1e6) / 1e6);
  return out;
}

/** The formula as TeX, for the legend: 2^(x+1) → 2^{x+1}, (x^2-1)/(x-1) → a fraction. */
export function formulaTex(source: string): string {
  let s = source
    .trim()
    .replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=/i, "")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/√/g, "sqrt")
    .replace(/π/g, "pi")
    .replace(/[·×]/g, "*")
    .replace(/[−–]/g, "-")
    .replace(/[\\{}$]/g, "")
    .replace(/(\d)\.(\d)/g, "$1,$2")
    .replace(/(\d),(\d)/g, "$1{,}$2")
    .replace(/\s+/g, "");
  s = s.replace(/\^(-?[\d]+|-[a-z])/gi, "^{$1}").replace(/\^\(([^()]*)\)/g, "^{$1}");
  s = s.replace(/sqrt\(([^()]*)\)/gi, "\\sqrt{$1}").replace(/sqrt([a-z\d])/gi, "\\sqrt{$1}");
  const factor = "(?:\\([^()]*\\)|\\d+(?:\\{,\\}\\d+)?|[a-z])(?:\\^\\{[^{}]*\\})?";
  s = s.replace(
    new RegExp(`(?<![a-z\\\\^{}])(${factor})/(${factor})`, "gi"),
    (_m, a: string, b: string) => {
      const bare = (t: string) => (/^\([^()]*\)$/.test(t) ? t.slice(1, -1) : t);
      return `\\frac{${bare(a)}}{${bare(b)}}`;
    },
  );
  s = s.replace(/(?<![\\a-z])(sin|cos|tan|cot|ln|log|exp)/gi, "\\$1 ");
  return s.replace(/(?<![\\a-z])pi/gi, "\\pi ").replace(/\*/g, "\\cdot ");
}
