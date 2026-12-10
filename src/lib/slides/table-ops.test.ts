import { describe, expect, it } from "vitest";
import {
  insertCol,
  insertRow,
  mergeCell,
  newTable,
  ownerOf,
  patchCell,
  removeCol,
  removeRow,
  splitCell,
  tableText,
} from "./table-ops";

describe("table edits", () => {
  it("adds and removes rows and columns, never below one", () => {
    let t = newTable(2, 2);
    t = insertRow(t, 1);
    t = insertCol(t, 2);
    expect(t.rows).toHaveLength(3);
    expect(t.rows.every((r) => r.cells.length === 3)).toBe(true);
    expect(removeCol(removeCol(removeCol(t, 0), 0), 0).cols).toHaveLength(1);
    expect(removeRow(newTable(1, 2), 0).rows).toHaveLength(1);
  });
  it("merges right and down, joining texts, and splits back", () => {
    let t = patchCell(newTable(3, 3), 0, 0, { text: "A" });
    t = patchCell(t, 0, 1, { text: "B" });
    t = mergeCell(t, 0, 0, "right");
    expect(t.rows[0]!.cells[0]).toMatchObject({ text: "A\nB", colSpan: 2 });
    expect(t.rows[0]!.cells[1]!.covered).toBe(true);
    t = mergeCell(t, 0, 0, "down");
    expect(t.rows[0]!.cells[0]).toMatchObject({ colSpan: 2, rowSpan: 2 });
    expect(ownerOf(t, 1, 1)).toEqual({ r: 0, c: 0 });
    // past the edge, or a strip that cuts a merged cell, is refused
    expect(mergeCell(t, 0, 2, "right")).toBe(t);
    const cut = mergeCell(newTable(3, 3), 1, 0, "right");
    expect(mergeCell(cut, 0, 1, "down")).toBe(cut);
    const s = splitCell(t, 0, 0);
    expect(s.rows.flatMap((r) => r.cells).some((x) => x.covered)).toBe(false);
    expect(s.rows[0]!.cells[0]!.text).toBe("A\nB");
  });
  it("undoes merges before changing rows or columns, and reads as text", () => {
    const t = mergeCell(patchCell(newTable(2, 2), 0, 0, { text: "x" }), 0, 0, "right");
    expect(
      insertRow(t, 0)
        .rows.flatMap((r) => r.cells)
        .some((x) => x.covered),
    ).toBe(false);
    expect(tableText(patchCell(newTable(1, 2), 0, 1, { text: "y" }))).toBe("\ty");
  });
});
