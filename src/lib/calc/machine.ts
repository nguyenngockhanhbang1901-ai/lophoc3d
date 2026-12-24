// The pocket calculator itself: what each key does. Pure, so that it can be tried without a screen.
import { baseValue, type Base } from "./basen";
import { DISTS, sample, type Point } from "./dist";
import { CalcError, int, isZero, sub, type Val } from "./exact";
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
  verify,
  vertical,
  type Ed,
  type Env,
  type Node,
  type Row,
  type Unit,
} from "./expr";
import { APPS, menuOf, type Menu } from "./menus";
import { FMT, decimal, show, type Fmt, type Form } from "./show";
import { inequality, polyRoots, slope, system, valueAt, type Sign } from "./solve";
import { gAdd, gSub, matrix } from "./value";

export type Model = "580" | "880";
export type Act = string;
/** a line of an answer: words and values, the values told in the chosen form */
export interface Line {
  label: string;
  parts: (string | Val)[];
}
export type Mode = "calc" | "cx" | "base" | "mat" | "vec" | "verify" | "stat" | "solver";
export type Work =
  | { app: "calc"; mode: Mode; base: Base }
  | {
      app: "eq";
      kind: "sys" | "poly" | "ineq";
      n: number;
      sign: Sign;
      cells: Val[][];
      at: [number, number];
    }
  | { app: "stat"; at: [number, number] }
  /** MatA…, VctA… being filled */
  | { app: "grid"; name: string; cells: Val[][]; at: [number, number] }
  /** a few named numbers and what comes of them */
  | { app: "form"; id: string; title: string; labels: string[]; cells: Val[]; at: number }
  | { app: "dlist"; dist: string; xs: Val[]; at: number; ps: (Val | null)[] | null }
  | {
      app: "table";
      /** −1 nothing yet, 0 f(x), 1 g(x), 2 start, 3 end, 4 step */
      field: number;
      range: [Val, Val, Val];
      rows: { x: Val; y: (Val | null)[] }[] | null;
      at: number;
    }
  | {
      app: "sheet";
      cells: Record<string, Row>;
      at: [number, number];
      clip: { from: string; cut: boolean } | null;
      fill: Fill | null;
      grab: Ed | null;
    }
  | {
      app: "box";
      kind: "dice" | "coin";
      n: number;
      out: number[][];
      freq: boolean;
      at: number;
    }
  | { app: "box"; kind: "line"; sets: { type: number; a: Val; b: Val }[] }
  | { app: "box"; kind: "circle"; type: string; a: Val; b: Val | null };
interface Fill {
  kind: "f" | "v";
  what: Row | null;
}
export interface Settings {
  /** MathI/MathO, MathI/DecimalO, LineI/LineO, LineI/DecimalO */
  io: number;
  unit: Unit;
  num: Fmt["num"];
  eng: boolean;
  mixed: boolean;
  polar: boolean;
  freq: boolean;
  roots: boolean;
  two: boolean;
  rec: boolean;
  comma: boolean;
  sep: boolean;
  /** the lists in English */
  en: boolean;
  /** the table with g(x) alone (880) */
  only: boolean;
  /** the spreadsheet tells the value of the cell, not its formula */
  val: boolean;
}
export interface State {
  model: Model;
  on: boolean;
  mod: "" | "shift" | "alpha" | "sto" | "rcl";
  /** INS: the next shape takes in what stands behind the cursor */
  ins: boolean;
  set: Settings;
  form: Form;
  /** how many times ENG was pressed again */
  step: number;
  vars: Record<string, Val>;
  mats: Record<string, Val>;
  stat: { kind: string; cells: Val[][] };
  fns: { f: Row; g: Row };
  ans: Val;
  pre: Val;
  verify: boolean;
  work: Work;
  /** the list the present work was chosen from */
  last: string;
  ed: Ed;
  undo: Ed | null;
  res: { val: Val; note?: string | undefined; more?: number | undefined } | { err: string } | null;
  past: { row: Row; val: Val }[];
  /** how far back in the past; 0 is now */
  back: number;
  ask: { kind: "calc" | "solve" | "edit"; row: Row; letters: string[]; i: number } | null;
  /** f(x) or g(x) being set */
  define: "f" | "g" | null;
  menu: {
    title: string;
    items: { label: string; act: Act }[];
    at: number;
    /** how many stand on each page, numbered from `first`; none: arrows and OK */
    pages: number[];
    /** the number of the first item: "2 ẩn" is chosen with 2 */
    first: number;
    /** columns side by side */
    wide: number;
    /** the first menu: pictures */
    apps: boolean;
    from: State["menu"];
  } | null;
  lines: { all: Line[]; at: number; list: boolean } | null;
  /** kept from one question to the next: the x of a list, sets on the number line, the cell left */
  carry: {
    xs?: Val[];
    sets?: { type: number; a: Val; b: Val }[];
    from?: [number, number];
  };
}
export const SETTINGS: Settings = {
  io: 0,
  unit: "d",
  num: { k: "norm", n: 1 },
  eng: false,
  mixed: false,
  polar: false,
  freq: false,
  roots: true,
  two: true,
  rec: true,
  comma: false,
  sep: false,
  en: false,
  only: false,
  val: false,
};
export const fresh = (model: Model): State => ({
  model,
  on: true,
  mod: "",
  ins: false,
  set: SETTINGS,
  form: "std",
  step: 0,
  vars: {},
  mats: {},
  stat: { kind: "one", cells: [[int(0), int(0), int(1)]] },
  fns: { f: [], g: [] },
  ans: int(0),
  pre: int(0),
  verify: false,
  work: { app: "calc", mode: "calc", base: 10 },
  last: "eq",
  ed: blank(),
  undo: null,
  res: null,
  past: [],
  back: 0,
  ask: null,
  define: null,
  menu: null,
  lines: null,
  carry: {},
});
export const fmtOf = (s: State): Fmt => ({
  ...FMT,
  num: s.set.num,
  mixed: s.set.mixed,
  eng: s.set.eng,
  sep: s.set.sep,
  polar: s.set.polar,
  unit: s.set.unit,
  step: s.step,
});
export const firstForm = (s: State): Form => (s.set.io % 2 ? "dec" : "std");

function points(s: State): Point[] {
  // the empty row at the end is not a value
  return s.stat.cells
    .slice(0, -1)
    .map(([x, y, f]) => ({ x: x!, y: y!, f: s.set.freq ? f!.n : 1 }))
    .filter((p) => p.f);
}
function env(s: State): Env {
  const mode = s.work.app === "calc" ? s.work.mode : "";
  let stat: Env["stat"];
  if (mode === "stat") {
    try {
      stat = sample(s.stat.kind, points(s));
    } catch {
      stat = undefined;
    }
  }
  return {
    unit: s.set.unit,
    vars: s.vars,
    ans: s.ans,
    pre: s.pre,
    fns: s.fns,
    cx: mode === "cx",
    old: s.model === "580",
    mats: s.mats,
    stat,
  };
}
/** The value of a row, as the present work understands it. */
function value(s: State, row: Row): Val | string {
  const w = s.work;
  if (w.app === "calc" && !s.ask && !s.define) {
    if (w.mode === "base") {
      try {
        const n = baseValue(row, w.base, s.ans.n);
        return { ...int(n) };
      } catch (e) {
        return e instanceof CalcError ? e.message : "Math ERROR";
      }
    }
    const compared = row.some((n) => n.k === "c" && ["=", "≠", ">", "<", "≥", "≤"].includes(n.v));
    // …▸r∠θ only says how to show it
    if (w.mode === "cx" && turned(row)) return valueOf(row.slice(0, -1), env(s));
    if (w.mode === "verify" || (s.verify && compared)) return verify(row, env(s));
  }
  return valueOf(row, env(s));
}
const turned = (row: Row): Form | null => {
  const n = row.at(-1);
  return n?.k !== "c" ? null : n.v === "▸r∠θ" ? "polar" : n.v === "▸a+bi" ? "rect" : null;
};
const wipe = (s: State) => ({
  ed: blank(),
  res: null,
  lines: null,
  form: firstForm(s),
  step: 0,
  back: 0,
  ins: false,
});

