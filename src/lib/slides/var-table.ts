// Bảng xét dấu and bảng biến thiên: what the teacher fills in, and where everything is drawn.
import { z } from "zod";
import { formulaTex } from "./graph";

const cell = z.string().max(60);
/** "" nothing, "0" the zero on the line, "|" a plain line, "||" not defined there */
export const MARKS = ["", "0", "|", "||"] as const;
/** "x": not defined on the interval (hatched) */
export const SIGNS = ["+", "-", "", "x"] as const;
export type Mark = (typeof MARKS)[number];
export type Sign = (typeof SIGNS)[number];
const rowSchema = z.object({
  label: cell,
  signs: z.array(z.enum(SIGNS)).max(11),
  marks: z.array(z.enum(MARKS)).max(12),
});
export const varTableSchema = z.object({
  xs: z.array(cell).min(2).max(12),
  rows: z.array(rowSchema).min(1).max(8),
  /** the function's own row, its arrows following the signs of the last row above */
  fn: z
    .object({
      label: cell,
      /** at each x; beside "||" the limits from the left and from the right */
      values: z.array(z.object({ v: cell, r: cell.optional() })).max(12),
    })
    .optional(),
});
export type VarTable = z.infer<typeof varTableSchema>;
export type SignRow = z.infer<typeof rowSchema>;
export const MAX_XS = 12;

export const newSignRow = (label: string, n: number): SignRow => ({
  label,
  signs: Array.from({ length: n - 1 }, () => "+" as const),
  marks: Array.from({ length: n }, (_, i) => (i === 0 || i === n - 1 ? "" : "0")),
});
/** x² − 2x as a first example to change */
export function newVarTable(kind: "sign" | "variation"): VarTable {
  if (kind === "sign")
    return {
      xs: ["-oo", "0", "2", "+oo"],
      rows: [{ label: "f(x)", signs: ["+", "-", "+"], marks: ["", "0", "0", ""] }],
    };
  return {
    xs: ["-oo", "1", "+oo"],
    rows: [{ label: "y'", signs: ["-", "+"], marks: ["", "0", ""] }],
    fn: { label: "y", values: [{ v: "+oo" }, { v: "-1" }, { v: "+oo" }] },
  };
}

/** One more x after column `at`, or one less; the rows keep in step. */
export function addX(t: VarTable, at: number): VarTable {
  if (t.xs.length >= MAX_XS) return t;
  const put = <T>(list: T[], i: number, v: T) => [...list.slice(0, i), v, ...list.slice(i)];
  return {
    xs: put(t.xs, at + 1, ""),
    rows: t.rows.map((r) => ({
      ...r,
      signs: put(r.signs, at + 1, r.signs[at] ?? "+"),
      marks: put(r.marks, at + 1, "0" as Mark),
    })),
    ...(t.fn ? { fn: { ...t.fn, values: put(t.fn.values, at + 1, { v: "" }) } } : {}),
  };
}
export function removeX(t: VarTable, at: number): VarTable {
  if (t.xs.length <= 2) return t;
  const cut = <T>(list: T[], i: number) => list.filter((_, k) => k !== i);
  const gap = Math.min(at, t.xs.length - 2);
  return {
    xs: cut(t.xs, at),
    rows: t.rows.map((r) => ({ ...r, signs: cut(r.signs, gap), marks: cut(r.marks, at) })),
    ...(t.fn ? { fn: { ...t.fn, values: cut(t.fn.values, at) } } : {}),
  };
}

/** What was typed, as TeX: "-oo" → −∞, "1/2", "sqrt(2)"; TeX typed by hand stays. */
export function cellTex(text: string): string {
  const t = text.trim();
  if (!t) return "";
  if (/[\\{}]/.test(t)) return t.replace(/\$/g, "");
  return formulaTex(t.replace(/oo|vc|inf/gi, "∞")).replace(/∞/g, "\\infty ");
}

export interface Label {
  /** percent of the table's box; the label's centre */
  x: number;
  y: number;
  tex: string;
  kind: "x" | "name" | "sign" | "value" | "zero";
}
export interface Laid {
  labels: Label[];
  /** x1 y1 x2 y2 in percent */
  lines: { at: [number, number, number, number]; thin?: boolean }[];
  arrows: [number, number, number, number][];
  /** areas where nothing is defined: x, y, w, h */
  hatched: [number, number, number, number][];
}

const NAME_W = 15;
const FN_H = 3.2;

