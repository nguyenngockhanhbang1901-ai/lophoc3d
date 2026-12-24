// Pure gradebook rules (Thông tư 22): columns of a book, effective scores after the teacher's
// bonus/penalty, subject averages and the optional "điểm cộng theo số lần" suggestion.
import { z } from "zod";

/** tx/gk/ck = numeric ĐĐGtx/ĐĐGgk/ĐĐGck; dg = Đ/CĐ (subjects graded by comment); nx = text comment. */
export type ColumnKind = "tx" | "gk" | "ck" | "dg" | "nx";

export const columnSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]{1,20}$/),
  kind: z.enum(["tx", "gk", "ck", "dg", "nx"]),
  label: z.string().trim().min(1).max(30),
  /** SMAS PointCode when the column came from a SMAS file */
  smasCode: z.string().max(40).optional(),
  /**
   * TX only, "điểm phụ": the cell shows the average (or the sum) of up to 30 sub-scores, named
   * 1.1, 1.2… by default; their values live in gb_subscores
   */
  subs: z
    .object({
      /**
       * one table: the class-wide sub-score columns (slots 0…); two tables (split): the class-wide
       * "Điểm kiểm tra online" columns O1, O2… (slots 30…), the per-student "Điểm ở lớp" marks
       * sit in slots 0–29 and have no names of their own
       */
      labels: z.array(z.string().trim().min(1).max(12)).max(30),
      mode: z.enum(["avg", "sum"]).default("avg"),
      /** two tables: "Điểm ở lớp" (per student) + "Điểm kiểm tra online" (whole class) */
      split: z.boolean().optional(),
    })
    .optional(),
});
export type BookColumn = z.infer<typeof columnSchema>;
export const columnsSchema = z.array(columnSchema).min(1).max(20);

export const KIND_LABEL: Record<ColumnKind, string> = {
  tx: "ĐĐG TX",
  gk: "ĐĐG GK",
  ck: "ĐĐG CK",
  dg: "Đánh giá",
  nx: "Nhận xét",
};

export function defaultColumns(txCount = 4, comment = true): BookColumn[] {
  const tx = Array.from({ length: txCount }, (_, i) => ({
    key: `tx${i + 1}`,
    kind: "tx" as const,
    label: `TX${i + 1}`,
  }));
  return [
    ...tx,
    { key: "gk", kind: "gk", label: "GK" },
    { key: "ck", kind: "ck", label: "CK" },
    ...(comment ? [{ key: "nx", kind: "nx" as const, label: "Nhận xét" }] : []),
  ];
}

export const isNumeric = (c: BookColumn) => c.kind === "tx" || c.kind === "gk" || c.kind === "ck";

/**
 * A score cell typed by the teacher: 0–10, comma or dot, at most two decimals. Digits alone are
 * read with the comma put in: "6" = 6,0, "72" = 7,2, "10" or "100" = 10,0, "725" = 7,25.
 */
export function parseScore(text: string): number | null | "invalid" {
  // "7," (comma typed, no decimals yet) is 7,0
  const t = text
    .trim()
    .replace(",", ".")
    .replace(/^(\d{1,2})\.$/, "$1");
  if (!t) return null;
  if (/^\d{2,3}$/.test(t)) {
    if (t === "10" || t === "100") return 10;
    return Number(`${t[0]}.${t.slice(1)}`);
  }
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return "invalid";
  const n = Number(t);
  return n >= 0 && n <= 10 ? n : "invalid";
}

/** A mark as shown: always with at least one decimal (6 → "6,0", 7,25 stays "7,25"). */
export function formatScore(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  const r = Math.round(n * 100) / 100;
  return (Number.isInteger(r * 10) ? r.toFixed(1) : String(r)).replace(".", ",");
}

/** A plain number (bonus points, counts): no decimals added ("1", "2,5"). */
export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

/** Excel-style ROUND to one decimal (half away from zero), safe for float noise. */
export function round1(x: number): number {
  return (Math.sign(x) * Math.round(Math.abs(x) * 10 + 1e-9)) / 10;
}

export interface Bonus {
  plus: number;
  minus: number;
}

/** Score after bonus/penalty, kept inside 0–10. */
export function adjusted(raw: number | null, bonus: Bonus | undefined): number | null {
  if (raw === null) return null;
  if (!bonus) return raw;
  const v = raw + bonus.plus - bonus.minus;
  return Math.min(10, Math.max(0, Math.round(v * 100) / 100));
}

export type Values = Record<string, number | null>;

