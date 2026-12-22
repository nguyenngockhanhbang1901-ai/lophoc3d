// Pure planning between a SMAS sheet and a book: which sheet row is which student, which
// cells to import, and which cells to write back when exporting.
import { nameKey, personKey } from "@/lib/exam/accounts";
import type { BookColumn, Bonus, ColumnKind } from "./scores";
import { effectiveValues, isNumeric } from "./scores";
import type { Fill, SmasSheet } from "./smas";

export interface ClassStudent {
  id: string;
  fullName: string;
  studentCode: string | null;
}

export interface RowMatch {
  row: number;
  fullName: string;
  code: string;
  studentId: string | null;
  how: "code" | "name" | null;
}

export interface ImportPlan {
  matches: RowMatch[];
  cells: { studentId: string; key: string; num: number | null; txt: string | null }[];
  /** students matched by name that have no code yet: give them SMAS's code */
  setCodes: { studentId: string; code: string }[];
  /** sheet column letter by book column key */
  columnMap: Record<string, string>;
}

export function planImport(
  sheet: SmasSheet,
  columns: BookColumn[],
  students: ClassStudent[],
): ImportPlan {
  const byCode = new Map(
    students.filter((s) => s.studentCode).map((s) => [s.studentCode!.trim().toLowerCase(), s]),
  );
  const byName = new Map<string, ClassStudent[]>();
  const byLooseName = new Map<string, ClassStudent[]>();
  for (const s of students) {
    byName.set(personKey(s.fullName), [...(byName.get(personKey(s.fullName)) ?? []), s]);
    byLooseName.set(nameKey(s.fullName), [...(byLooseName.get(nameKey(s.fullName)) ?? []), s]);
  }
  const used = new Set<string>();
  const columnMap: Record<string, string> = {};
  sheet.columns.forEach((c, i) => {
    const key = columns[i]?.key;
    if (key) columnMap[key] = c.col;
  });

  const matches: RowMatch[] = [];
  const setCodes: ImportPlan["setCodes"] = [];
  for (const r of sheet.rows) {
    let s = r.code ? byCode.get(r.code.toLowerCase()) : undefined;
    let how: RowMatch["how"] = s ? "code" : null;
    if (!s) {
      // Marks must match ("Hào" is not "Hạo"); a name written with no marks at all may still
      // match its marked spelling when only one student fits.
      const exact = byName.get(personKey(r.fullName)) ?? [];
      const pool = exact.length
        ? exact
        : nameKey(r.fullName) === personKey(r.fullName)
          ? (byLooseName.get(nameKey(r.fullName)) ?? [])
          : [];
      const same = pool.filter((x) => !used.has(x.id));
      if (same.length === 1) {
        s = same[0];
        how = "name";
        if (s && !s.studentCode && r.code) setCodes.push({ studentId: s.id, code: r.code });
      }
    }
    if (s && used.has(s.id)) s = undefined;
    if (s) used.add(s.id);
    matches.push({
      row: r.row,
      fullName: r.fullName,
      code: r.code,
      studentId: s?.id ?? null,
      how: s ? how : null,
    });
  }

  const cells: ImportPlan["cells"] = [];
  sheet.rows.forEach((r, i) => {
    const id = matches[i]?.studentId;
    if (!id) return;
    for (const col of columns) {
      const letter = columnMap[col.key];
      if (!letter) continue;
      const v = r.values[letter];
      if (v === null || v === undefined || v === "") continue;
      if (isNumeric(col)) {
        const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
        if (Number.isFinite(n) && n >= 0 && n <= 10)
          cells.push({ studentId: id, key: col.key, num: Math.round(n * 100) / 100, txt: null });
      } else {
        cells.push({ studentId: id, key: col.key, num: null, txt: String(v).trim().slice(0, 255) });
      }
    }
  });
  return { matches, cells, setCodes, columnMap };
}

