// Bảng biến thiên and bảng xét dấu as strokes of the board. Pure; the formulas' sizes come from
// the page that measures them.
import { layTable, type VarTable } from "@/lib/slides/var-table";
import type { BoardStroke } from "./board";

/** Only the frame: signs, arrows and values are left to be written by hand. */
export const emptied = (t: VarTable): VarTable => ({
  ...t,
  rows: t.rows.map((r) => ({
    ...r,
    signs: r.signs.map((s) => (s === "x" ? s : "")),
    marks: r.marks.map((m) => (m === "0" ? "|" : m)),
  })),
  ...(t.fn ? { fn: { ...t.fn, values: t.fn.values.map(() => ({ v: "" })) } } : {}),
});

const LETTER = 26;
export async function tableStrokes(
  t: VarTable,
  x: number,
  y: number,
  w: number,
  measure: (tex: string, size: number) => Promise<[number, number]>,
  newId: () => string,
): Promise<BoardStroke[]> {
  const rows = 1 + t.rows.length + (t.fn ? 3.2 : 0);
  const h = rows * 56;
  const laid = layTable(t);
  const g = newId();
  const X = (v: number) => Math.round((x + (v / 100) * w) * 2) / 2;
  const Y = (v: number) => Math.round((y + (v / 100) * h) * 2) / 2;
  const out: BoardStroke[] = [];
  const line = (p: number[], more: Partial<BoardStroke> = {}) =>
    out.push({ id: newId(), g, c: "#0f172a", w: 2.5, s: 1, p, ...more });
  for (const [a, b, dx, dy] of laid.hatched) {
    const [l, r, top, low] = [X(a), X(a + dx), Y(b), Y(b + dy)];
    // slanted lines cut at the edges
    for (let d = 14; d < r - l + low - top; d += 14)
      line(
        [
          Math.min(r, l + d),
          top + Math.max(0, d - (r - l)),
          Math.max(l, l + d - (low - top)),
          Math.min(low, top + d),
        ],
        { w: 1.5, c: "#64748b" },
      );
  }
  const zeros = laid.labels.filter((l) => l.kind === "zero");
  for (const {
    at: [a, b, c, d],
    thin,
  } of laid.lines) {
    const zero = thin && zeros.find((z) => Math.abs(z.x - a) < 0.01 && z.y > b && z.y < d);
    if (zero) {
      // the line stops above and below the nought
      const [x0, m] = [X(a), Y(zero.y)];
      line([x0, Y(b), x0, m - 14], { w: 1.5, c: "#64748b" });
      line([x0, m + 14, x0, Y(d)], { w: 1.5, c: "#64748b" });
    } else line([X(a), Y(b), X(c), Y(d)], thin ? { w: 1.5, c: "#64748b" } : {});
  }
  for (const [a, b, c, d] of laid.arrows) line([X(a), Y(b), X(c), Y(d)], { a: 1, w: 3 });
  for (const l of laid.labels) {
    if (!l.tex) continue;
    const tex = `$${l.tex}$`;
    const b = await measure(tex, LETTER);
    out.push({
      id: newId(),
      g,
      c: "#0f172a",
      w: LETTER,
      x: tex,
      t:
        l.tex
          .replace(/\\infty/g, "∞")
          .replace(/[\\{}]/g, "")
          .trim()
          .slice(0, 60) || "?",
      b,
      p: [Math.round(X(l.x) - b[0] / 2), Math.round(Y(l.y) - b[1] / 2)],
    });
  }
  return out;
}
