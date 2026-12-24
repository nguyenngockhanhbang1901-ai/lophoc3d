// The pocket calculator itself: what each key does. Pure, so that it can be tried without a screen.
import { abs, int, isZero, sub, type Val } from "./exact";
import {
  VARS,
  blank,
  c,
  erase,
  left,
  lettersOf,
  put,
  putShape,
  right,
  shape,
  sides,
  signs,
  solve,
  valueOf,
  vertical,
  type Ed,
  type Env,
  type Node,
  type Row,
} from "./expr";
import { show, type Form } from "./show";
import { inequality, polyRoots, slope, statistics, system, valueAt, type Sign } from "./solve";

export type Model = "580" | "880";
export type Act = string;
/** a line of an answer: words and values, the values told in the chosen form */
export interface Line {
  label: string;
  parts: (string | Val)[];
}
export type Work =
  | { app: "calc" }
  | {
      app: "eq";
      kind: "sys" | "poly" | "ineq";
      n: number;
      sign: Sign;
      cells: Val[][];
      at: [number, number];
    }
  | { app: "stat"; cells: Val[][]; at: [number, number] }
  | {
      app: "table";
      /** 0 f(x), 1 g(x), 2 start, 3 end, 4 step */
      field: number;
      range: [Val, Val, Val];
      rows: { x: Val; y: (Val | null)[] }[] | null;
      at: number;
    };
export interface State {
  model: Model;
  on: boolean;
  mod: "" | "shift" | "alpha" | "sto" | "rcl";
  deg: boolean;
  /** decimals kept, null for as many as there are */
  fix: number | null;
  form: Form;
  vars: Record<string, Val>;
  fns: { f: Row; g: Row };
  ans: Val;
  work: Work;
  ed: Ed;
  res: { val: Val; note?: string | undefined } | { err: string } | null;
  past: { row: Row; val: Val }[];
  /** how far back in the past; 0 is now */
  back: number;
  ask: { solve: boolean; row: Row; letters: string[]; i: number } | null;
  /** f(x) or g(x) being set */
  define: "f" | "g" | null;
  menu: { title: string; items: { label: string; act: Act }[]; at: number } | null;
  lines: { all: Line[]; at: number; list: boolean } | null;
}
export const fresh = (model: Model): State => ({
  model,
  on: true,
  mod: "",
  deg: true,
  fix: null,
  form: "std",
  vars: {},
  fns: { f: [], g: [] },
  ans: int(0),
  work: { app: "calc" },
  ed: blank(),
  res: null,
  past: [],
  back: 0,
  ask: null,
  define: null,
  menu: null,
  lines: null,
});
const env = (s: State): Env => ({ deg: s.deg, vars: s.vars, ans: s.ans, fns: s.fns });
const wipe = { ed: blank(), res: null, lines: null, form: "std" as Form, back: 0 };

type Item = [string, Act];
const menu = (s: State, title: string, items: Item[]): State => ({
  ...s,
  mod: "",
  menu: { title, at: 0, items: items.map(([label, act]) => ({ label, act })) },
});
export const APPS: Item[] = [
  ["Tính toán", "app:calc"],
  ["Bảng giá trị", "app:table"],
  ["Phương trình, hệ", "app:eq"],
  ["Bất phương trình", "app:ineq"],
  ["Thống kê 1 biến", "app:stat"],
];
const FORMS: Item[] = [
  ["Chuẩn", "form:std"],
  ["Số thập phân", "form:dec"],
  ["Hỗn số", "form:mixed"],
  ["Phân tích thừa số nguyên tố", "form:factor"],
  ["Độ, phút, giây", "form:dms"],
  ["Dạng ×10ⁿ (ENG)", "form:eng"],
];
const CATALOG: [string, Item[]][] = [
  [
    "Tích phân, đạo hàm, tổng, logarit",
    [
      ["∫ tích phân", "int"],
      ["d/dx đạo hàm", "diff"],
      ["Σ tổng", "sum"],
      ["log cơ số a", "logb"],
      ["log", "ins:log("],
      ["ln", "ins:ln("],
    ],
  ],
  [
    "Tổ hợp, xác suất",
    [
      ["! giai thừa", "ins:!"],
      ["nPr chỉnh hợp", "ins:P"],
      ["nCr tổ hợp", "ins:C'"],
      ["% phần trăm", "ins:%"],
      ["Ran# số ngẫu nhiên", "ins:Ran#"],
      ["RanInt# số nguyên ngẫu nhiên", "ins:RanInt#("],
    ],
  ],
  [
    "Số học",
    [
      ["|x| giá trị tuyệt đối", "abs"],
      ["ƯCLN (GCD)", "ins:GCD("],
      ["BCNN (LCM)", "ins:LCM("],
      ["Phần nguyên (Int)", "ins:Int("],
      ["Làm tròn (Rnd)", "ins:Rnd("],
    ],
  ],
  [
    "Góc, lượng giác",
    [
      ["° ' \" độ phút giây", "ins:°"],
      ["sin⁻¹", "ins:sin⁻¹("],
      ["cos⁻¹", "ins:cos⁻¹("],
      ["tan⁻¹", "ins:tan⁻¹("],
    ],
  ],
];