// ---------- menus ----------
function list(s: State, m: Menu, apps = false): State {
  const { title, items, wide = 1, first = 1 } = m;
  const rest = Array.from({ length: Math.ceil(items.length / 4) }, (_, i) =>
    Math.min(4, items.length - 4 * i),
  );
  return {
    ...s,
    mod: "",
    menu: {
      title,
      at: 0,
      items: items.map(([label, act]) => ({ label, act })),
      pages: s.model === "880" || m.plain ? [] : (m.pages ?? rest),
      first,
      wide,
      apps,
      from: s.menu,
    },
  };
}
/** The page an item stands on: its number, its first item, the one after its last. */
export function pageOf(m: NonNullable<State["menu"]>): [number, number, number] {
  let from = 0;
  for (let i = 0; i < m.pages.length; i++) {
    const to = from + m.pages[i]!;
    if (m.at < to) return [i, from, to];
    from = to;
  }
  return [0, 0, m.items.length];
}
function openMenu(s: State, name: string): State {
  const v = name === "format" ? shown(s) : null;
  const q = v?.x?.length === 1 && !v.im && v.x[0]!.r === 1n && !v.x[0]!.p ? v.x[0]! : null;
  const m = menuOf(name, s, {
    prime: !!v && !v.im && Number.isInteger(v.n) && v.n > 1 && v.n < 1e10,
    loops: !!q && !v!.im && textDiffers(v!),
    fraction: !!q && q.d > 1n,
  });
  return m ? list(s, m) : s;
}