/**
 * Numeric values of a student as they count: the bonus target column carries the bonus. A column
 * with sub-scores is stored already worked out (bonus included, see subValue), so it is used as is.
 */
export function effectiveValues(
  columns: BookColumn[],
  raw: Values,
  bonus: Bonus | undefined,
  target: string | null,
): Values {
  const out: Values = {};
  for (const c of columns) {
    if (!isNumeric(c)) continue;
    const v = raw[c.key] ?? null;
    out[c.key] = target === c.key && !c.subs ? adjusted(v, bonus) : v;
  }
  return out;
}

/**
 * ĐTB môn học kỳ = (tổng ĐĐGtx + 2·ĐĐGgk + 3·ĐĐGck) / (số ĐĐGtx + 5), làm tròn 1 chữ số.
 * Needs GK, CK and at least one TX; `complete` tells whether every column is filled
 * (SMAS only computes the average when nothing is blank).
 */
export function termAverage(
  columns: BookColumn[],
  values: Values,
): { average: number | null; complete: boolean; provisional: number | null } {
  const tx = columns.filter((c) => c.kind === "tx").map((c) => values[c.key] ?? null);
  const gk = columns.find((c) => c.kind === "gk");
  const ck = columns.find((c) => c.kind === "ck");
  const g = gk ? (values[gk.key] ?? null) : null;
  const k = ck ? (values[ck.key] ?? null) : null;
  const filled = tx.filter((v): v is number => v !== null);
  const complete = !!gk && !!ck && g !== null && k !== null && filled.length === tx.length;
  // "tạm tính": the same weights over whatever is filled so far (TX ×1, GK ×2, CK ×3)
  const parts = filled.reduce((a, b) => a + b, 0) + 2 * (g ?? 0) + 3 * (k ?? 0);
  const weight = filled.length + (g === null ? 0 : 2) + (k === null ? 0 : 3);
  const provisional = weight ? round1(parts / weight) : null;
  if (g === null || k === null || !filled.length) return { average: null, complete, provisional };
  const sum = filled.reduce((a, b) => a + b, 0) + 2 * g + 3 * k;
  return { average: round1(sum / (filled.length + 5)), complete, provisional };
}

/** ĐTB cả năm = (ĐTB HK I + 2·ĐTB HK II) / 3. */
export function yearAverage(t1: number | null, t2: number | null): number | null {
  if (t1 === null || t2 === null) return null;
  return round1((t1 + 2 * t2) / 3);
}

// ---------- learning-process records and the bonus suggestion ----------

export const BEHAVIOR_KINDS = [
  "phat_bieu",
  "len_bang",
  "lam_tot",
  "khong_lam_bai",
  "khong_chuan_bi",
  "mat_trat_tu",
] as const;
export type BuiltInKind = (typeof BEHAVIOR_KINDS)[number];
/** The six that were always there, and the teacher's own ("cong_…" adds, "tru_…" takes off). */
export type BehaviorKind = BuiltInKind | `cong_${string}` | `tru_${string}`;
const isBuiltIn = (k: string): k is BuiltInKind =>
  (BEHAVIOR_KINDS as readonly string[]).includes(k);
export const kindSchema = z.custom<BehaviorKind>(
  (v) => typeof v === "string" && (isBuiltIn(v) || /^(cong|tru)_[a-z]{4,20}$/.test(v)),
);
export const BEHAVIOR_LABEL: Record<BuiltInKind, string> = {
  phat_bieu: "Phát biểu",
  len_bang: "Lên bảng",
  lam_tot: "Làm tốt nhiệm vụ",
  khong_lam_bai: "Không làm bài tập",
  // the key stays (records keep it); shown as "Làm thiếu/chép thiếu bài" since 15/12/2026
  khong_chuan_bi: "Làm thiếu/chép thiếu bài",
  mat_trat_tu: "Mất trật tự",
};
const POSITIVE: Record<BuiltInKind, boolean> = {
  phat_bieu: true,
  len_bang: true,
  lam_tot: true,
  khong_lam_bai: false,
  khong_chuan_bi: false,
  mat_trat_tu: false,
};

/** Does a record of this kind add points? */
export const isGood = (k: BehaviorKind): boolean =>
  isBuiltIn(k) ? POSITIVE[k] : k.startsWith("cong_");

/** One thing the teacher records in class, as named and weighed in this book. */
export const bonusItemSchema = z.object({
  kind: kindSchema,
  label: z.string().trim().min(1).max(40),
  points: z.number().min(-10).max(10),
  /** no longer offered; what was recorded with it still counts under its old name */
  off: z.boolean().optional(),
});
export type BonusItem = z.infer<typeof bonusItemSchema>;