export interface ExportSource {
  columns: BookColumn[];
  bonusTarget: string | null;
  scores: { studentId: string; key: string; num: number | null; txt: string | null }[];
  bonus: { studentId: string; plus: number; minus: number }[];
}

/** Cells to write into the SMAS file: effective scores (bonus applied) and texts, blanks cleared.
 * `blank` lists sheet columns to clear on every matched row (a SMAS column the teacher left
 * without a book column). */
export function exportFills(
  src: ExportSource,
  map: {
    columns: Record<string, string>;
    rows: { row: number; studentId: string | null }[];
    blank?: string[];
    /** sheet columns taking each student's highest marks */
    best?: BestGroup[];
  },
): Fill[] {
  const byStudent = new Map<
    string,
    { num: Record<string, number | null>; txt: Record<string, string | null> }
  >();
  for (const s of src.scores) {
    const e = byStudent.get(s.studentId) ?? { num: {}, txt: {} };
    e.num[s.key] = s.num;
    e.txt[s.key] = s.txt;
    byStudent.set(s.studentId, e);
  }
  const bonus = new Map<string, Bonus>(src.bonus.map((b) => [b.studentId, b]));
  const fills: Fill[] = [];
  for (const r of map.rows) {
    if (!r.studentId) continue;
    const e = byStudent.get(r.studentId) ?? { num: {}, txt: {} };
    const eff = effectiveValues(src.columns, e.num, bonus.get(r.studentId), src.bonusTarget);
    for (const c of src.columns) {
      const col = map.columns[c.key];
      if (!col) continue;
      fills.push({
        row: r.row,
        col,
        value: isNumeric(c) ? (eff[c.key] ?? null) : (e.txt[c.key] ?? null),
      });
    }
    for (const g of map.best ?? [])
      for (const [col, key] of Object.entries(bestSources(g, eff)))
        fills.push({ row: r.row, col, value: key ? (eff[key] ?? null) : null });
    for (const col of map.blank ?? []) fills.push({ row: r.row, col, value: null });
  }
  return fills;
}

// ---------- choosing columns for the SMAS file ----------

/** One column of the SMAS file, and the book column it was made from. */
export interface ExportSlot {
  /** sheet column letter */
  letter: string;
  /** the book column made from it on import */
  key: string;
  kind: ColumnKind;
  label: string;
}

/** The SMAS file's columns, left to right. */
export function exportSlots(
  columns: BookColumn[],
  mapColumns: Record<string, string>,
): ExportSlot[] {
  const byLetter = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
  return Object.entries(mapColumns)
    .flatMap(([key, letter]) => {
      const c = columns.find((x) => x.key === key);
      return c ? [{ letter, key, kind: c.kind, label: c.label }] : [];
    })
    .sort((a, b) => byLetter(a.letter, b.letter));
}

/** Book columns that may go into a slot: the same kind (a TX column into a TX column…). */
export function slotChoices(columns: BookColumn[], slot: ExportSlot): BookColumn[] {
  return columns.filter((c) => c.kind === slot.kind);
}

/** The book has more score columns (TX, GK, CK) of a kind than the SMAS file: the teacher picks. */
export function needsExportChoice(columns: BookColumn[], slots: ExportSlot[]): boolean {
  return (["tx", "gk", "ck"] as const).some((kind) => {
    const have = columns.filter((c) => c.kind === kind).length;
    const room = slots.filter((x) => x.kind === kind).length;
    return room > 0 && have > room;
  });
}

/** Sheet column → book column key (null: left blank; BEST: each student's highest marks). */
export type ExportPick = Record<string, string | null>;

/** A SMAS column that takes the highest marks among the book columns not given to another one. */
export const BEST = "*max";

/** SMAS columns of one kind that take the highest marks, and the book columns they pick from. */
export interface BestGroup {
  /** sheet column letters, left to right */
  letters: string[];
  /** book column keys, in the book's order */
  keys: string[];
}

