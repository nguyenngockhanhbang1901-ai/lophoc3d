// What a student's Điểm cộng / Điểm trừ is made of, line by line: what for, which day, why.
// The lines of a side add up to its box (plus the part already turned into green 10s).
import { formatNumber, type BonusTotals } from "./scores";

export interface BonusLine {
  /** YYYY-MM-DD, or null when the day was not kept */
  day: string | null;
  what: string;
  reason: string;
  /** above 0: added, below 0: taken off */
  points: number;
}
export interface BonusDetails {
  lines: BonusLine[];
  /** bonus already turned into green 10s: no longer in the Điểm cộng box */
  converted: number;
}

/** Records made by typing in the bonus boxes without a reason. */
export const TYPED_NOTE = "Sửa từ sổ điểm";

export function bonusLines(from: {
  records: { day: string; label: string; note: string; points: number }[];
  exams: { day: string | null; title: string; score: number; points: number; range: string }[];
  /** what was typed in the boxes and is less than one record */
  typed: Pick<BonusTotals, "plus" | "minus"> & { note: string; day: string | null };
}): BonusLine[] {
  const { typed } = from;
  const typedLine = (points: number): BonusLine[] =>
    points
      ? [{ day: typed.day, what: "Giáo viên nhập trong sổ điểm", reason: typed.note, points }]
      : [];
  return [
    ...from.records
      .filter((r) => r.points)
      .map((r) => ({
        day: r.day,
        what: r.label,
        reason: r.note === TYPED_NOTE ? "Giáo viên nhập trong sổ điểm" : r.note,
        points: r.points,
      })),
    ...from.exams.map((x) => ({
      day: x.day,
      what: `Bài thi “${x.title}”`,
      reason: `Bài được ${formatNumber(x.score) || "0"} điểm (mức ${x.range})`,
      points: x.points,
    })),
    ...typedLine(typed.plus),
    ...typedLine(-typed.minus),
  ].sort((a, b) => (b.day ?? "").localeCompare(a.day ?? ""));
}