export const bonusRuleSchema = z.object({
  enabled: z.boolean(),
  plusKinds: z.array(kindSchema),
  plusEvery: z.number().int().min(1).max(50),
  plusStep: z.number().min(0.05).max(5),
  minusKinds: z.array(kindSchema),
  minusEvery: z.number().int().min(1).max(50),
  minusStep: z.number().min(0.05).max(5),
  /** points each record adds (or takes off) at once; missing kinds use DEFAULT_POINTS */
  points: z.record(z.enum(BEHAVIOR_KINDS), z.number().min(-10).max(10)).optional(),
  /** the teacher's own list, once they changed it; it then decides names and points */
  items: z
    .array(bonusItemSchema)
    .max(60)
    .refine((l) => new Set(l.map((i) => i.kind)).size === l.length)
    .optional(),
});
export type BonusRule = z.infer<typeof bonusRuleSchema>;

export const DEFAULT_RULE: BonusRule = {
  enabled: false,
  plusKinds: ["phat_bieu", "len_bang", "lam_tot"],
  plusEvery: 5,
  plusStep: 0.5,
  minusKinds: ["khong_lam_bai", "khong_chuan_bi"],
  minusEvery: 3,
  minusStep: 0.5,
};

export type Counts = Partial<Record<BehaviorKind, number>>;

/** What the rule would give for these counts; the teacher decides whether to apply it. */
export function suggestBonus(counts: Counts, rule: BonusRule): Bonus {
  const sum = (kinds: BehaviorKind[]) => kinds.reduce((a, k) => a + (counts[k] ?? 0), 0);
  const steps = (n: number, every: number, step: number) =>
    Math.round(Math.floor(n / every) * step * 100) / 100;
  return {
    plus: steps(sum(rule.plusKinds), rule.plusEvery, rule.plusStep),
    minus: steps(sum(rule.minusKinds), rule.minusEvery, rule.minusStep),
  };
}

/** Colour of a score: under 5 red, under 3.5 dark red on a light red ground. */
export function scoreTone(v: number | null | undefined): "" | "low" | "very_low" {
  if (v === null || v === undefined || Number.isNaN(v)) return "";
  if (v < 3.5) return "very_low";
  if (v < 5) return "low";
  return "";
}
export const SCORE_TONE_CLASS: Record<"" | "low" | "very_low", string> = {
  "": "",
  low: "text-red-600 font-semibold",
  very_low: "text-red-900 font-bold bg-red-100",
};
export const scoreClass = (v: number | null | undefined) => SCORE_TONE_CLASS[scoreTone(v)];

/**
 * The column an exam's scores go to when the teacher lets it choose ("Lấy điểm" automatically):
 * the first ĐĐG TX column nobody has a score in yet; when every TX column is used, a new one
 * (TX3, TX4…) is added right after the last TX column. Returns the column key and, when a
 * column was added, the book's new column list.
 */
export function nextTxColumn(
  columns: BookColumn[],
  usedKeys: ReadonlySet<string>,
): { key: string; label: string; columns: BookColumn[] | null } | { error: string } {
  const tx = columns.filter((c) => c.kind === "tx");
  const free = tx.find((c) => !usedKeys.has(c.key));
  if (free) return { key: free.key, label: free.label, columns: null };
  if (columns.length >= 20) return { error: "Sổ điểm đã đủ 20 cột, không thêm cột TX được nữa" };
  const keys = new Set(columns.map((c) => c.key));
  let n = tx.length + 1;
  while (keys.has(`tx${n}`)) n += 1;
  const added: BookColumn = { key: `tx${n}`, kind: "tx", label: `TX${tx.length + 1}` };
  const last = columns.lastIndexOf(tx[tx.length - 1]!);
  const at = last >= 0 ? last + 1 : 0;
  return {
    key: added.key,
    label: added.label,
    columns: [...columns.slice(0, at), added, ...columns.slice(at)],
  };
}

// ---------- điểm phụ (sub-scores of a TX column) and the automatic bonus ----------

export interface SubCell {
  slot: number;
  num: number;
  /** a 10 converted from the bonus: kept until the teacher deletes it */
  green: boolean;
}

export const MAX_SUBS = 30;
/** First slot of the "Điểm kiểm tra online" table of a split column. */
export const ONLINE_BASE = 30;
export const isOnlineSlot = (slot: number) => slot >= ONLINE_BASE;