/** The book columns a kind's "highest marks" columns may pick from: not fixed to a SMAS column. */
export function bestPool(columns: BookColumn[], kind: ColumnKind, pick: ExportPick): BookColumn[] {
  const fixed = new Set(Object.values(pick));
  return columns.filter((c) => c.kind === kind && !fixed.has(c.key));
}

/** `skip`: book columns the teacher does not want considered. */
export function bestGroups(
  columns: BookColumn[],
  slots: ExportSlot[],
  pick: ExportPick,
  skip: readonly string[] = [],
): BestGroup[] {
  return (["tx", "gk", "ck"] as const).flatMap((kind) => {
    const letters = slots
      .filter((s) => s.kind === kind && pick[s.letter] === BEST)
      .map((s) => s.letter);
    const keys = bestPool(columns, kind, pick)
      .map((c) => c.key)
      .filter((k) => !skip.includes(k));
    return letters.length ? [{ letters, keys }] : [];
  });
}

/**
 * Which book column each "highest marks" SMAS column takes for one student: the highest marks,
 * written in the book's order (9 5 6 8 with three columns → 9 6 8). A student with fewer marks
 * leaves the last columns blank (null).
 */
export function bestSources(
  group: BestGroup,
  values: Record<string, number | null>,
): Record<string, string | null> {
  const top = group.keys
    .map((key, at) => ({ key, at, v: values[key] ?? null }))
    .filter((x): x is { key: string; at: number; v: number } => x.v !== null)
    .sort((a, b) => b.v - a.v || a.at - b.at)
    .slice(0, group.letters.length)
    .sort((a, b) => a.at - b.at);
  return Object.fromEntries(group.letters.map((l, i) => [l, top[i]?.key ?? null]));
}

/** Each SMAS column takes the book column made from it; a remembered pick wins while it still
 * fits (the column exists, the same kind, not used twice). */
export function defaultPick(
  columns: BookColumn[],
  slots: ExportSlot[],
  saved?: ExportPick | null,
): ExportPick {
  const pick: ExportPick = {};
  const used = new Set<string>();
  for (const slot of slots) {
    const s = saved?.[slot.letter];
    const ok =
      s === null ||
      (s === BEST && ["tx", "gk", "ck"].includes(slot.kind)) ||
      (s !== undefined && !used.has(s) && slotChoices(columns, slot).some((c) => c.key === s));
    pick[slot.letter] = ok ? s : slot.key;
    if (pick[slot.letter] && pick[slot.letter] !== BEST) used.add(pick[slot.letter]!);
  }
  return pick;
}

/** Book columns chosen for more than one SMAS column. */
export function pickClashes(pick: ExportPick): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const k of Object.values(pick)) if (k && k !== BEST) (seen.has(k) ? twice : seen).add(k);
  return [...twice];
}

/** The pick as exportFills wants it: book key → sheet column, and the columns to clear (the
 * "highest marks" columns come from bestGroups). */
export function pickedMap(pick: ExportPick): { columns: Record<string, string>; blank: string[] } {
  const columns: Record<string, string> = {};
  const blank: string[] = [];
  for (const [letter, key] of Object.entries(pick)) {
    if (key === BEST) continue;
    if (key && !(key in columns)) columns[key] = letter;
    else blank.push(letter);
  }
  return { columns, blank };
}

/**
 * Columns of a book after importing a SMAS sheet into it again: SMAS's columns as they are now
 * (same key = same column), each keeping the sub-scores (one or two tables) the web gave it, then
 * the teacher's own columns that SMAS does not have.
 */
export function mergeImportedColumns(before: BookColumn[], imported: BookColumn[]): BookColumn[] {
  const own = before.filter((c) => !c.smasCode && !imported.some((x) => x.key === c.key));
  const merged = imported.map((c) => {
    const was = before.find((x) => x.key === c.key && x.kind === c.kind);
    return was?.subs ? { ...c, subs: was.subs } : c;
  });
  return [...merged, ...own];
}