const isErr = (r: State["res"]): r is { err: string } => !!r && "err" in r;
/** after "=": an operation goes on from Ans, anything else starts anew */
function ready(s: State, goesOn: boolean): State {
  if (!s.res) return s;
  const row = goesOn && !isErr(s.res) ? [c("Ans")] : [];
  return { ...s, ...wipe, ed: blank(row) };
}
const GO_ON = new Set(["+", "-", "×", "÷", "!", "%", "P", "C'"]);

/** What stands just before the cursor and can go into a numerator: 12, 3x, (1+2). */
function takeBefore(e: Ed): [Ed, Row] {
  let taken: Row = [];
  let now = e;
  const before = () => {
    const r = now.path.reduce((q, [i, k]) => (q[i] as { s: Row[] }).s[k]!, now.row);
    return r.slice(0, now.pos);
  };
  const cut = (k: number) => {
    const list = before();
    taken = [...list.slice(-k), ...taken];
    for (let i = 0; i < k; i++) now = dropOne(now);
  };
  const list = before();
  const last = list.at(-1);
  if (last?.k === "c" && last.v === ")") {
    let deep = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i]!;
      if (n.k !== "c") continue;
      if (n.v === ")") deep++;
      else if (n.v.endsWith("(") && --deep === 0) {
        cut(list.length - i);
        break;
      }
    }
    return [now, taken];
  }
  let k = 0;
  while (k < list.length) {
    const n = list[list.length - 1 - k]!;
    const fits =
      n.k === "c"
        ? /^[\d.]$/.test(n.v) || VARS.includes(n.v) || ["π", "e", "Ans"].includes(n.v)
        : n.k !== "frac";
    if (!fits) break;
    k++;
  }
  if (k) cut(k);
  return [now, taken];
}
function dropOne(e: Ed): Ed {
  const go = (r: Row, path: Ed["path"]): Row => {
    const [f, ...rest] = path;
    if (!f) return r.filter((_, i) => i !== e.pos - 1);
    return r.map((n, i) =>
      i === f[0] && n.k !== "c"
        ? { ...n, s: n.s.map((q, j) => (j === f[1] ? go(q, rest) : q)) }
        : n,
    );
  };
  return { ...e, row: go(e.row, e.path), pos: e.pos - 1 };
}

function type(s: State, n: Node, goesOn = false): State {
  const t = ready(s, goesOn);
  if (n.k === "frac" && !s.res) {
    const [e, top] = takeBefore(t.ed);
    return { ...t, ed: putShape(e, top.length ? shape("frac", top) : n) };
  }
  return { ...t, ed: n.k === "c" ? put(t.ed, n) : putShape(t.ed, n) };
}
const SHAPES: Record<string, () => Node[]> = {
  frac: () => [shape("frac")],
  sqrt: () => [shape("sqrt")],
  cbrt: () => [shape("root", signs("3"))],
  root: () => [shape("root")],
  sq: () => [shape("pow", signs("2"))],
  cube: () => [shape("pow", signs("3"))],
  inv: () => [shape("pow", [c("neg"), c("1")])],
  pow: () => [shape("pow")],
  tenpow: () => [...signs("10"), shape("pow")],
  epow: () => [c("e"), shape("pow")],
  abs: () => [shape("abs")],
  logb: () => [shape("logb")],
  int: () => [shape("int")],
  diff: () => [shape("diff")],
  sum: () => [shape("sum")],
};
const POWERS = new Set(["sq", "cube", "inv", "pow"]);