const isErr = (r: State["res"]): r is { err: string } => !!r && "err" in r;
const fail = (s: State, err: string): State => ({ ...s, res: { err } });
/** after "=": an operation goes on from Ans, anything else starts anew */
function ready(s: State, goesOn: boolean): State {
  if (!s.res) return s;
  const last = isErr(s.res) ? null : s.res.val;
  const row = goesOn && last ? [c(last.m ? (last.vec ? "VctAns" : "MatAns") : "Ans")] : [];
  return { ...s, ...wipe(s), ed: blank(row) };
}
const GO_ON =
  /^(\+|-|×|÷|÷R|•|!|%|P|C'|∠|°ʹ|ʳ|ᵍ|and|or|xor|xnor|▸r∠θ|▸a\+bi|=|≠|>|<|≥|≤|u:.*|v:.*)$/;

const inner = (e: Ed): Row => e.path.reduce((q, [i, k]) => (q[i] as { s: Row[] }).s[k]!, e.row);
/** What stands just before the cursor and can go into a numerator: 12, 3x, (1+2). */
function takeBefore(e: Ed): [Ed, Row] {
  const all = inner(e).slice(0, e.pos);
  const last = all.at(-1);
  let k = 0;
  if (last?.k === "c" && last.v === ")") {
    let deep = 0;
    for (let i = all.length - 1; i >= 0; i--) {
      const n = all[i]!;
      if (n.k !== "c") continue;
      if (n.v === ")") deep++;
      else if (n.v.endsWith("(") && --deep === 0) {
        k = all.length - i;
        break;
      }
    }
  } else while (k < all.length && operand(all[all.length - 1 - k]!)) k++;
  return [cut(e, e.pos - k, k), all.slice(all.length - k)];
}
const operand = (n: Node) =>
  n.k === "c"
    ? /^[\d.]$/.test(n.v) || VARS.includes(n.v) || ["π", "e", "i", "Ans", "PreAns"].includes(n.v)
    : n.k !== "frac" && n.k !== "mixed";
/** What stands just behind the cursor, for INS: one number, one bracket or one shape. */
function takeAfter(e: Ed): [Ed, Row] {
  const all = inner(e).slice(e.pos);
  const n = all[0];
  let k = 0;
  if (n?.k === "c" && n.v.endsWith("(")) {
    let deep = 0;
    do {
      const v = all[k];
      if (v?.k === "c") deep += v.v.endsWith("(") ? 1 : v.v === ")" ? -1 : 0;
      k++;
    } while (deep && k < all.length);
  } else if (n && n.k !== "c") k = 1;
  else if (n) {
    while (all[k]?.k === "c" && /^[\d.]$/.test((all[k] as { v: string }).v)) k++;
    k ||= operand(n) ? 1 : 0;
  }
  return [cut(e, e.pos, k), all.slice(0, k)];
}
function cut(e: Ed, from: number, k: number): Ed {
  const go = (r: Row, path: Ed["path"]): Row => {
    const [f, ...rest] = path;
    if (!f) return [...r.slice(0, from), ...r.slice(from + k)];
    return r.map((n, i) =>
      i === f[0] && n.k !== "c"
        ? { ...n, s: n.s.map((q, j) => (j === f[1] ? go(q, rest) : q)) }
        : n,
    );
  };
  return { ...e, row: go(e.row, e.path), pos: from };
}

function type(s: State, n: Node, goesOn = false): State {
  const t = ready(s, goesOn);
  if (n.k !== "c" && s.ins && !s.res) {
    const [e, taken] = takeAfter(t.ed);
    const at = n.s.findIndex((r) => !r.length);
    if (taken.length && at >= 0)
      return {
        ...t,
        ins: false,
        ed: putShape(e, { ...n, s: n.s.map((r, i) => (i === at ? taken : r)) }),
      };
  }
  if (n.k === "frac" && !s.res) {
    const [e, top] = takeBefore(t.ed);
    return { ...t, ins: false, ed: putShape(e, top.length ? shape("frac", top) : n) };
  }
  return { ...t, ins: false, ed: n.k === "c" ? put(t.ed, n) : putShape(t.ed, n) };
}
const SHAPES: Record<string, () => Node[]> = {
  frac: () => [shape("frac")],
  mixedin: () => [shape("mixed")],
  rec: () => [shape("rec")],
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
  prod: () => [shape("prod")],
};
const POWERS = new Set(["sq", "cube", "inv", "pow"]);

// ---------- "=" ----------
/** sentences between ":" */
const statements = (row: Row): Row[] => {
  const out: Row[] = [[]];
  for (const n of row) {
    if (n.k === "c" && n.v === ":") out.push([]);
    else out.at(-1)!.push(n);
  }
  return out;
};
function finish(s: State, row: Row, val: Val, note?: string, more?: number): State {
  const mats = val.m ? { ...s.mats, [val.vec ? "VctAns" : "MatAns"]: val } : s.mats;
  let vars = s.vars;
  if (val.pair) {
    // Pol, Rec leave x and y; ÷R leaves E and F
    const [a, b] = val.pair as [[string, Val], [string, Val]];
    vars = b[0] === "R" ? { ...vars, E: a[1], F: b[1] } : { ...vars, x: a[1], y: b[1] };
  }
  const plain: Val = { ...val };
  delete plain.pair;
  return {
    ...s,
    ed: blank(row),
    mats,
    vars,
    ...(val.m ? {} : { pre: s.ans, ans: plain }),
    res: { val, note, more },
    form: firstForm(s),
    step: 0,
    back: 0,
    past: [...s.past, { row, val }].slice(-30),
  };
}
function equals(s: State, form: Form): State {
  if (s.define) {
    const t: State = { ...s, ...wipe(s), define: null, fns: { ...s.fns, [s.define]: s.ed.row } };
    return t.work.app === "table" && t.model === "880" && t.fns.f.length + t.fns.g.length
      ? tabulate(t)
      : t;
  }
  if (s.ask) return answer(s);
  if (s.lines) {
    const n = s.lines.all.length;
    return s.lines.at + 1 < n && !s.lines.list
      ? { ...s, form: firstForm(s), step: 0, lines: { ...s.lines, at: s.lines.at + 1 } }
      : { ...s, form: firstForm(s), step: 0, lines: null };
  }
  if (s.work.app !== "calc") return enter(s);
  if (!s.ed.row.length || isErr(s.res)) return s;
  if (s.work.mode === "solver") return begin(s, "solve");
  const was = s.res && "val" in s.res ? s.res.val : null;
  if (s.work.mode === "verify" && was?.t) {
    // after "Đúng", "=" takes the right side on to a new line
    const said = s.ed.row.flatMap((n, i) =>
      n.k === "c" && ["=", "≠", ">", "<", "≥", "≤"].includes(n.v) ? [i] : [],
    );
    if (said.length === 1)
      return { ...s, ...wipe(s), ed: blank([...s.ed.row.slice(said[0]! + 1), c("=")]) };
  }
  // "=" once more after CALC, SOLVE asks again
  const parts = statements(s.ed.row);
  const at = s.res?.more ?? 0;
  const v = value(s, parts[at]!);
  if (typeof v === "string") return fail(s, v);
  const next = at + 1 < parts.length ? at + 1 : undefined;
  return { ...finish(s, s.ed.row, v, undefined, next), form: turned(s.ed.row) ?? form };
}
function begin(s: State, kind: "calc" | "solve"): State {
  const row = s.ed.row;
  if (s.work.app !== "calc" || !row.length || isErr(s.res)) return s;
  const all = lettersOf(row).sort((a, b) => VARS.indexOf(a) - VARS.indexOf(b));
  if (kind === "calc") {
    if (!all.length) return equals(s, firstForm(s));
    return { ...s, ...wipe(s), ask: { kind, row, letters: all, i: 0 } };
  }
  // x, or the letter told after a comma: x²−a, a
  const tail = row.at(-1);
  const comma = row.at(-2);
  const told = tail?.k === "c" && comma?.k === "c" && comma.v === "," ? tail.v : null;
  const x = told ?? "x";
  if (!all.includes(x)) return fail(s, "Variable ERROR");
  // the unknown last: its value is only where the search starts
  const letters = [...all.filter((v) => v !== x), x];
  return { ...s, ...wipe(s), ask: { kind, row, letters, i: 0 } };
}
function answer(s: State): State {
  const ask = s.ask!;
  let vars = s.vars;
  if (s.ed.row.length) {
    const v = valueOf(s.ed.row, env(s));
    if (typeof v === "string") return fail(s, v);
    vars = { ...vars, [ask.letters[ask.i]!]: v };
  }
  const next: State = { ...s, ...wipe(s), vars };
  if (ask.kind === "edit") return { ...next, ask: null };
  if (ask.i + 1 < ask.letters.length) return { ...next, ask: { ...ask, i: ask.i + 1 } };
  const done: State = { ...next, ask: null, ed: blank(ask.row) };
  if (ask.kind === "calc") {
    const [l, r] = sides(ask.row);
    // A = B² + C gives the value of the right side
    const letter = l.length === 1 && ask.row.length > 2 && lettersOf(l).length === 1;
    const v = value(done, letter && r.length ? r : ask.row);
    return typeof v === "string" ? fail(done, v) : finish(done, ask.row, v);
  }
  const x = ask.letters.at(-1)!;
  const comma = ask.row.at(-2);
  const row = comma?.k === "c" && comma.v === "," ? ask.row.slice(0, -2) : ask.row;
  const [l, r] = sides(row);
  const gap = (n: number) => {
    const e = { ...env(done), cx: false, vars: { ...vars, [x]: { n, x: null } } };
    const [a, b] = [valueOf(l, e), valueOf(r, e)];
    return typeof a === "string" || typeof b === "string" ? NaN : a.n - b.n;
  };
  for (const side of [l, r]) {
    const v = valueOf(side, env(done));
    if (v === "Syntax ERROR") return fail(done, v);
  }
  const n = solve(gap, (vars[x] ?? int(0)).n);
  if (n === null) return fail(done, "Không tìm được nghiệm (Cannot Solve)");
  const val: Val = Number.isInteger(n) && Math.abs(n) < 1e15 ? int(n) : { n, x: null };
  const rest = Math.abs(gap(n)) < 1e-9 ? 0 : gap(n);
  return { ...finish(done, ask.row, val, `${x}|${rest}`), vars: { ...vars, [x]: val } };
}

// ---------- the other apps ----------
const zeros = (r: number, k: number) =>
  Array.from({ length: r }, () => Array.from({ length: k }, () => int(0)));
function open(s: State, work: Work, ed: Ed = blank()): State {
  return { ...s, ...wipe(s), work, ed, undo: null, ask: null, define: null, menu: null, mod: "" };
}
function tabulate(s: State): State {
  const w = s.work as Extract<Work, { app: "table" }>;
  const [from, to, step] = w.range;
  const both = s.set.two && !s.set.only && s.fns.g.length > 0;
  const count = step.n ? Math.floor((to.n - from.n) / step.n + 1e-9) + 1 : 0;
  const most = both ? 30 : 45;
  if (count < 1) return fail(s, "Range ERROR");
  if (count > most) return fail(s, `Range ERROR (nhiều nhất ${most} dòng)`);
  const rows: { x: Val; y: (Val | null)[] }[] = [];
  let x = from;
  for (let i = 0; i < count; i++) {
    const at = { ...env(s), vars: { ...s.vars, x } };
    const y = [
      ...(!s.set.only && (s.fns.f.length || !both) ? [s.fns.f] : []),
      ...(both || s.set.only ? [s.fns.g] : []),
    ].map((f) => {
      const v = valueOf(f, at);
      return typeof v === "string" ? null : v;
    });
    rows.push({ x, y });
    x = sub(x, sub(int(0), step));
  }
  return { ...s, ...wipe(s), work: { ...w, field: 0, rows, at: 0 } };
}
function enter(s: State): State {
  const w = s.work;
  const typed = s.ed.row.length ? value(s, s.ed.row) : null;
  switch (w.app) {
    case "calc":
      return s;
    case "table": {
      if (w.rows)
        return s.model === "880"
          ? s
          : { ...s, work: { ...w, rows: null, field: 0 }, ed: blank(s.fns.f) };
      if (w.field < 0) return s;
      if (w.field < 2) {
        if (!w.field && !s.ed.row.length) return s;
        if (typed === "Syntax ERROR") return fail(s, typed);
        const fns = { ...s.fns, [w.field ? "g" : "f"]: s.ed.row };
        const field = w.field === 0 && !s.set.two ? 2 : w.field + 1;
        return {
          ...s,
          ...wipe(s),
          fns,
          work: { ...w, field },
          ed: blank(field === 1 ? s.fns.g : []),
        };
      }
      if (typeof typed === "string") return fail(s, typed);
      const range = typed
        ? (w.range.map((q, i) => (i === w.field - 2 ? typed : q)) as typeof w.range)
        : w.range;
      const next: State = { ...s, ...wipe(s), work: { ...w, range } };
      return w.field < 4 ? { ...next, work: { ...w, range, field: w.field + 1 } } : tabulate(next);
    }
    case "form": {
      if (typeof typed === "string") return fail(s, typed);
      const cells = typed ? w.cells.map((v, i) => (i === w.at ? typed : v)) : w.cells;
      const next: State = { ...s, ...wipe(s), work: { ...w, cells } };
      return w.at + 1 < cells.length
        ? { ...next, work: { ...w, cells, at: w.at + 1 } }
        : outcome(next);
    }
    case "dlist": {
      if (w.ps) return { ...s, work: { ...w, ps: null, at: 0 } };
      if (typeof typed === "string") return fail(s, typed);
      if (!typed) return w.xs.length > 1 ? askFor(s, `dist:${w.dist}`, w.xs.slice(0, -1)) : s;
      const xs = w.xs.map((v, i) => (i === w.at ? typed : v));
      if (w.at + 1 === xs.length && xs.length < 45) xs.push(int(0));
      return { ...s, ...wipe(s), work: { ...w, xs, at: Math.min(w.at + 1, xs.length - 1) } };
    }
    case "stat": {
      if (typeof typed === "string") return fail(s, typed);
      if (!typed) return openMenu(s, "stat");
      const [r, k] = w.at;
      let cells = s.stat.cells.map((q, i) =>
        i === r ? q.map((o, j) => (j === k ? typed : o)) : q,
      );
      if (r + 1 === cells.length && cells.length < 160)
        cells = [...cells, [int(0), int(0), int(1)]];
      // down the column, as on the real one
      return {
        ...s,
        ...wipe(s),
        stat: { ...s.stat, cells },
        work: { ...w, at: [Math.min(r + 1, cells.length - 1), k] },
      };
    }
    case "sheet":
      return sheetEnter(s, w);
    case "box":
      return w.kind === "dice" || w.kind === "coin"
        ? { ...s, work: { ...w, freq: !w.freq, at: 0 } }
        : openMenu(s, w.kind === "line" ? "sets/add" : "circle");
    default: {
      // rows of numbers: coefficients, a matrix
      if (typeof typed === "string") return fail(s, typed);
      const [r, k] = w.at;
      if (!typed) {
        if (w.app === "eq") return results(s);
        const mats = { ...s.mats, [w.name]: matrix(w.cells, w.name.startsWith("Vct")) };
        return open(
          { ...s, mats },
          { app: "calc", mode: w.name.startsWith("Vct") ? "vec" : "mat", base: 10 },
        );
      }
      const cells = w.cells.map((q, i) => (i === r ? q.map((o, j) => (j === k ? typed : o)) : q));
      const last = k + 1 === cells[0]!.length;
      const at: [number, number] = !last ? [r, k + 1] : r + 1 < cells.length ? [r + 1, 0] : [r, k];
      return {
        ...s,
        ...wipe(s),
        ...(w.app === "grid" && {
          mats: { ...s.mats, [w.name]: matrix(cells, w.name.startsWith("Vct")) },
        }),
        work: { ...w, cells, at },
      };
    }
  }
}
const lines = (s: State, all: Line[], many = false): State => ({
  ...s,
  ...wipe(s),
  lines: { all, at: 0, list: many },
});
export const UNKNOWNS = ["x", "y", "z", "t"];
function results(s: State): State {
  const w = s.work;
  if (w.app !== "eq") return s;
  const say = (t: string) => lines(s, [{ label: "", parts: [t] }]);
  try {
    if (w.kind === "sys") {
      const v = system(w.cells);
      if (v === "none") return say("Vô nghiệm");
      if (v === "many") return say("Vô số nghiệm");
      return lines(
        s,
        v.map((q, i) => ({ label: UNKNOWNS[i]!, parts: [q] })),
      );
    }
    const k = w.cells[0]!;
    if (isZero(k[0]!)) return fail(s, "Math ERROR");
    if (w.kind === "ineq") {
      const parts = inequality(k, w.sign);
      const wide = w.sign === "≥" || w.sign === "≤";
      const lt = wide ? "≤" : "<";
      if (!parts.length) return say("Vô nghiệm");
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
    const every = polyRoots(k);
    const roots = s.set.roots ? every : every.filter((r) => !r.im);
    const SUB = ["₁", "₂", "₃", "₄"];
    const all: Line[] = roots.length
      ? roots.map((r, i) => ({
          label: roots.length > 1 ? `x${SUB[i]}` : "x",
          parts: [r.im ? { n: r.re.n, x: r.re.x, im: r.im } : r.re],
        }))
      : [{ label: "", parts: ["Không có nghiệm thực"] }];
    // the top or the bottom of the parabola, the two bends of the cubic
    if (w.n === 2) {
      const x = polyRoots(slope(k))[0]!.re;
      const kind = k[0]!.n > 0 ? "cực tiểu" : "cực đại";
      all.push({ label: `x ${kind}`, parts: [x] }, { label: `y ${kind}`, parts: [valueAt(k, x)] });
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
      else all.push({ label: "", parts: ["Không có cực trị"] });
    }
    return lines(s, all);
  } catch {
    return fail(s, "Math ERROR");
  }
}
function statistic(s: State, what: "results" | "reg"): State {
  try {
    const t = sample(s.stat.kind, points(s));
    if (what === "results")
      return lines(
        s,
        [...t.names].map(([label, v]) => ({ label, parts: [v] })),
        true,
      );
    const names = s.stat.kind === "quad" ? ["a", "b", "c"] : ["a", "b", "r"];
    return lines(
      s,
      names.map((label) => ({ label, parts: [t.get(label)] })),
      true,
    );
  } catch (e) {
    return fail(s, e instanceof CalcError ? e.message : "Math ERROR");
  }
}

// ---------- a few numbers asked for ----------
function askFor(s: State, id: string, xs?: Val[]): State {
  const [kind, arg = ""] = id.split(":") as [string, string];
  const form = (title: string, labels: string[], cells: Val[]): State =>
    open(s, { app: "form", id: xs ? `dlist:${arg}` : id, title, labels, cells, at: 0 });
  switch (kind) {
    case "ratio":
      return arg === "1"
        ? form("A:B = X:D", ["A", "B", "D"], [int(1), int(1), int(1)])
        : form("A:B = C:X", ["A", "B", "C"], [int(1), int(1), int(1)]);
    case "dist": {
      const d = DISTS[arg]!;
      if (!xs)
        return form(
          d.name,
          d.fields,
          d.first.map((n) => int(n)),
        );
      const t = form(
        d.name,
        d.fields.slice(1),
        d.first.slice(1).map((n) => int(n)),
      );
      return { ...t, carry: { xs } };
    }
    case "dlist":
      return open(s, { app: "dlist", dist: arg, xs: [int(0)], at: 0, ps: null });
    case "dice":
    case "coin":
      return form(
        kind === "dice" ? `Gieo ${arg} xúc xắc` : `Tung ${arg} đồng xu`,
        ["Số lần (1 đến 250)"],
        [int(10)],
      );
    case "line": {
      const t = Number(arg[0]);
      return form("Trục số", t < 5 ? ["a"] : ["a", "b"], t < 5 ? [int(0)] : [int(0), int(1)]);
    }
    case "circle":
      return arg === "clock"
        ? form("Mặt đồng hồ", ["Giờ (1 đến 12)"], [int(3)])
        : form(
            arg === "unit" ? "Đường tròn đơn vị" : "Nửa đường tròn",
            ["θ₁", "θ₂"],
            [int(s.set.unit === "r" ? 1 : 30), int(0)],
          );
    default:
      return s;
  }
}
function outcome(s: State): State {
  const w = s.work as Extract<Work, { app: "form" }>;
  const [kind, arg = ""] = w.id.split(":") as [string, string];
  const v = w.cells.map((q) => q.n);
  const back: State = { ...s, work: { ...w, at: 0 } };
  try {
    switch (kind) {
      case "ratio": {
        const [a, b, d] = w.cells as [Val, Val, Val];
        const zero = w.cells.some(isZero);
        if (zero) return fail(back, "Math ERROR");
        const x =
          arg === "1"
            ? valueOf([shape("frac", [c("A"), c("C")], [c("B")])], {
                ...env(s),
                vars: { A: a, B: b, C: d },
              })
            : valueOf([shape("frac", [c("B"), c("C")], [c("A")])], {
                ...env(s),
                vars: { A: a, B: b, C: d },
              });
        return typeof x === "string"
          ? fail(back, x)
          : { ...lines(back, [{ label: "X", parts: [x] }]), ans: x, pre: s.ans };
      }
      case "dist": {
        const p: Val = { n: Number(DISTS[arg]!.f(v).toPrecision(12)), x: null };
        return {
          ...lines(back, [{ label: arg === "inv" ? "xInv" : "p", parts: [p] }]),
          form: "dec",
          ans: p,
          pre: s.ans,
        };
      }
      case "dlist": {
        const xs = s.carry.xs ?? [];
        const ps = xs.map((x) => {
          try {
            return { n: Number(DISTS[arg]!.f([x.n, ...v]).toPrecision(12)), x: null };
          } catch {
            return null;
          }
        });
        return open(s, { app: "dlist", dist: arg, xs, at: 0, ps });
      }
      case "dice":
      case "coin": {
        const n = v[0]!;
        if (!Number.isInteger(n) || n < 1 || n > 250) return fail(back, "Số lần từ 1 đến 250");
        const one = () =>
          kind === "dice" ? 1 + Math.floor(Math.random() * 6) : Math.floor(Math.random() * 2);
        const out = Array.from({ length: n }, () => Array.from({ length: Number(arg) }, one));
        return open(s, { app: "box", kind, n: Number(arg), out, freq: false, at: 0 });
      }
      case "line": {
        const type = Number(arg[0]);
        const [a, b] = [w.cells[0]!, w.cells[1] ?? int(0)];
        if (type > 4 && a.n >= b.n) return fail(back, "Cần a < b");
        const had = s.carry.sets ?? [];
        const sets = [...(arg.endsWith("n") ? [] : had), { type, a, b }].slice(-3);
        return { ...open(s, { app: "box", kind: "line", sets }), carry: { sets } };
      }
      case "circle": {
        if (arg === "clock" && (!Number.isInteger(v[0]) || v[0]! < 1 || v[0]! > 12))
          return fail(back, "Giờ từ 1 đến 12");
        return open(s, {
          app: "box",
          kind: "circle",
          type: arg,
          a: w.cells[0]!,
          b: w.cells[1] && !isZero(w.cells[1]) ? w.cells[1] : null,
        });
      }
      default:
        return s;
    }
  } catch (e) {
    return fail(back, e instanceof CalcError ? e.message : "Math ERROR");
  }
}

// ---------- the spreadsheet ----------
export const COLS = "ABCDE";
export const cellName = ([r, k]: [number, number]) => `${COLS[k]}${r + 1}`;
type Sheet = Extract<Work, { app: "sheet" }>;
export function sheetValue(s: State, name: string, seen: string[] = []): Val | string | null {
  const cells = (s.work as Sheet).cells;
  const row = cells[name];
  if (!row) return null;
  if (seen.includes(name)) return "Circular ERROR";
  const first = row[0];
  const formula = first?.k === "c" && first.v === "=";
  let circular = false;
  const v = valueOf(formula ? row.slice(1) : row, {
    ...env(s),
    cell: (q) => {
      const soft = q.endsWith("?");
      const at = soft ? q.slice(0, -1) : q;
      if (Number(at.slice(1)) > 45 || Number(at.slice(1)) < 1) throw new CalcError("ERROR");
      const x = sheetValue(s, at, [...seen, name]);
      if (x === "Circular ERROR") circular = true;
      if (typeof x === "string") throw new CalcError(x);
      return x ?? (soft ? { n: NaN, x: null } : int(0));
    },
  });
  return circular ? "Circular ERROR" : v;
}
/** A formula moved by some rows and columns: A1 follows, $A$1 stays. */
export function shifted(row: Row, dr: number, dk: number): Row {
  const out: Row = [];
  for (let i = 0; i < row.length; i++) {
    const n = row[i]!;
    if (n.k !== "c") {
      out.push({ ...n, s: n.s.map((r) => shifted(r, dr, dk)) });
      continue;
    }
    const next = row[i + 1];
    const v = next?.k === "c" ? next.v : "";
    if (!/^[A-E]$/.test(n.v) || !(v === "$" || /^\d$/.test(v))) {
      out.push(n);
      continue;
    }
    const before = row[i - 1];
    const fixed = before?.k === "c" && before.v === "$";
    const k = COLS.indexOf(n.v) + (fixed ? 0 : dk);
    out.push(c(COLS[k] ?? "?"));
    if (v === "$") continue;
    let digits = "";
    while (row[i + 1]?.k === "c" && /^\d$/.test((row[i + 1] as { v: string }).v))
      digits += (row[++i] as { v: string }).v;
    out.push(...signs(`${Number(digits) + dr}`));
  }
  return out;
}
/** "=" while a cell is being copied or moved: into the cell pointed at. */
function paste(s: State, w: Sheet, clip: NonNullable<Sheet["clip"]>): State {
  const cells = { ...w.cells };
  const row = cells[clip.from];
  if (!row) return { ...s, work: { ...w, clip: null } };
  const from: [number, number] = [Number(clip.from.slice(1)) - 1, COLS.indexOf(clip.from[0]!)];
  if (clip.cut) delete cells[clip.from];
  cells[cellName(w.at)] = clip.cut ? row : shifted(row, w.at[0] - from[0], w.at[1] - from[1]);
  return { ...s, work: { ...w, cells, clip: clip.cut ? null : clip } };
}
function sheetEnter(s: State, w: Sheet): State {
  const row = s.ed.row;
  if (w.fill) {
    if (!row.length) return s;
    if (!w.fill.what)
      return {
        ...s,
        ...wipe(s),
        work: { ...w, fill: { ...w.fill, what: row } },
        ed: blank([...signs(cellName(w.at)), c(":"), ...signs(cellName(w.at))]),
      };
    const m = /^([A-E])(\d+):([A-E])(\d+)$/.exec(
      row.map((n) => (n.k === "c" ? n.v : "?")).join(""),
    );
    if (!m || Number(m[4]) > 45 || Number(m[2]) < 1) return fail(s, "Range ERROR");
    const [k0, r0, k1, r1] = [
      COLS.indexOf(m[1]!),
      Number(m[2]) - 1,
      COLS.indexOf(m[3]!),
      Number(m[4]) - 1,
    ];
    const cells = { ...w.cells };
    const what =
      w.fill.kind === "f" && w.fill.what[0]?.k === "c" && w.fill.what[0].v === "="
        ? w.fill.what.slice(1)
        : w.fill.what;
    for (let r = r0; r <= r1; r++)
      for (let k = k0; k <= k1; k++)
        cells[cellName([r, k])] =
          w.fill.kind === "f" ? [c("="), ...shifted(what, r - r0, k - k0)] : what;
    return { ...s, ...wipe(s), work: { ...w, cells, fill: null } };
  }
  if (!row.length && w.clip) return paste(s, w, w.clip);
  const down: [number, number] = [Math.min(44, w.at[0] + 1), w.at[1]];
  if (!row.length) return { ...s, work: { ...w, at: down } };
  const name = cellName(w.at);
  const cells = { ...w.cells, [name]: row };
  const next: State = { ...s, ...wipe(s), work: { ...w, cells, at: down, grab: null } };
  const v = sheetValue(next, name);
  // a plain value is worked out at once; a wrong one is not taken
  const formula = row[0]?.k === "c" && row[0].v === "=";
  if (!formula && typeof v === "string") return fail(s, v);
  if (v === "Syntax ERROR") return fail(s, v);
  return next;
}

/** The number on the screen now, for S⇔D, STO, M+. */
function shown(s: State): Val | null {
  if (s.lines) {
    const p = s.lines.all[s.lines.at]?.parts.find((q): q is Val => typeof q !== "string");
    return p ?? null;
  }
  if (s.res) return isErr(s.res) || s.res.val.m ? null : s.res.val;
  const w = s.work;
  if (w.app === "table" && w.rows && !s.define) return w.rows[w.at]?.y[0] ?? null;
  const v = w.app === "calc" && s.ed.row.length ? value(s, s.ed.row) : null;
  return typeof v === "string" ? null : v;
}

const clamp = (n: number, most: number) => Math.max(0, Math.min(most, n));
function move(s: State, way: "left" | "right" | "up" | "down"): State {
  const by = way === "down" || way === "right" ? 1 : -1;
  const upDown = way === "up" || way === "down";
  if (s.lines) {
    if (!upDown) return s;
    const at = s.lines.at + by;
    return at < 0 || at >= s.lines.all.length
      ? s
      : { ...s, form: firstForm(s), step: 0, lines: { ...s.lines, at } };
  }
  const w = s.work;
  const typing = s.ed.row.length > 0 || !!s.define || !!s.ask;
  if (!typing) {
    const grid = (rows: number, cols: number, at: [number, number]): [number, number] =>
      upDown ? [clamp(at[0] + by, rows - 1), at[1]] : [at[0], clamp(at[1] + by, cols - 1)];
    if (w.app === "table" && w.rows)
      return upDown ? { ...s, work: { ...w, at: clamp(w.at + by, w.rows.length - 1) } } : s;
    if (w.app === "eq" || w.app === "grid")
      return {
        ...s,
        res: null,
        work: { ...w, at: grid(w.cells.length, w.cells[0]!.length, w.at) },
      };
    if (w.app === "stat") {
      const cols = statCols(s);
      const [r, k] = grid(s.stat.cells.length, cols.length, [w.at[0], cols.indexOf(w.at[1])]);
      return { ...s, res: null, work: { ...w, at: [r, cols[k]!] } };
    }
    if (w.app === "form")
      return { ...s, res: null, work: { ...w, at: clamp(w.at + by, w.cells.length - 1) } };
    if (w.app === "dlist")
      return { ...s, res: null, work: { ...w, at: clamp(w.at + by, w.xs.length - 1) } };
    if (w.app === "sheet" && !w.fill)
      return { ...s, res: null, work: { ...w, at: grid(45, 5, w.at) } };
    if (w.app === "box" && (w.kind === "dice" || w.kind === "coin"))
      return {
        ...s,
        work: { ...w, at: clamp(w.at + by, (w.freq ? tally(w).length : w.out.length) - 1) },
      };
  }
  if (s.res && !upDown) {
    // back to what was typed
    const row = s.ed.row;
    return {
      ...s,
      res: null,
      form: firstForm(s),
      ed: { row, path: [], pos: way === "left" ? row.length : 0 },
    };
  }
  if (way === "left") return { ...s, ed: left(s.ed) ?? blank(s.ed.row) };
  if (way === "right") return { ...s, ed: right(s.ed) ?? { row: s.ed.row, path: [], pos: 0 } };
  const inside = s.res ? null : vertical(s.ed, by);
  if (inside) return { ...s, ed: inside };
  if (!s.define && w.app === "table" && w.field > 0 && way === "up" && s.model === "580")
    return {
      ...s,
      ...wipe(s),
      work: { ...w, field: w.field - 1 },
      ed: blank(w.field === 1 ? s.fns.f : w.field === 2 ? s.fns.g : []),
    };
  if (w.app !== "calc" || s.ask || s.define) return s;
  const back = s.back - by + (s.res && !s.back && way === "up" ? 1 : 0);
  if (back < 1 || back > s.past.length) return s;
  const old = s.past[s.past.length - back]!;
  return { ...s, back, ed: blank(old.row), res: { val: old.val }, form: firstForm(s), step: 0 };
}
/** which of x, y, frequency are shown */
export const statCols = (s: State): number[] => [
  0,
  ...(s.stat.kind === "one" ? [] : [1]),
  ...(s.set.freq ? [2] : []),
];
/** How often each outcome came: number of points, or number of heads. */
export function tally(w: {
  kind: "dice" | "coin";
  n: number;
  out: number[][];
}): [number, number][] {
  const sum = (r: number[]) => r.reduce((a, b) => a + b, 0);
  const [from, to] = w.kind === "dice" ? [w.n, 6 * w.n] : [0, w.n];
  return Array.from({ length: to - from + 1 }, (_, i) => [
    from + i,
    w.out.filter((r) => sum(r) === from + i).length,
  ]);
}

/** What a key does now; the keys carry these words. */
export function act(s: State, a: Act): State {
  const next = step(s, a);
  // UNDO goes back over one change of what is typed
  if (a !== "undo" && next.ed.row !== s.ed.row && !["left", "right", "up", "down"].includes(a))
    return { ...next, undo: s.ed };
  return next;
}
const KEEPS =
  /^(left|right|up|down|page|eq$|ok|approx|sd|form|format|mixed|dms|eng|sto|rcl|ac|back|home|m:|fact|set|editor|results|reg)/;
function step(s: State, a: Act): State {
  if (a === "on")
    return s.on
      ? { ...s, ...wipe(s), menu: null, ask: null, define: null, mod: "" }
      : { ...s, on: true };
  if (!s.on) return s;
  if (a === "off")
    return { ...s, ...wipe(s), on: false, menu: null, ask: null, define: null, mod: "" };
  if (a === "shift" || a === "alpha") return { ...s, mod: s.mod === a ? "" : a };
  if (s.menu) return inMenu({ ...s, mod: "" }, a);
  const keep = s.mod;
  s = { ...s, mod: "" };
  if (keep === "sto" || keep === "rcl") {
    if (a.startsWith("ins:") && VARS.includes(a.slice(4))) return memory(s, keep, a.slice(4));
    if (a === "ac" || a === "back") return s;
  }
  // while values are on the screen, typing begins anew
  if (s.lines && !KEEPS.test(a)) s = { ...s, ...wipe(s) };
  const w = s.work;
  if (isErr(s.res) && (a === "ac" || a === "back"))
    return w.app === "calc" ? { ...s, ...wipe(s) } : { ...s, res: null };

  const [head, rest] = a.includes(":")
    ? [a.slice(0, a.indexOf(":")), a.slice(a.indexOf(":") + 1)]
    : [a, ""];
  const idle =
    !s.define &&
    ((w.app === "table" && (!!w.rows || w.field < 0)) ||
      w.app === "box" ||
      (w.app === "dlist" && !!w.ps));
  if (a.startsWith("ins:")) {
    if (rest === "°" && s.res && !isErr(s.res) && !s.res.val.m)
      return { ...s, form: s.form === "dms" ? firstForm(s) : "dms" };
    if (idle) return s;
    if (w.app === "sheet" && w.grab && !s.res)
      return type({ ...s, work: { ...w, grab: null } }, c(rest));
    return type(s, c(rest), GO_ON.test(rest));
  }
  if (SHAPES[a]) {
    if (idle) return s;
    const [first, ...more] = SHAPES[a]!();
    let t = type(s, first!, POWERS.has(a));
    for (const n of more) t = type(t, n);
    return t;
  }
  switch (head) {
    case "m":
      return openMenu(s, rest);
    case "form":
      return shown(s) ? { ...s, form: rest as Form, step: 0 } : s;
    case "app":
      return start(s, rest);
    case "ask":
      return askFor(s, rest);
    case "sys": {
      const n = Number(rest);
      return open(
        { ...s, last: "eq" },
        { app: "eq", kind: "sys", n, sign: ">", cells: zeros(n, n + 1), at: [0, 0] },
      );
    }
    case "poly": {
      const n = Number(rest);
      return open(
        { ...s, last: "eq" },
        { app: "eq", kind: "poly", n, sign: ">", cells: zeros(1, n + 1), at: [0, 0] },
      );
    }
    case "ineq": {
      const [n, sign] = rest.split(":") as [string, Sign];
      return open(
        { ...s, last: "ineq" },
        { app: "eq", kind: "ineq", n: Number(n), sign, cells: zeros(1, Number(n) + 1), at: [0, 0] },
      );
    }
    case "size": {
      const [name, r, k] = rest.split("-") as [string, string, string];
      return open(s, { app: "grid", name, cells: zeros(Number(r), Number(k)), at: [0, 0] });
    }
    case "edit": {
      const m = s.mats[rest]?.m;
      if (m) return open(s, { app: "grid", name: rest, cells: m, at: [0, 0] });
      return VARS.includes(rest)
        ? { ...s, ...wipe(s), ask: { kind: "edit", row: [], letters: [rest], i: 0 } }
        : fail(s, `Chưa đặt ${rest}`);
    }
    case "base":
      return w.app === "calc"
        ? { ...s, work: { ...w, base: Number(rest) as Base }, ...(s.res ? {} : { ed: s.ed }) }
        : s;
    case "stat":
      return open(
        { ...s, stat: { kind: rest, cells: [[int(0), int(0), int(1)]] } },
        { app: "stat", at: [0, 0] },
      );
    case "reg":
      return statistic({ ...s, ...(rest && { stat: { ...s.stat, kind: rest } }) }, "reg");
    case "verify":
      return { ...s, verify: rest === "1" };
    case "set": {
      const [k, v] = rest.split(":") as [keyof Settings, string];
      const value =
        k === "io"
          ? Number(v)
          : k === "unit"
            ? v
            : k === "num"
              ? { k: v.slice(0, -1), n: Number(v.at(-1)) }
              : v === "1";
      const t: State = { ...s, set: { ...s.set, [k]: value } as Settings };
      if (w.app === "table" && k === "two" && w.rows) return tabulate(t);
      if (w.app === "stat") return { ...t, work: { ...w, at: [w.at[0], 0] } };
      return { ...t, form: firstForm(t) };
    }
    case "var":
      return list(s, {
        title: `Biến ${rest}`,
        items: [
          ["Gọi ra", `rcl:${rest}`],
          ["Lưu kết quả vào", `sto:${rest}`],
          ["Sửa", `edit:${rest}`],
        ],
      });
    case "note":
      return fail(s, rest);
    case "kind":
      return { ...s, stat: { ...s.stat, kind: rest } };
    case "tab": {
      const t: State = { ...s, set: { ...s.set, two: rest === "fg", only: rest === "g" } };
      return w.app === "table" && w.rows ? tabulate(t) : t;
    }
    case "sort": {
      const [k, by] = rest.split(":").map(Number) as [number, number];
      const cells = s.stat.cells.slice(0, -1).sort((a, b) => by * (a[k]!.n - b[k]!.n));
      return { ...s, stat: { ...s.stat, cells: [...cells, ...s.stat.cells.slice(-1)] } };
    }
    case "sto":
    case "rcl":
      return rest ? memory(s, head, rest) : { ...s, mod: head === "rcl" || shown(s) ? head : "" };
    case "def": {
      const f = rest as "f" | "g";
      return { ...s, ...wipe(s), define: f, ed: blank(s.fns[f]) };
    }
    case "reset": {
      const clean = fresh(s.model);
      if (rest === "all") return clean;
      if (rest === "set") {
        const t: State = { ...s, ...wipe(s), set: { ...SETTINGS, en: s.set.en } };
        // the 880 empties its matrices too
        return s.model === "880" ? { ...t, mats: {} } : t;
      }
      return { ...s, ...wipe(s), vars: {}, ans: int(0), pre: int(0), mats: {} };
    }
    case "fill":
      return w.app === "sheet"
        ? {
            ...s,
            ...wipe(s),
            work: { ...w, fill: { kind: rest as "f", what: null } },
            ed: blank(rest === "f" ? [c("=")] : []),
          }
        : s;
  }
  switch (a) {
    case "left":
    case "right":
    case "up":
    case "down":
      return move(s, a);
    case "pageup":
    case "pagedown": {
      let t = s;
      for (let i = 0; i < 4; i++) t = move(t, a === "pageup" ? "up" : "down");
      return t;
    }
    case "del":
      if (isErr(s.res)) return { ...s, res: null };
      if (s.res || s.lines) return s;
      if (!s.ed.row.length) {
        if (w.app === "sheet") {
          const cells = { ...w.cells };
          delete cells[cellName(w.at)];
          return { ...s, work: { ...w, cells } };
        }
        if (w.app === "stat" && w.at[0] + 1 < s.stat.cells.length)
          return { ...s, stat: { ...s.stat, cells: s.stat.cells.filter((_, i) => i !== w.at[0]) } };
        if (w.app === "table" && w.rows)
          return {
            ...s,
            work: {
              ...w,
              rows: w.rows.length > 1 ? w.rows.filter((_, i) => i !== w.at) : w.rows,
              at: Math.max(0, w.at - 1),
            },
          };
        if (w.app === "box" && w.kind === "line" && w.sets.length > 1)
          return { ...s, work: { ...w, sets: w.sets.slice(0, -1) } };
      }
      return { ...s, ed: erase(s.ed) };
    case "undo":
      return s.undo ? { ...s, res: null, ed: s.undo, undo: s.ed } : s;
    case "ins":
      return { ...s, ins: !s.ins };
    case "insrow": {
      // above the one the cursor stands on
      const put1 = <T>(all: T[], at: number, v: T) => [...all.slice(0, at), v, ...all.slice(at)];
      if (w.app === "stat")
        return {
          ...s,
          stat: { ...s.stat, cells: put1(s.stat.cells, w.at[0], [int(0), int(0), int(1)]) },
        };
      if (w.app === "dlist" && !w.ps) return { ...s, work: { ...w, xs: put1(w.xs, w.at, int(0)) } };
      if (w.app === "table" && w.rows)
        return { ...s, work: { ...w, rows: put1(w.rows, w.at, w.rows[w.at]!) } };
      return s;
    }
    case "clear":
      if (w.app === "stat") return step(s, `stat:${s.stat.kind}`);
      if (w.app === "dlist") return askFor(s, `dlist:${w.dist}`);
      if (w.app === "table") return open(s, { ...w, field: -1, rows: null, at: 0 });
      return w.app === "sheet" ? start(s, "sheet") : s;
    case "recalc":
      return w.app === "table" && w.rows ? tabulate(s) : s;
    case "gridcalc":
      return w.app === "grid"
        ? open(s, { app: "calc", mode: w.name.startsWith("Vct") ? "vec" : "mat", base: 10 })
        : s;
    case "editcell":
      return w.app === "sheet" && !s.ed.row.length
        ? { ...s, res: null, ed: blank(w.cells[cellName(w.at)] ?? []) }
        : s;
    case "ac":
    case "back":
      if (s.ask) return { ...s, ...wipe(s), ask: null, ed: blank(s.ask.row) };
      if (s.define) return { ...s, ...wipe(s), define: null };
      if (s.lines || s.ed.row.length || s.res) {
        const t = { ...s, ...wipe(s) };
        return w.app === "sheet" && w.fill ? { ...t, work: { ...w, fill: null } } : t;
      }
      if (w.app === "table" && w.rows && s.model === "580")
        return { ...s, ...wipe(s), work: { ...w, rows: null, field: 0 }, ed: blank(s.fns.f) };
      if (w.app === "dlist" && w.ps) return { ...s, work: { ...w, ps: null } };
      if (w.app === "grid")
        return open(s, { app: "calc", mode: w.name.startsWith("Vct") ? "vec" : "mat", base: 10 });
      if (w.app === "sheet" && (w.fill || w.grab || w.clip))
        return { ...s, work: { ...w, fill: null, grab: null, clip: null } };
      // the 580: from the numbers of the sample to counting with them; the 880 goes back to them
      if (w.app === "stat" && s.model === "580" && points(s).length) return step(s, "statcalc");
      if (a === "back" && w.app === "calc" && w.mode === "stat") return step(s, "editor");
      if (w.app === "form" && w.id.startsWith("ratio"))
        return { ...s, ...wipe(s), work: { ...w, cells: w.cells.map(() => int(1)), at: 0 } };
      return { ...s, ...wipe(s) };
    case "eq":
    case "ok":
      if (w.app === "sheet" && w.grab) {
        // the cell pointed at goes into the formula
        const at = signs(cellName(w.at));
        const home = w.grab;
        return {
          ...s,
          work: { ...w, grab: null, at: s.carry.from ?? w.at },
          ed: put(home, ...at),
        };
      }
      return equals(s, firstForm(s));
    case "approx":
      return equals(s, "dec");
    case "again":
      return openMenu(s, s.last);
    case "sd": {
      const v = shown(s);
      if (!v) return s;
      // fraction → 0,(3) → 0,3333…
      const loops = s.set.rec && v.x && !v.im && textDiffers(v);
      const order: Form[] = loops ? ["std", "rec", "dec"] : ["std", "dec"];
      const i = order.indexOf(s.form);
      return { ...s, form: order[(i + 1) % order.length]!, step: 0 };
    }
    case "mixed":
      return shown(s)
        ? {
            ...s,
            form: s.form === "mixed" || (s.set.mixed && s.form === "std") ? "improper" : "mixed",
          }
        : s;
    case "fact":
      return shown(s) ? { ...s, form: s.form === "factor" ? firstForm(s) : "factor" } : s;
    case "eng":
    case "engback":
      if (!shown(s)) return s;
      return {
        ...s,
        form: "eng",
        step: s.form === "eng" ? s.step + (a === "eng" ? 1 : -1) : a === "eng" ? 0 : -1,
      };
    case "calc":
    case "solve":
      return w.app === "calc" && (w.mode === "calc" || (w.mode === "cx" && a === "calc"))
        ? begin(s, a)
        : s;
    case "mplus":
    case "mminus": {
      const v = shown(s);
      if (!v) return s;
      const t = !s.res && w.app === "calc" && s.ed.row.length ? equals(s, firstForm(s)) : s;
      const was = s.vars["M"] ?? int(0);
      return { ...t, vars: { ...t.vars, M: (a === "mplus" ? gAdd : gSub)(was, v) } };
    }
    case "home":
      return list(
        s,
        {
          title: s.model === "580" ? "MENU" : "HOME",
          items: APPS[s.model],
          pages: [12],
          wide: s.model === "580" ? 4 : 3,
        },
        true,
      );
    case "format":
      if (w.app === "calc" && w.mode === "base") return openMenu(s, "format");
      return shown(s) ? openMenu(s, "format") : s;
    case "variable":
      return list(s, {
        title: "Biến nhớ",
        items: VARS.filter((v) => v !== "M").map((v) => [
          `${v} = ${plain(s, s.vars[v] ?? int(0))}`,
          `var:${v}`,
        ]),
        wide: 2,
      });
    case "results":
      return statistic(s, "results");
    case "statcalc":
      return points(s).length
        ? open(s, { app: "calc", mode: "stat", base: 10 })
        : fail(s, "Chưa có số liệu");
    case "editor":
      return open(s, { app: "stat", at: [0, 0] });
    case "range":
      return w.app === "table" ? { ...s, ...wipe(s), work: { ...w, rows: null, field: 2 } } : s;
    case "freq":
      return w.app === "box" && (w.kind === "dice" || w.kind === "coin")
        ? { ...s, work: { ...w, freq: !w.freq, at: 0 } }
        : s;
    case "copy":
    case "cut":
      return w.app === "sheet" && w.cells[cellName(w.at)]
        ? { ...s, work: { ...w, clip: { from: cellName(w.at), cut: a === "cut" } } }
        : s;
    case "grab":
      return w.app === "sheet" && s.ed.row.length
        ? { ...s, work: { ...w, grab: s.ed }, carry: { from: w.at }, ed: blank() }
        : s;
    case "qr":
      return fail(s, "Máy giả lập không tạo mã QR");
    default:
      return s;
  }
}
const textDiffers = (v: Val) => {
  const x = v.x!;
  if (x.length !== 1 || x[0]!.r !== 1n || x[0]!.p) return false;
  let d = x[0]!.d;
  for (const p of [2n, 5n]) while (d % p === 0n) d /= p;
  return d > 1n;
};
const plain = (s: State, v: Val) =>
  (v.im ? show(v, "dec", fmtOf(s)) : decimal(v.n))
    .map((n) =>
      n.k === "c"
        ? n.v === "neg" || n.v === "-"
          ? "−"
          : n.v
        : `^${n.s[0]!.map((q) => (q.k === "c" ? (q.v === "neg" ? "−" : q.v) : "")).join("")}`,
    )
    .join("")
    .replace(".", s.set.comma ? "," : ".");
function memory(s: State, how: "sto" | "rcl", v: string): State {
  if (how === "rcl") {
    const t = ready(s, false);
    return { ...t, ed: put(t.ed, c(v)) };
  }
  const val = shown(s);
  if (!val) return s;
  const t = !s.res && !s.lines && s.work.app === "calc" ? equals(s, firstForm(s)) : s;
  const { pair: _, ...bare } = val;
  return { ...t, vars: { ...t.vars, [v]: bare } };
}
function start(s: State, app: string): State {
  const calc = (mode: Mode) => open(s, { app: "calc", mode, base: 10 });
  switch (app) {
    case "table": {
      const t = open(s, {
        app: "table",
        field: s.model === "880" ? -1 : 0,
        range: [int(1), int(5), int(1)],
        rows: null,
        at: 0,
      });
      if (s.model === "880") return s.fns.f.length ? tabulate(t) : t;
      return { ...t, ed: blank(s.fns.f) };
    }
    case "stat":
      // the kind is asked every time, and the numbers start anew
      return openMenu(calc("calc"), "stattype");
    case "eq":
    case "ineq":
    case "dist":
    case "ratio":
    case "box":
      return openMenu({ ...calc("calc"), last: app }, app);
    case "mat":
      return s.model === "580" ? openMenu(calc("mat"), "defmat") : calc("mat");
    case "vec":
      return s.model === "580" ? openMenu(calc("vec"), "defvec") : calc("vec");
    case "sheet":
      return open(s, { app: "sheet", cells: {}, at: [0, 0], clip: null, fill: null, grab: null });
    case "cx":
    case "base":
    case "verify":
    case "solver":
      return calc(app);
    default:
      return calc("calc");
  }
}
function inMenu(s: State, a: Act): State {
  const m = s.menu!;
  const n = m.items.length;
  const pick = (i: number) => {
    const item = m.items[i];
    if (!item) return s;
    // back on the sheet that asks for the size, with the new number
    if (item.act.startsWith("m:msize/") && m.from?.from && /số (hàng|cột|chiều)$/i.test(m.title))
      return openMenu({ ...s, menu: m.from.from }, item.act.slice(2));
    // a list opened from a list remembers where it came from
    return item.act.startsWith("m:")
      ? openMenu(s, item.act.slice(2))
      : step({ ...s, menu: null }, item.act);
  };
  if (a.startsWith("pick:")) return pick(Number(a.slice(5)));
  const go = (to: number) => ({ ...s, menu: { ...m, at: clamp(to, n - 1) } });
  if (m.pages.length) {
    const [page, from, to] = pageOf(m);
    const digit = /^ins:([0-9])$/.exec(a);
    // 1 to 9, then A, B, C on their keys; 0 is the tenth where digits are asked for
    const k = digit
      ? Number(digit[1]) || (to - from === 10 ? 10 : 0)
      : ({ "ins:neg": 10, "ins:A": 10, "ins:°": 11, "ins:B": 11, inv: 12, "ins:C": 12 }[a] ?? 0);
    if (k >= m.first && from + k - m.first < to && (digit || to - from !== 10))
      return pick(from + k - m.first);
    if (!m.apps) {
      // the arrows turn the pages, round and round
      const by = a === "down" || a === "pagedown" ? 1 : a === "up" || a === "pageup" ? -1 : 0;
      if (by) {
        const next = (page + by + m.pages.length) % m.pages.length;
        return go(m.pages.slice(0, next).reduce((x, y) => x + y, 0));
      }
      if (a === "eq" || a === "ok") return s;
    }
  }
  switch (a) {
    case "eq":
    case "ok":
      return pick(m.at);
    case "right":
      return m.wide > 1 ? go(m.at + 1) : s;
    case "left":
      return m.wide > 1 ? go(m.at - 1) : m.from ? { ...s, menu: m.from } : s;
    case "down":
    case "up": {
      const next = m.at + (a === "down" ? m.wide : -m.wide);
      return next < 0 ? s : go(next);
    }
    case "pagedown":
      return go(m.at + 4 * m.wide);
    case "pageup":
      return go(m.at - 4 * m.wide);
    case "ac":
      return { ...s, menu: null };
    case "back":
    case "del":
      return { ...s, menu: m.from };
    case "home":
      return step({ ...s, menu: null }, a);
    default:
      return a.startsWith("m:") ? openMenu({ ...s, menu: null }, a.slice(2)) : s;
  }
}
/** The row of a line of an answer. */
export const lineRow = (l: Line, form: Form, f: Fmt = FMT): Row =>
  l.parts.flatMap((p) =>
    typeof p === "string" ? (/ /.test(p) ? [c(p)] : signs(p)) : show(p, form, f),
  );