export function layTable(t: VarTable): Laid {
  const n = t.xs.length;
  const units = 1 + t.rows.length + (t.fn ? FN_H : 0);
  const rowH = 100 / units;
  // the first and last x stand a little in from the edges
  const pad = Math.min(8, 42 / n);
  const X = (i: number) => NAME_W + pad + ((100 - NAME_W - 2 * pad) * i) / (n - 1);
  const out: Laid = { labels: [], lines: [], arrows: [], hatched: [] };
  const line = (...at: [number, number, number, number]) => out.lines.push({ at });
  line(0, 0, 100, 0);
  line(0, 100, 100, 100);
  line(0, 0, 0, 100);
  line(100, 0, 100, 100);
  line(NAME_W, 0, NAME_W, 100);
  out.labels.push({ x: NAME_W / 2, y: rowH / 2, tex: "x", kind: "name" });
  t.xs.forEach((x, i) => out.labels.push({ x: X(i), y: rowH / 2, tex: cellTex(x), kind: "x" }));
  t.rows.forEach((r, k) => {
    const top = rowH * (k + 1);
    const mid = top + rowH / 2;
    line(0, top, 100, top);
    out.labels.push({ x: NAME_W / 2, y: mid, tex: cellTex(r.label), kind: "name" });
    r.signs.forEach((s, i) => {
      if (s === "+" || s === "-")
        out.labels.push({ x: (X(i) + X(i + 1)) / 2, y: mid, tex: s, kind: "sign" });
      if (s === "x") out.hatched.push([X(i), top, X(i + 1) - X(i), rowH]);
    });
    r.marks.forEach((m, i) => {
      if (m === "0") out.labels.push({ x: X(i), y: mid, tex: "0", kind: "zero" });
      if (m === "|" || m === "0") out.lines.push({ at: [X(i), top, X(i), top + rowH], thin: true });
      if (m === "||") {
        line(X(i) - 0.35, top, X(i) - 0.35, top + rowH);
        line(X(i) + 0.35, top, X(i) + 0.35, top + rowH);
      }
    });
  });
  if (!t.fn) return out;

  const top = rowH * (1 + t.rows.length);
  const high = top + rowH * 0.5;
  const low = 100 - rowH * 0.5;
  line(0, top, 100, top);
  out.labels.push({ x: NAME_W / 2, y: (top + 100) / 2, tex: cellTex(t.fn.label), kind: "name" });
  const last = t.rows[t.rows.length - 1]!;
  const cut = (i: number) => last.marks[i] === "||";
  const way = (i: number) => (last.signs[i] === "+" ? 1 : last.signs[i] === "-" ? -1 : 0);
  /** heights at both ends of each arrow: arrows one after another the same way share the climb */
  const ends = new Map<number, [number, number]>();
  for (let i = 0; i < n - 1;) {
    if (!way(i)) {
      if (last.signs[i] === "x") out.hatched.push([X(i), top, X(i + 1) - X(i), 100 - top]);
      i++;
      continue;
    }
    let j = i + 1;
    while (j < n - 1 && way(j) === way(i) && !cut(j)) j++;
    const from = way(i) > 0 ? low : high;
    const to = way(i) > 0 ? high : low;
    for (let k = i; k < j; k++)
      ends.set(k, [
        from + ((to - from) * (k - i)) / (j - i),
        from + ((to - from) * (k + 1 - i)) / (j - i),
      ]);
    i = j;
  }
  const side = 4.2;
  for (let i = 0; i < n; i++) {
    const v = t.fn.values[i] ?? { v: "" };
    const left = ends.get(i - 1)?.[1];
    const right = ends.get(i)?.[0];
    if (cut(i)) {
      line(X(i) - 0.35, top, X(i) - 0.35, 100);
      line(X(i) + 0.35, top, X(i) + 0.35, 100);
      if (v.v && left !== undefined)
        out.labels.push({ x: X(i) - side, y: left, tex: cellTex(v.v), kind: "value" });
      if (v.r && right !== undefined)
        out.labels.push({ x: X(i) + side, y: right, tex: cellTex(v.r), kind: "value" });
    } else if (v.v)
      out.labels.push({
        x: X(i),
        y: right ?? left ?? (top + 100) / 2,
        tex: cellTex(v.v),
        kind: "value",
      });
  }
  for (const [i, [a, b]] of ends) {
    const x1 = X(i) + (cut(i) ? side + 3 : side);
    const x2 = X(i + 1) - (cut(i + 1) ? side + 3 : side);
    if (x2 > x1) {
      const k = (b - a) / (X(i + 1) - X(i));
      out.arrows.push([x1, a + k * (x1 - X(i)), x2, a + k * (x2 - X(i))]);
    }
  }
  return out;
}