// ---------- "=" ----------
function finish(s: State, row: Row, val: Val, note?: string): State {
  return {
    ...s,
    ed: blank(row),
    ans: val,
    res: { val, note },
    form: "std",
    back: 0,
    past: [...s.past, { row, val }].slice(-30),
  };
}
function equals(s: State, form: Form): State {
  if (s.define) return { ...s, ...wipe, define: null, fns: { ...s.fns, [s.define]: s.ed.row } };
  if (s.ask) return answer(s);
  if (s.lines) {
    const n = s.lines.all.length;
    return s.lines.at + 1 < n && !s.lines.list
      ? { ...s, form: "std", lines: { ...s.lines, at: s.lines.at + 1 } }
      : { ...s, form: "std", lines: null };
  }
  if (s.work.app !== "calc") return enter(s);
  if (!s.ed.row.length || isErr(s.res)) return s;
  // "=" once more after CALC, SOLVE asks again
  const v = valueOf(s.ed.row, env(s));
  if (typeof v === "string") return { ...s, res: { err: v } };
  return { ...finish(s, s.ed.row, v), form };
}
function begin(s: State, solving: boolean): State {
  const row = s.ed.row;
  if (s.work.app !== "calc" || !row.length || isErr(s.res)) return s;
  const all = lettersOf(row).sort((a, b) => VARS.indexOf(a) - VARS.indexOf(b));
  if (!all.length) return solving ? { ...s, res: { err: "Không có ẩn" } } : equals(s, "std");
  const x = all.includes("x") ? "x" : all[0]!;
  // the unknown last: its value is only where the search starts
  const letters = solving ? [...all.filter((v) => v !== x), x] : all;
  return { ...s, ...wipe, ask: { solve: solving, row, letters, i: 0 } };
}
function answer(s: State): State {
  const ask = s.ask!;
  let vars = s.vars;
  if (s.ed.row.length) {
    const v = valueOf(s.ed.row, env(s));
    if (typeof v === "string") return { ...s, res: { err: v } };
    vars = { ...vars, [ask.letters[ask.i]!]: v };
  }
  const next: State = { ...s, ...wipe, vars };
  if (ask.i + 1 < ask.letters.length) return { ...next, ask: { ...ask, i: ask.i + 1 } };
  const done: State = { ...next, ask: null, ed: blank(ask.row) };
  const [l, r] = sides(ask.row);
  if (!ask.solve) {
    const e = env(done);
    const v = valueOf(l, e);
    if (typeof v === "string") return { ...done, res: { err: v } };
    return finish(done, ask.row, v);
  }
  const x = ask.letters.at(-1)!;
  const gap = (n: number) => {
    const e = { ...env(done), vars: { ...vars, [x]: { n, x: null } } };
    const [a, b] = [valueOf(l, e), valueOf(r, e)];
    return typeof a === "string" || typeof b === "string" ? NaN : a.n - b.n;
  };
  for (const side of [l, r]) {
    const v = valueOf(side, env(done));
    if (v === "Syntax ERROR") return { ...done, res: { err: v } };
  }
  const n = solve(gap, (vars[x] ?? int(0)).n);
  if (n === null) return { ...done, res: { err: "Không tìm được nghiệm" } };
  const val: Val = Number.isInteger(n) && Math.abs(n) < 1e15 ? int(n) : { n, x: null };
  const left = Math.abs(gap(n)) < 1e-9 ? 0 : gap(n);
  return {
    ...finish(done, ask.row, val, `${x}|${left}`),
    vars: { ...vars, [x]: val },
  };
}

// ---------- the other apps ----------
const zeros = (r: number, k: number) =>
  Array.from({ length: r }, () => Array.from({ length: k }, () => int(0)));