/** Slot of a sub-score column index: the online table starts at ONLINE_BASE. */
export const subSlot = (col: BookColumn, index: number) =>
  col.subs?.split ? ONLINE_BASE + index : index;
/** Index in the column's labels of a class-wide slot (null for a split column's class marks). */
export function labelIndex(col: BookColumn, slot: number): number | null {
  if (!col.subs?.split) return slot;
  return isOnlineSlot(slot) ? slot - ONLINE_BASE : null;
}
/** Names of the online columns of a split column. */
export const onlineLabels = (count: number) => Array.from({ length: count }, (_, i) => `O${i + 1}`);

/** How many named columns the cells of a column need (the highest class-wide slot + 1). */
export function labelsNeeded(col: BookColumn, cells: SubCell[]): number {
  let n = 0;
  for (const c of cells) {
    const i = labelIndex(col, c.slot);
    if (i !== null) n = Math.max(n, i + 1);
  }
  return n;
}

/** A split column's per-student "Điểm ở lớp" marks, in order. */
export const classCells = (cells: SubCell[]) => cells.filter((c) => !isOnlineSlot(c.slot));

/** Default names of a TX column's sub-scores: the 2nd TX column gives 2.1, 2.2, … */
export function subLabels(columns: BookColumn[], key: string, count: number): string[] {
  const n = columns.filter((c) => c.kind === "tx").findIndex((c) => c.key === key) + 1;
  return Array.from({ length: count }, (_, i) => `${n || 1}.${i + 1}`);
}

/**
 * The value a column with sub-scores shows: average (or sum) of the filled sub-scores, the
 * bonus left over (plus − minus − what became green 10s) added to their total, within 0–10,
 * rounded to one decimal. Null while no sub-score is filled.
 */
export function subValue(cells: SubCell[], mode: "avg" | "sum", net = 0): number | null {
  if (!cells.length) return null;
  const total = cells.reduce((s, c) => s + c.num, 0) + net;
  const v = mode === "sum" ? total : total / cells.length;
  return round1(Math.min(10, Math.max(0, v)));
}

export type BonusPoints = Partial<Record<BehaviorKind, number>>;
export const DEFAULT_POINTS: Record<BuiltInKind, number> = {
  phat_bieu: 1,
  len_bang: 1,
  lam_tot: 2,
  khong_lam_bai: -1,
  khong_chuan_bi: -0.5,
  mat_trat_tu: -1,
};

/** Everything this book records or once recorded, in the teacher's order. */
export function bookItems(rule: BonusRule | null | undefined): BonusItem[] {
  const l = rule?.items ?? [];
  const had = new Set(l.map((i) => i.kind));
  return [
    ...l,
    ...BEHAVIOR_KINDS.filter((k) => !had.has(k)).map((k) => ({
      kind: k,
      label: BEHAVIOR_LABEL[k],
      points: rule?.points?.[k] ?? DEFAULT_POINTS[k],
      ...(rule?.items ? { off: true } : {}),
    })),
  ];
}
export const pointsOf = (rule: BonusRule | null | undefined): BonusPoints =>
  Object.fromEntries(bookItems(rule).map((i) => [i.kind, i.points]));
export function labelOf(k: BehaviorKind, items: readonly BonusItem[] = []): string {
  return items.find((i) => i.kind === k)?.label ?? (isBuiltIn(k) ? BEHAVIOR_LABEL[k] : "Mục khác");
}
/** The kind a typed rise (or fall) of the bonus is written down as. */
export function unitKind(rule: BonusRule | null | undefined, good: boolean): BonusItem | null {
  const l = bookItems(rule).filter((i) => !i.off && (good ? i.points > 0 : i.points < 0));
  const usual = good ? "phat_bieu" : "khong_lam_bai";
  return l.find((i) => i.kind === usual) ?? l[0] ?? null;
}

/** A row of the settings: what stood there before, and what the teacher typed. */
export interface ItemEdit {
  /** null: a new one */
  was: BonusItem | null;
  good: boolean;
  label: string;
  /** without a sign */
  points: number;
  /** a new name for records already made: only the wording changes, not the matter */
  sameThing?: boolean;
}
/**
 * The list after the teacher's changes. Records keep the meaning they were made with: an item
 * renamed to something else after it was used stays, switched off, and a new one takes its place.
 */