export interface ImportColumnRow {
  /** the column's name in the SMAS file */
  from: string;
  /** the book column it goes into */
  key: string;
  to: string;
  /** marks for it in the file */
  inFile: number;
  /** new: the book has no such column (or there is no book yet); empty: no marks yet; marks:
   * the column has `has` marks; subs: the column is made of sub-scores */
  state: "new" | "empty" | "marks" | "subs";
  has: number;
  /** matched students whose file mark is already the column's mark on the book (a file exported
   * from the web and imported back) */
  same: number;
}

/** What the book of the same class, subject and term holds now (null: no book yet). */
export interface ImportTarget {
  columns: BookColumn[];
  filled: Record<string, number>;
  /** the column's mark per student (for sub-score columns: the mark worked out from them) */
  marks?: Record<string, Record<string, number | string>>;
}

/** Where every column of a SMAS tab goes in the book, and the book's SMAS columns the file no
 * longer has (they are dropped by mergeImportedColumns). */
export function importColumnPlan(
  sheet: SmasSheet,
  imported: BookColumn[],
  existing: ImportTarget | null,
  cells: ImportPlan["cells"] = [],
): { rows: ImportColumnRow[]; dropped: string[] } {
  const rows = sheet.columns.map((c, i): ImportColumnRow => {
    const col = imported[i]!;
    const inFile = sheet.rows.filter((r) => {
      const v = r.values[c.col];
      return v !== null && v !== undefined && v !== "";
    }).length;
    const base = { from: c.label, key: col.key, to: col.label, inFile, has: 0, same: 0 };
    const was = existing?.columns.find((x) => x.key === col.key && x.kind === col.kind);
    if (!existing || !was) return { ...base, state: "new" };
    const now = existing.marks?.[col.key] ?? {};
    const same = cells.filter(
      (x) =>
        x.key === col.key &&
        now[x.studentId] !== undefined &&
        (x.num !== null ? Number(now[x.studentId]) === x.num : now[x.studentId] === x.txt),
    ).length;
    const has = existing.filled[col.key] ?? 0;
    return {
      ...base,
      to: was.label,
      has,
      same,
      state: was.subs ? "subs" : has ? "marks" : "empty",
    };
  });
  const dropped = existing
    ? existing.columns
        .filter((c) => c.smasCode && !imported.some((x) => x.key === c.key))
        .map((c) => c.label)
    : [];
  return { rows, dropped };
}

/**
 * How one column is imported: "fill" (an empty or new column), "keep" (only empty cells),
 * "over" (the file's marks replace the book's), "skip", or — for a column made of sub-scores —
 * a "Vào điểm hàng loạt" choice ("slot:31", "new", "class") the file's marks go into.
 */
export type ImportWay = string;

/** The way a column starts with: nothing is lost and nothing is counted twice by default. */
export function defaultWay(row: ImportColumnRow): ImportWay {
  if (row.state === "subs") return "skip";
  if (row.state === "marks") return "keep";
  return "fill";
}

/** Split the planned cells by way: plain cells (only empty ones or all), and per sub-score column
 * the marks to put into the chosen sub-score target. */
export function splitImport(
  cells: ImportPlan["cells"],
  ways: Record<string, ImportWay>,
): {
  fill: ImportPlan["cells"];
  over: ImportPlan["cells"];
  subs: { key: string; way: string; cells: { studentId: string; num: number }[] }[];
} {
  const fill: ImportPlan["cells"] = [];
  const over: ImportPlan["cells"] = [];
  const subs = new Map<string, { studentId: string; num: number }[]>();
  for (const c of cells) {
    const way = ways[c.key] ?? "fill";
    if (way === "skip") continue;
    if (way === "over") over.push(c);
    else if (way === "fill" || way === "keep") fill.push(c);
    else if (c.num !== null)
      subs.set(c.key, [...(subs.get(c.key) ?? []), { studentId: c.studentId, num: c.num }]);
  }
  return {
    fill,
    over,
    subs: [...subs].map(([key, list]) => ({ key, way: ways[key]!, cells: list })),
  };
}