function open(s: State, work: Work): State {
  return { ...s, ...wipe, work, ask: null, define: null, menu: null, mod: "" };
}
function enter(s: State): State {
  const w = s.work;
  if (w.app === "calc") return s;
  if (w.app === "table") {
    if (w.rows) return { ...s, work: { ...w, rows: null, field: 0 }, ed: blank(s.fns.f) };
    if (w.field < 2) {
      const fns = { ...s.fns, [w.field ? "g" : "f"]: s.ed.row };
      if (!w.field && !s.ed.row.length) return s;
      const bad = s.ed.row.length ? valueOf(s.ed.row, env(s)) : "";
      if (bad === "Syntax ERROR") return { ...s, res: { err: bad } };
      return {
        ...s,
        ...wipe,
        fns,
        work: { ...w, field: w.field + 1 },
        ed: blank(w.field ? [] : s.fns.g),
      };
    }
    let range = w.range;
    if (s.ed.row.length) {
      const v = valueOf(s.ed.row, env(s));
      if (typeof v === "string") return { ...s, res: { err: v } };
      range = range.map((q, i) => (i === w.field - 2 ? v : q)) as typeof range;
    }
    if (w.field < 4) return { ...s, ...wipe, work: { ...w, range, field: w.field + 1 } };
    const [from, to, step] = range;
    const count = step.n ? Math.floor((to.n - from.n) / step.n + 1e-9) + 1 : 0;
    if (count < 1 || count > 45)
      return { ...s, res: { err: count > 45 ? "Quá 45 dòng" : "Khoảng không hợp lệ" } };
    const both = s.fns.g.length > 0;
    const rows: { x: Val; y: (Val | null)[] }[] = [];
    let x = from;
    for (let i = 0; i < count; i++) {
      const at = { ...env(s), vars: { ...s.vars, x } };
      const y = [s.fns.f, ...(both ? [s.fns.g] : [])].map((f) => {
        const v = valueOf(f, at);
        return typeof v === "string" ? null : v;
      });
      rows.push({ x, y });
      x = sub(x, { n: -step.n, x: step.x && step.x.map((t) => ({ ...t, n: -t.n })) });
    }
    return { ...s, ...wipe, work: { ...w, range, rows, at: 0 } };
  }
  // a cell of numbers
  const [r, k] = w.at;
  if (s.ed.row.length) {
    const v = valueOf(s.ed.row, env(s));
    if (typeof v === "string") return { ...s, res: { err: v } };
    const cells = w.cells.map((q, i) => (i === r ? q.map((o, j) => (j === k ? v : o)) : q));
    if (w.app === "stat") {
      // down the column, as on the real one; a new row waits at the end
      const more = r + 1 === cells.length && k === 0 && cells.length < 80;
      return {
        ...s,
        ...wipe,
        work: {
          ...w,
          cells: more ? [...cells, [int(0), int(1)]] : cells,
          at: [Math.min(r + 1, cells.length - (more ? 0 : 1)), k],
        },
      };
    }
    const last = k + 1 === q0(cells);
    const at: [number, number] = !last ? [r, k + 1] : r + 1 < cells.length ? [r + 1, 0] : [r, k];
    return { ...s, ...wipe, work: { ...w, cells, at } };
  }
  return results(s);
}
const q0 = (cells: Val[][]) => cells[0]!.length;
const lines = (s: State, all: Line[], list = false): State => ({
  ...s,
  ...wipe,
  lines: { all, at: 0, list },
});
export const UNKNOWNS = ["x", "y", "z", "t"];
function results(s: State): State {
  const w = s.work;
  const bad = (err: string): State => ({ ...s, res: { err } });
  try {
    if (w.app === "stat") {
      // the empty row at the end is not a value
      const list = statistics(w.cells.slice(0, -1).map(([x, f]) => ({ x: x!, f: f!.n })));
      return list
        ? lines(
            s,
            list.map(([label, v]) => ({ label, parts: [v] })),
            true,
          )
        : bad("Chưa có số liệu");
    }
    if (w.app !== "eq") return s;
    if (w.kind === "sys") {
      const v = system(w.cells);
      if (v === "none") return lines(s, [{ label: "", parts: ["Hệ vô nghiệm"] }]);
      if (v === "many") return lines(s, [{ label: "", parts: ["Hệ có vô số nghiệm"] }]);
      return lines(
        s,
        v.map((q, i) => ({ label: UNKNOWNS[i]!, parts: [q] })),
      );
    }
    const k = w.cells[0]!;
    if (isZero(k[0]!)) return bad("Math ERROR");
    if (w.kind === "ineq") {
      const parts = inequality(k, w.sign);
      const wide = w.sign === "≥" || w.sign === "≤";
      const lt = wide ? "≤" : "<";
      if (!parts.length) return lines(s, [{ label: "", parts: ["Vô nghiệm"] }]);
      return lines(
        s,
        parts.map(({ from, to }): Line => ({
          label: "",
          parts:
            !from && !to
              ? ["Mọi số thực x"]
              : from && to
                ? from.n === to.n
                  ? ["x=", from]
                  : [from, `${lt}x${lt}`, to]
                : from
                  ? [`x${wide ? "≥" : ">"}`, from]
                  : [`x${lt}`, to!],
        })),
        true,
      );
    }
    const roots = polyRoots(k);
    const SUB = ["₁", "₂", "₃", "₄"];
    const all: Line[] = roots.map((r, i) => ({
      label: roots.length > 1 ? `x${SUB[i]}` : "x",
      parts: r.im
        ? [
            ...(isZero(r.re) ? [] : [r.re]),
            r.im.n < 0 ? "-" : isZero(r.re) ? "" : "+",
            ...(Math.abs(Math.abs(r.im.n) - 1) < 1e-12 ? [] : [abs(r.im)]),
            "i",
          ]
        : [r.re],
    }));
    // the top or the bottom of the parabola, the two bends of the cubic
    if (w.n === 2) {
      const x = polyRoots(slope(k))[0]!.re;
      const kind = k[0]!.n > 0 ? "nhỏ nhất" : "lớn nhất";
      all.push(
        { label: `x để y ${kind}`, parts: [x] },
        { label: `y ${kind}`, parts: [valueAt(k, x)] },
      );
    }
    if (w.n === 3) {
      const bends = polyRoots(slope(k)).filter((r) => !r.im);
      if (bends.length === 2)
        bends
          .sort((a, b) => valueAt(k, b.re).n - valueAt(k, a.re).n)
          .forEach((r, i) =>
            all.push(
              { label: i ? "x cực tiểu" : "x cực đại", parts: [r.re] },
              { label: i ? "y cực tiểu" : "y cực đại", parts: [valueAt(k, r.re)] },
            ),
          );
    }
    return lines(s, all);
  } catch {
    return bad("Math ERROR");
  }
}
/** The number on the screen now, for S⇔D, STO, M+. */
function shown(s: State): Val | null {
  if (s.lines)
    return s.lines.all[s.lines.at]?.parts.find((p): p is Val => typeof p !== "string") ?? null;
  if (s.res) return isErr(s.res) ? null : s.res.val;
  const v = s.work.app === "calc" && s.ed.row.length ? valueOf(s.ed.row, env(s)) : null;
  return typeof v === "string" ? null : v;
}