export function editItems(
  before: readonly BonusItem[],
  rows: readonly ItemEdit[],
  used: (k: BehaviorKind) => boolean,
  newKind: (good: boolean) => BehaviorKind,
): BonusItem[] {
  const out: BonusItem[] = [];
  const gone = new Map(before.map((i) => [i.kind, i]));
  // what adds stands before what takes off, as on the buttons
  for (const r of [...rows].sort((a, b) => Number(b.good) - Number(a.good))) {
    const label = r.label.trim();
    const points = r.good ? Math.abs(r.points) : -Math.abs(r.points);
    const same =
      r.was &&
      (label === r.was.label || r.sameThing || (!isBuiltIn(r.was.kind) && !used(r.was.kind)));
    if (r.was && same) gone.delete(r.was.kind);
    out.push({ kind: r.was && same ? r.was.kind : newKind(r.good), label, points });
  }
  // taken off the list: kept for the records made with them; an own one never used just goes
  for (const i of gone.values())
    if (isBuiltIn(i.kind) || used(i.kind)) out.push({ ...i, off: true });
  return out;
}
/** Another book of the teacher takes over the list, keeping what its own records need. */
export function shareItems(theirs: BonusRule | null, items: readonly BonusItem[]): BonusRule {
  const here = new Set(items.map((i) => i.kind));
  return {
    ...(theirs ?? DEFAULT_RULE),
    items: [
      ...items,
      ...bookItems(theirs)
        .filter((i) => !here.has(i.kind))
        .map((i) => ({ ...i, off: true })),
    ].slice(0, 60),
  };
}

/** Every record counts at once: plus = sum of positive points, minus = sum of negative ones. */
export function autoBonus(counts: Counts, points: BonusPoints): Bonus {
  let plus = 0;
  let minus = 0;
  for (const [k, n] of Object.entries(counts) as [BehaviorKind, number][]) {
    const p = (points[k] ?? (isBuiltIn(k) ? DEFAULT_POINTS[k] : 0)) * n;
    if (p > 0) plus += p;
    else minus -= p;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { plus: r(plus), minus: r(minus) };
}

export interface BonusTotals {
  plus: number;
  minus: number;
  autoPlus: number;
  autoMinus: number;
  converted: number;
}

/**
 * What is left of the bonus after the green 10s it already became. Green 10s are never taken
 * back: when records are undone and the bonus falls below what was converted, nothing is left
 * (only real penalties below zero still count).
 */
export function netBonus(b: BonusTotals | undefined): number {
  if (!b) return 0;
  const s = shownBonus(b);
  return Math.round((s.plus - s.minus) * 100) / 100;
}

/**
 * The two numbers the teacher sees and types: the bonus not yet turned into green 10s, and every
 * penalty. Both come from the records (plus a manual rest the records cannot express).
 */
export function shownBonus(b: BonusTotals | undefined): Bonus {
  if (!b) return { plus: 0, minus: 0 };
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    plus: r(Math.max(0, b.plus + b.autoPlus - b.converted)),
    minus: r(b.minus + b.autoMinus),
  };
}

/** How many new green 10s the bonus becomes: while more than 10 is left, 10 of it turns green. */
export function greensDue(net: number): number {
  let n = 0;
  let left = net;
  while (left > 10 + 1e-9) {
    left -= 10;
    n += 1;
  }
  return n;
}

/**
 * Put a mark into a slot. A green 10 sitting there moves on to the next free slot after it
 * (several greens keep their order); a non-green mark there is replaced. Returns the new cells,
 * sorted by slot; slots may run past the column's current sub-columns (the caller adds them).
 */
export function placeSub(cells: SubCell[], slot: number, num: number): SubCell[] {
  const at = cells.find((c) => c.slot === slot);
  const rest = cells.filter((c) => c.slot !== slot);
  const out: SubCell[] = [...rest, { slot, num, green: false }];
  if (at?.green) {
    let s = slot + 1;
    while (out.some((c) => c.slot === s)) s += 1;
    out.push({ slot: s, num: at.num, green: true });
  }
  return out.sort((a, b) => a.slot - b.slot);
}

/** Add green 10s in the first free slots. */
export function addGreens(cells: SubCell[], count: number): SubCell[] {
  const out = [...cells];
  for (let i = 0; i < count; i++) {
    let s = 0;
    while (out.some((c) => c.slot === s)) s += 1;
    out.push({ slot: s, num: 10, green: true });
  }
  return out.sort((a, b) => a.slot - b.slot);
}

/** The first slot with no mark (the next sub-column when every one is used). */
export function firstFreeSlot(cells: SubCell[]): number {
  let s = 0;
  while (cells.some((c) => c.slot === s)) s += 1;
  return s;
}

