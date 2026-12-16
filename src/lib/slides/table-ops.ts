import { richWithText } from "./rich-text";
import type { TableCell, TableData } from "./types";

/**
 * Pure table edits. A merged cell keeps its colSpan/rowSpan and the cells it covers are kept as
 * `covered` placeholders, so every row always has one entry per column (as in PowerPoint).
 */
const cell = (): TableCell => ({ text: "" });

export function newTable(rows: number, cols: number): TableData {
  const r = Math.max(1, Math.min(rows, 100));
  const c = Math.max(1, Math.min(cols, 50));
  return {
    cols: Array.from({ length: c }, () => 1),
    rows: Array.from({ length: r }, () => ({ h: 1, cells: Array.from({ length: c }, cell) })),
    border: "#64748b",
    borderW: 1,
  };
}

/** The cell that shows at (r, c): itself, or the merged cell covering it. */
export function ownerOf(t: TableData, r: number, c: number): { r: number; c: number } {
  for (let i = r; i >= 0; i--)
    for (let j = c; j >= 0; j--) {
      const x = t.rows[i]?.cells[j];
      if (x && !x.covered && i + (x.rowSpan ?? 1) > r && j + (x.colSpan ?? 1) > c)
        return { r: i, c: j };
    }
  return { r, c };
}

/** Undo every merge that crosses row `r` / column `c` boundaries we are about to change. */
function unmergeAll(t: TableData): TableData {
  return {
    ...t,
    rows: t.rows.map((row) => ({
      ...row,
      cells: row.cells.map((x) => {
        const { colSpan: _c, rowSpan: _r, covered, ...rest } = x;
        void _c;
        void _r;
        return covered ? cell() : rest;
      }),
    })),
  };
}
function hasMerges(t: TableData): boolean {
  return t.rows.some((r) => r.cells.some((x) => x.covered));
}

export function insertRow(t: TableData, at: number): TableData {
  if (t.rows.length >= 100) return t;
  const base = hasMerges(t) ? unmergeAll(t) : t;
  const rows = [...base.rows];
  const i = Math.max(0, Math.min(at, rows.length));
  rows.splice(i, 0, { h: rows[Math.min(i, rows.length - 1)]?.h ?? 1, cells: base.cols.map(cell) });
  return { ...base, rows };
}
export function removeRow(t: TableData, at: number): TableData {
  if (t.rows.length <= 1 || at < 0 || at >= t.rows.length) return t;
  const base = hasMerges(t) ? unmergeAll(t) : t;
  return { ...base, rows: base.rows.filter((_, i) => i !== at) };
}
export function insertCol(t: TableData, at: number): TableData {
  if (t.cols.length >= 50) return t;
  const base = hasMerges(t) ? unmergeAll(t) : t;
  const i = Math.max(0, Math.min(at, base.cols.length));
  const cols = [...base.cols];
  cols.splice(i, 0, cols[Math.min(i, cols.length - 1)] ?? 1);
  return {
    ...base,
    cols,
    rows: base.rows.map((r) => {
      const cells = [...r.cells];
      cells.splice(i, 0, cell());
      return { ...r, cells };
    }),
  };
}
export function removeCol(t: TableData, at: number): TableData {
  if (t.cols.length <= 1 || at < 0 || at >= t.cols.length) return t;
  const base = hasMerges(t) ? unmergeAll(t) : t;
  return {
    ...base,
    cols: base.cols.filter((_, i) => i !== at),
    rows: base.rows.map((r) => ({ ...r, cells: r.cells.filter((_, i) => i !== at) })),
  };
}

/** Merges the cell at (r, c) with its neighbour to the right or below; texts are joined. */
export function mergeCell(t: TableData, r: number, c: number, dir: "right" | "down"): TableData {
  const own = t.rows[r]?.cells[c];
  if (!own || own.covered) return t;
  const cs = own.colSpan ?? 1;
  const rs = own.rowSpan ?? 1;
  const [r0, r1, c0, c1] =
    dir === "right" ? [r, r + rs, c + cs, c + cs + 1] : [r + rs, r + rs + 1, c, c + cs];
  if (dir === "right" ? c0 >= t.cols.length : r0 >= t.rows.length) return t;
  // the strip being taken must be whole cells that end inside it
  const taken: TableCell[] = [];
  for (let i = r0; i < r1; i++)
    for (let j = c0; j < c1; j++) {
      const x = t.rows[i]!.cells[j]!;
      const o = ownerOf(t, i, j);
      if (x.covered || (x.colSpan ?? 1) > 1 || (x.rowSpan ?? 1) > 1 || o.r !== i || o.c !== j)
        return t;
      taken.push(x);
    }
  const text = [own.text, ...taken.map((x) => x.text)].filter((s) => s.trim()).join("\n");
  const rows = t.rows.map((row, i) => ({
    ...row,
    cells: row.cells.map((x, j) => {
      if (i === r && j === c) {
        const next: TableCell = {
          ...own,
          text,
          ...(dir === "right" ? { colSpan: cs + 1 } : { rowSpan: rs + 1 }),
        };
        if (own.rich) next.rich = richWithText(own.rich, text);
        return next;
      }
      if (i >= r0 && i < r1 && j >= c0 && j < c1) return { text: "", covered: true };
      return x;
    }),
  }));
  return { ...t, rows };
}

/** Splits a merged cell back into single cells (the text stays in the first one). */
export function splitCell(t: TableData, r: number, c: number): TableData {
  const own = t.rows[r]?.cells[c];
  if (!own || own.covered || ((own.colSpan ?? 1) === 1 && (own.rowSpan ?? 1) === 1)) return t;
  const r1 = r + (own.rowSpan ?? 1);
  const c1 = c + (own.colSpan ?? 1);
  const rows = t.rows.map((row, i) => ({
    ...row,
    cells: row.cells.map((x, j) => {
      if (i === r && j === c) {
        const { colSpan: _c, rowSpan: _r, ...rest } = x;
        void _c;
        void _r;
        return rest;
      }
      return i >= r && i < r1 && j >= c && j < c1 ? cell() : x;
    }),
  }));
  return { ...t, rows };
}

export function patchCell(
  t: TableData,
  r: number,
  c: number,
  patch: Partial<Pick<TableCell, "text" | "fill" | "valign" | "rich">>,
): TableData {
  const own = t.rows[r]?.cells[c];
  if (!own || own.covered) return t;
  const next: TableCell = { ...own, ...patch };
  if (patch.text !== undefined && own.rich && !("rich" in patch))
    next.rich = richWithText(own.rich, patch.text);
  if ("fill" in patch && !patch.fill) delete next.fill;
  return {
    ...t,
    rows: t.rows.map((row, i) =>
      i !== r ? row : { ...row, cells: row.cells.map((x, j) => (j === c ? next : x)) },
    ),
  };
}

/** Plain text of a table (cells by row, tab between cells), the element's `text`. */
export function tableText(t: TableData): string {
  return t.rows
    .map((r) =>
      r.cells
        .filter((x) => !x.covered)
        .map((x) => x.text.replace(/\n/g, " "))
        .join("\t"),
    )
    .join("\n");
}