function move(s: State, way: "left" | "right" | "up" | "down"): State {
  if (s.lines) {
    if (way === "left" || way === "right") return s;
    const at = s.lines.at + (way === "down" ? 1 : -1);
    return at < 0 || at >= s.lines.all.length
      ? s
      : { ...s, form: "std", lines: { ...s.lines, at } };
  }
  const by = way === "down" || way === "right" ? 1 : -1;
  const w = s.work;
  if (!s.define && w.app === "table" && w.rows) {
    return way === "up" || way === "down"
      ? { ...s, work: { ...w, at: Math.max(0, Math.min(w.rows.length - 1, w.at + by)) } }
      : s;
  }
  if (!s.define && (w.app === "eq" || w.app === "stat") && !s.ed.row.length) {
    const [r, k] = w.at;
    const at: [number, number] =
      way === "up" || way === "down"
        ? [Math.max(0, Math.min(w.cells.length - 1, r + by)), k]
        : [r, Math.max(0, Math.min(q0(w.cells) - 1, k + by))];
    return { ...s, res: null, work: { ...w, at } };
  }
  if (s.res && (way === "left" || way === "right")) {
    // back to what was typed
    const row = s.ed.row;
    return {
      ...s,
      res: null,
      form: "std",
      ed: { row, path: [], pos: way === "left" ? row.length : 0 },
    };
  }
  if (way === "left") return { ...s, ed: left(s.ed) ?? { ...blank(s.ed.row) } };
  if (way === "right") return { ...s, ed: right(s.ed) ?? { row: s.ed.row, path: [], pos: 0 } };
  const inside = s.res ? null : vertical(s.ed, by);
  if (inside) return { ...s, ed: inside };
  if (!s.define && w.app === "table" && w.field > 0 && way === "up")
    return {
      ...s,
      ...wipe,
      work: { ...w, field: w.field - 1 },
      ed: blank(w.field === 1 ? s.fns.f : w.field === 2 ? s.fns.g : []),
    };
  if (w.app !== "calc" || s.ask || s.define) return s;
  const back = s.back - by + (s.res && !s.back && way === "up" ? 1 : 0);
  if (back < 1 || back > s.past.length) return s;
  const old = s.past[s.past.length - back]!;
  return { ...s, back, ed: blank(old.row), res: { val: old.val }, form: "std" };
}

