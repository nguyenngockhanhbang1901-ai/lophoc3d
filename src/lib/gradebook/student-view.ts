// What a student sees of their own marks in the teacher's gradebook ("Kết quả học tập"): read
// only, numbers as they count (bonus included), sub-scores listed, no comments or bonus details.
import {
  classCells,
  ONLINE_BASE,
  effectiveValues,
  isNumeric,
  markRank,
  shownBonus,
  termAverage,
  totalBonus,
  yearAverage,
  type BonusTotals,
  type BookColumn,
  type Rank,
  type SubCell,
  type Values,
} from "./scores";

export interface StudentMark {
  key: string;
  label: string;
  kind: "tx" | "gk" | "ck" | "dg";
  value: number | null;
  /** Đ / CĐ of a column graded by comment */
  text: string | null;
  /**
   * the sub-scores of a TX column that has them, in order; green = a 10 earned from bonus;
   * part "lop" / "onl" when the column has two tables (Điểm ở lớp, Điểm kiểm tra online)
   */
  subs?: { label: string; num: number | null; green: boolean; part?: "lop" | "onl" }[];
}

export interface StudentBook {
  id: string;
  subject: string;
  semester: 1 | 2;
  schoolYear: string;
  marks: StudentMark[];
  /** ĐTB môn học kỳ once GK, CK and a TX are in; otherwise the provisional value (marked *) */
  average: number | null;
  provisional: boolean;
  rank: Rank | null;
  /** Điểm cộng / Điểm trừ as the teacher's boxes show them, and the column they count in */
  bonus: { plus: number; minus: number; column: string | null };
}

export interface StudentBookSource {
  id: string;
  subject: string;
  semester: 1 | 2;
  school_year: string;
  columns: BookColumn[];
  bonus_target: string | null;
}

function bonusTarget(book: StudentBookSource): string | null {
  const t = book.bonus_target;
  if (t && book.columns.some((c) => c.key === t && c.kind === "tx")) return t;
  return book.columns.find((c) => c.kind === "tx")?.key ?? null;
}

export function studentBook(
  book: StudentBookSource,
  scores: { column_key: string; num: number | null; txt: string | null }[],
  bonus: BonusTotals | undefined,
  subs: Map<string, SubCell[]>,
): StudentBook {
  const raw: Values = {};
  const text = new Map<string, string | null>();
  for (const s of scores) {
    raw[s.column_key] = s.num;
    text.set(s.column_key, s.txt);
  }
  const eff = effectiveValues(book.columns, raw, totalBonus(bonus), bonusTarget(book));
  const marks: StudentMark[] = [];
  for (const c of book.columns) {
    if (c.kind === "nx") continue;
    const mark: StudentMark = {
      key: c.key,
      label: c.label,
      kind: c.kind,
      value: isNumeric(c) ? (eff[c.key] ?? null) : null,
      text: c.kind === "dg" ? (text.get(c.key) ?? null) : null,
    };
    if (c.subs?.split) {
      const cells = subs.get(c.key) ?? [];
      const n = book.columns.filter((x) => x.kind === "tx").findIndex((x) => x.key === c.key) + 1;
      const mine = classCells(cells);
      const online = Math.max(
        c.subs.labels.length,
        ...cells.filter((x) => x.slot >= ONLINE_BASE).map((x) => x.slot - ONLINE_BASE + 1),
      );
      mark.subs = [
        ...mine.map((x, i) => ({
          label: `${n || 1}.${i + 1}`,
          num: x.num,
          green: x.green,
          part: "lop" as const,
        })),
        ...Array.from({ length: online }, (_, i) => {
          const cell = cells.find((x) => x.slot === ONLINE_BASE + i);
          return {
            label: c.subs!.labels[i] ?? `O${i + 1}`,
            num: cell?.num ?? null,
            green: false,
            part: "onl" as const,
          };
        }),
      ];
    } else if (c.subs) {
      const cells = subs.get(c.key) ?? [];
      const last = Math.max(c.subs.labels.length, ...cells.map((x) => x.slot + 1));
      mark.subs = Array.from({ length: last }, (_, i) => {
        const cell = cells.find((x) => x.slot === i);
        return {
          label: c.subs!.labels[i] ?? `${i + 1}`,
          num: cell?.num ?? null,
          green: cell?.green ?? false,
        };
      });
    }
    marks.push(mark);
  }
  const t = termAverage(book.columns, eff);
  const average = t.average ?? t.provisional;
  return {
    id: book.id,
    subject: book.subject,
    semester: book.semester,
    schoolYear: book.school_year,
    marks,
    average,
    provisional: t.average === null && t.provisional !== null,
    rank: average === null ? null : markRank(average),
    bonus: {
      ...shownBonus(bonus),
      column: book.columns.find((c) => c.key === bonusTarget(book))?.label ?? null,
    },
  };
}

/** ĐTB cả năm of a subject when both terms of the same school year have a final average. */
export function yearAverages(
  books: StudentBook[],
): { subject: string; schoolYear: string; value: number }[] {
  const out: { subject: string; schoolYear: string; value: number }[] = [];
  for (const b of books) {
    if (b.semester !== 2 || b.provisional || b.average === null) continue;
    const first = books.find(
      (x) =>
        x.semester === 1 &&
        x.subject === b.subject &&
        x.schoolYear === b.schoolYear &&
        !x.provisional,
    );
    const v = yearAverage(first?.average ?? null, b.average);
    if (v !== null) out.push({ subject: b.subject, schoolYear: b.schoolYear, value: v });
  }
  return out;
}