/**
 * The bonus as one plus/minus pair, for effectiveValues on a column without sub-scores: manual
 * and automatic parts together, the green 10s already given counted as spent.
 */
export function totalBonus(b: BonusTotals | undefined): Bonus | undefined {
  if (!b) return undefined;
  const n = netBonus(b);
  return n >= 0 ? { plus: n, minus: 0 } : { plus: 0, minus: -n };
}

/** One more sub-score column (named like its neighbours: 1.4 after 1.3), at most 30. */
export function withExtraSub(columns: BookColumn[], key: string): BookColumn[] {
  return columns.map((c) => {
    if (c.key !== key || !c.subs) return c;
    if (c.subs.labels.length >= MAX_SUBS)
      throw new Error(`Cột ${c.label} đã đủ ${MAX_SUBS} điểm phụ`);
    const next = c.subs.split
      ? onlineLabels(c.subs.labels.length + 1).pop()!
      : subLabels(columns, key, c.subs.labels.length + 1).pop()!;
    return { ...c, subs: { ...c.subs, labels: [...c.subs.labels, next] } };
  });
}

export type Rank = "tot" | "kha" | "dat" | "chua_dat";
export const RANK_LABEL: Record<Rank, string> = {
  tot: "Tốt",
  kha: "Khá",
  dat: "Đạt",
  chua_dat: "Chưa đạt",
};
/**
 * The level a subject mark reaches, with the thresholds Thông tư 22/2021 uses for a subject's
 * average: Tốt from 8,0, Khá from 6,5, Đạt from 5,0, below that Chưa đạt. (The term result of a
 * student combines all subjects; this is the level of one mark.)
 */
export function markRank(v: number): Rank {
  if (v >= 8) return "tot";
  if (v >= 6.5) return "kha";
  if (v >= 5) return "dat";
  return "chua_dat";
}

// ---- "Vào điểm hàng loạt": one column (or one sub-score column) typed for the whole class ----

/**
 * Where a bulk entry goes: the column's own mark (a column without sub-scores), one named
 * sub-score column (its slot), a new named sub-score column, or one more "Điểm ở lớp" mark of
 * a split column (each student's next free place).
 */
export type BulkTarget =
  { kind: "column" } | { kind: "slot"; slot: number } | { kind: "new" } | { kind: "class" };

/** The slot a bulk entry writes (null for "column" and "class", which have none shared). */
export function bulkSlot(col: BookColumn, target: BulkTarget): number | null {
  if (target.kind === "slot") {
    const i = col.subs ? labelIndex(col, target.slot) : null;
    if (i === null || i >= (col.subs?.labels.length ?? 0))
      throw new Error("Không có cột điểm phụ này");
    return target.slot;
  }
  if (target.kind === "new") {
    const n = col.subs?.labels.length ?? 0;
    if (n >= MAX_SUBS) throw new Error(`Cột ${col.label} đã đủ ${MAX_SUBS} điểm phụ`);
    return subSlot(col, n);
  }
  return null;
}

/**
 * One student's sub-scores after a bulk entry: a blank clears a named slot (green 10s from the
 * bonus are kept), and adds nothing elsewhere.
 */
export function bulkCells(
  col: BookColumn,
  before: SubCell[],
  target: BulkTarget,
  num: number | null,
): SubCell[] {
  if (target.kind === "class") {
    if (!col.subs?.split) throw new Error("Cột này không có Điểm ở lớp");
    if (num === null) return before;
    const slot = firstFreeSlot(classCells(before));
    if (slot >= ONLINE_BASE) throw new Error(`Đã đủ ${ONLINE_BASE} điểm ở lớp`);
    return [...before, { slot, num, green: false }].sort((a, b) => a.slot - b.slot);
  }
  const slot = bulkSlot(col, target);
  if (slot === null) return before;
  // a blank (or "Xóa điểm") removes the typed mark; a green 10 from the bonus stays
  return num === null
    ? before.filter((c) => c.slot !== slot || c.green)
    : placeSub(before, slot, num);
}

/**
 * A typed mark that is complete as it stands: two digits ("72" = 7,2; "10" = 10,0) or two
 * decimals ("7,25"). Typing one moves on to the next student by itself.
 */
export function isWholeMark(text: string): boolean {
  return /^(\d\d|\d{1,2}[.,]\d\d)$/.test(text.trim()) && parseScore(text) !== "invalid";
}