/** What a key does now; the keys carry these words. */
export function act(s: State, a: Act): State {
  if (a === "on")
    return s.on
      ? { ...s, ...wipe, menu: null, ask: null, define: null, mod: "" }
      : { ...s, on: true };
  if (!s.on) return s;
  if (a === "off")
    return { ...s, ...wipe, on: false, menu: null, ask: null, define: null, mod: "" };
  if (a === "shift" || a === "alpha") return { ...s, mod: s.mod === a ? "" : a };
  if (s.menu) return inMenu({ ...s, mod: "" }, a);
  const keep = s.mod;
  s = { ...s, mod: "" };
  if (a.startsWith("ins:") && VARS.includes(a.slice(4)) && (keep === "sto" || keep === "rcl"))
    return memory(s, keep, a.slice(4));

  // while a value or a table is on the screen, typing begins anew
  if (
    s.lines &&
    !/^(left|right|up|down|eq|approx|sd|form|format|mixed|dms|eng|sto|ac|back|home|settings)/.test(
      a,
    )
  )
    s = { ...s, ...wipe };
  if (isErr(s.res) && (a === "ac" || a === "back"))
    return { ...s, ...(s.work.app === "calc" ? wipe : { res: null, ed: blank() }) };

  if (a.startsWith("ins:")) {
    const v = a.slice(4);
    if (v === "°" && s.res && !isErr(s.res))
      return { ...s, form: s.form === "dms" ? "std" : "dms" };
    if (s.work.app === "table" && s.work.rows && !s.define) return s;
    return type(s, c(v), GO_ON.has(v));
  }
  if (SHAPES[a]) {
    if (s.work.app === "table" && s.work.rows && !s.define) return s;
    const [first, ...rest] = SHAPES[a]!();
    let t = type(s, first!, POWERS.has(a));
    for (const n of rest) t = type(t, n);
    return t;
  }
  if (a.startsWith("form:")) return shown(s) ? { ...s, form: a.slice(5) as Form } : s;
  if (a.startsWith("app:")) return start(s, a.slice(4));
  if (a.startsWith("sys:")) {
    const n = Number(a.slice(4));
    return open(s, { app: "eq", kind: "sys", n, sign: ">", cells: zeros(n, n + 1), at: [0, 0] });
  }
  if (a.startsWith("poly:")) {
    const n = Number(a.slice(5));
    return open(s, { app: "eq", kind: "poly", n, sign: ">", cells: zeros(1, n + 1), at: [0, 0] });
  }
  if (a.startsWith("ineq:")) {
    const [n, sign] = a.slice(5).split(":");
    if (!sign)
      return menu(
        s,
        "Dấu của bất phương trình",
        ([">", "<", "≥", "≤"] as const).map((q): Item => [
          `${n === "2" ? "ax²+bx+c" : n === "3" ? "ax³+bx²+cx+d" : "ax⁴+bx³+cx²+dx+e"} ${q} 0`,
          `ineq:${n}:${q}`,
        ]),
      );
    return open(s, {
      app: "eq",
      kind: "ineq",
      n: Number(n),
      sign: sign as Sign,
      cells: zeros(1, Number(n) + 1),
      at: [0, 0],
    });
  }
  if (a.startsWith("deg:")) return { ...s, ...wipe, deg: a === "deg:1" };
  if (a.startsWith("fix:")) return { ...s, fix: a === "fix:" ? null : Number(a.slice(4)) };
  if (a.startsWith("cat:")) return menu(s, ...CATALOG[Number(a.slice(4))]!);
  if (a.startsWith("var:")) {
    const v = a.slice(4);
    return menu(s, `Biến ${v}`, [
      ["Gọi ra", `rcl:${v}`],
      ["Lưu kết quả vào", `sto:${v}`],
    ]);
  }
  if (a.startsWith("sto:") || a.startsWith("rcl:"))
    return memory(s, a.slice(0, 3) as "sto" | "rcl", a.slice(4));
  if (a.startsWith("def:")) {
    const f = a.slice(4) as "f" | "g";
    return { ...s, ...wipe, define: f, ed: blank(s.fns[f]) };
  }
  switch (a) {
    case "left":
    case "right":
    case "up":
    case "down":
      return move(s, a);
    case "del":
      if (isErr(s.res)) return { ...s, res: null };
      if (s.res || s.lines) return s;
      return { ...s, ed: erase(s.ed) };
    case "ac":
    case "back":
      if (s.ask) return { ...s, ...wipe, ask: null, ed: blank(s.ask.row) };
      if (s.define) return { ...s, ...wipe, define: null };
      if (s.lines) return { ...s, ...wipe };
      if (s.work.app === "table" && s.work.rows)
        return { ...s, ...wipe, work: { ...s.work, rows: null, field: 0 }, ed: blank(s.fns.f) };
      return { ...s, ...wipe };
    case "eq":
    case "ok":
      return equals(s, "std");
    case "approx":
      return equals(s, "dec");
    case "sd":
      return shown(s) ? { ...s, form: s.form === "std" ? "dec" : "std" } : s;
    case "mixed":
      return shown(s) ? { ...s, form: s.form === "mixed" ? "std" : "mixed" } : s;
    case "fact":
      return shown(s) ? { ...s, form: s.form === "factor" ? "std" : "factor" } : s;
    case "eng":
      return shown(s) ? { ...s, form: s.form === "eng" ? "std" : "eng" } : s;
    case "calc":
      return begin(s, false);
    case "solve":
      return begin(s, true);
    case "sto":
      return { ...s, mod: shown(s) ? "sto" : "" };
    case "rcl":
      return { ...s, mod: "rcl" };
    case "mplus":
    case "mminus": {
      const v = shown(s);
      if (!v) return s;
      const t = !s.res && s.work.app === "calc" && s.ed.row.length ? equals(s, "std") : s;
      const was = s.vars["M"] ?? int(0);
      const M = a === "mplus" ? sub(was, sub(int(0), v)) : sub(was, v);
      return { ...t, vars: { ...t.vars, M } };
    }
    case "home":
      return menu(s, s.model === "580" ? "MENU" : "HOME", APPS);
    case "format":
      return shown(s) ? menu(s, "FORMAT", FORMS) : s;
    case "catalog":
      return menu(
        s,
        "CATALOG",
        CATALOG.map(([t], i): Item => [t, `cat:${i}`]),
      );
    case "settings":
      return menu(s, "Cài đặt", [
        [`Góc: độ${s.deg ? " ✓" : ""}`, "deg:1"],
        [`Góc: radian${s.deg ? "" : " ✓"}`, "deg:0"],
        [`Hiện đủ chữ số${s.fix === null ? " ✓" : ""}`, "fix:"],
        ...[1, 2, 3, 4].map((n): Item => [
          `Làm tròn ${n} chữ số thập phân${s.fix === n ? " ✓" : ""}`,
          `fix:${n}`,
        ]),
        ["Xóa hết bộ nhớ", "reset"],
      ]);
    case "reset":
      return { ...fresh(s.model) };
    case "tools":
    case "optn":
      return menu(
        s,
        a === "optn" ? "OPTN" : "TOOLS",
        [
          ...(s.work.app === "calc"
            ? ([
                ["CALC: thay số vào biểu thức", "calc"],
                ["SOLVE: dò nghiệm", "solve"],
                ["Dấu =", "ins:="],
              ] as Item[])
            : []),
          ...(s.work.app === "stat"
            ? ([
                ["Tính các số đặc trưng", "results"],
                ["Xóa số liệu", "app:stat"],
              ] as Item[])
            : []),
          ...(a === "optn" ? CATALOG.map(([t], i): Item => [t, `cat:${i}`]) : []),
        ].concat(
          s.work.app === "calc" || s.work.app === "stat" || a === "optn"
            ? []
            : ([["CATALOG", "catalog"]] as Item[]),
        ),
      );
    case "results":
      return results({ ...s, ...wipe });
    case "variable":
      return menu(
        s,
        "Biến nhớ",
        [...VARS].map((v): Item => [`${v}`, `var:${v}`]),
      );
    case "function":
      return menu(s, "Hàm số", [
        ["f(x)", "ins:f("],
        ["g(x)", "ins:g("],
        ["Đặt f(x) = …", "def:f"],
        ["Đặt g(x) = …", "def:g"],
      ]);
    default:
      return s;
  }
}
function memory(s: State, how: "sto" | "rcl", v: string): State {
  if (how === "rcl") {
    const t = ready(s, false);
    return { ...t, ed: put(t.ed, c(v)) };
  }
  const val = shown(s);
  if (!val) return s;
  const t = !s.res && !s.lines ? equals(s, "std") : s;
  return { ...t, vars: { ...t.vars, [v]: val } };
}
function start(s: State, app: string): State {
  switch (app) {
    case "table":
      return {
        ...open(s, { app: "table", field: 0, range: [int(1), int(5), int(1)], rows: null, at: 0 }),
        ed: blank(s.fns.f),
      };
    case "eq":
      return menu(s, "Phương trình, hệ", [
        ["Hệ 2 ẩn", "sys:2"],
        ["Hệ 3 ẩn", "sys:3"],
        ["Hệ 4 ẩn", "sys:4"],
        ["Phương trình bậc 2", "poly:2"],
        ["Phương trình bậc 3", "poly:3"],
        ["Phương trình bậc 4", "poly:4"],
      ]);
    case "ineq":
      return menu(s, "Bất phương trình", [
        ["Bậc 2", "ineq:2"],
        ["Bậc 3", "ineq:3"],
        ["Bậc 4", "ineq:4"],
      ]);
    case "stat":
      return open(s, { app: "stat", cells: [[int(0), int(1)]], at: [0, 0] });
    default:
      return open(s, { app: "calc" });
  }
}
function inMenu(s: State, a: Act): State {
  const m = s.menu!;
  const n = m.items.length;
  const pick = (i: number) => {
    const item = m.items[i];
    return item ? act({ ...s, menu: null }, item.act) : s;
  };
  if (a.startsWith("pick:")) return pick(Number(a.slice(5)));
  if (/^ins:[1-9]$/.test(a)) return pick(Number(a.slice(4)) - 1);
  if (a === "eq" || a === "ok") return pick(m.at);
  if (a === "down" || a === "right") return { ...s, menu: { ...m, at: (m.at + 1) % n } };
  if (a === "up" || a === "left") return { ...s, menu: { ...m, at: (m.at + n - 1) % n } };
  if (a === "ac" || a === "back" || a === "del") return { ...s, menu: null };
  if (a === "home" || a === "settings") return act({ ...s, menu: null }, a);
  return s;
}
/** The row of a line of an answer. */
export const lineRow = (l: Line, form: Form, fix: number | null): Row =>
  l.parts.flatMap((p) =>
    typeof p === "string" ? (/ /.test(p) ? [c(p)] : signs(p)) : show(p, form, fix),
  );
