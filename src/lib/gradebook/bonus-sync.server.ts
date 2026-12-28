// The bonus boxes and "Ghi nhận trong tiết" tell one story: typing a new Điểm cộng / Điểm trừ
// adds or removes the student's records of this subject in the term (newest first; a typed rise
// becomes Phát biểu, a typed penalty Không làm BT), and only what records cannot express (a part
// smaller than one record's points) stays as the book's manual bonus.
import { examDb } from "@/lib/exam/db.server";
import { bonusTotals, examBonuses } from "@/lib/exam/counted.server";
import { vnToday } from "@/lib/homeroom/periods";
import { TYPED_NOTE } from "./bonus-details";
import { pointsOf, unitKind, type BehaviorKind, type BonusRule } from "./scores";

export interface SyncBook {
  id: string;
  class_id: string;
  subject: string;
  bonus_rule: BonusRule | null;
}

interface EventRow {
  id: string;
  kind: BehaviorKind;
  owner_id: string;
  created_at: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Which records go and how many new ones come so that the side adds up to `target`: the newest
 * of the teacher's own records go while the total is above it, then whole records of `unit`
 * points fill the gap and the rest (less than one record) is returned as `manual`.
 */
export function planSide(
  events: { id: string; weight: number; own: boolean }[],
  target: number,
  unit: number,
): { remove: string[]; add: number; manual: number } {
  let sum = events.reduce((a, e) => a + e.weight, 0);
  const remove: string[] = [];
  // newest first, skipping a record that would take the side below the target: going below would
  // mean adding a new record dated today in its place, and the real day of that record is lost
  for (const e of [...events].reverse()) {
    if (sum <= target + 1e-9) break;
    if (!e.own || sum - e.weight < target - 1e-9) continue;
    remove.push(e.id);
    sum -= e.weight;
  }
  // still above it (only records bigger than the gap are left): the newest of them goes
  for (const e of [...events].reverse()) {
    if (sum <= target + 1e-9) break;
    if (!e.own || remove.includes(e.id)) continue;
    remove.push(e.id);
    sum -= e.weight;
  }
  const gap = Math.max(0, target - sum);
  const add = unit > 0 ? Math.floor(gap / unit + 1e-9) : 0;
  return { remove, add, manual: r2(Math.max(0, gap - add * unit)) };
}

/** The day new records get: the day chosen (today when none), kept inside the term. */
export function recordDay(term: { from: string; to: string }, today = vnToday()): string {
  if (today < term.from) return term.from;
  if (today > term.to) return term.to;
  return today;
}

/**
 * Make the student's bonus show `plus` (still to count, after green 10s) and `minus`.
 * Returns the old shown values (for the log). The caller works the book out again.
 */
export async function syncBonus(
  book: SyncBook,
  ownerId: string,
  studentId: string,
  term: { from: string; to: string },
  plus: number,
  minus: number,
  /** the teacher's reason, kept with the records made */
  note = "",
  /** the day the points were earned (YYYY-MM-DD); today when not given */
  onDay?: string,
): Promise<void> {
  const db = examDb();
  const points = pointsOf(book.bonus_rule);
  const [riseBy, fallBy] = [unitKind(book.bonus_rule, true), unitKind(book.bonus_rule, false)];
  const [{ data: evs, error }, { data: row }, exams] = await Promise.all([
    db
      .from("hr_behavior_events")
      .select("id,kind,owner_id,created_at")
      .eq("class_id", book.class_id)
      .eq("subject", book.subject)
      .eq("student_id", studentId)
      .gte("day", term.from)
      .lte("day", term.to)
      .order("created_at"),
    db
      .from("gb_bonus")
      .select("converted")
      .eq("book_id", book.id)
      .eq("student_id", studentId)
      .maybeSingle(),
    examBonuses(book, [studentId]),
  ]);
  if (error) throw new Error("Không tải được ghi nhận");
  const events = (evs ?? []) as EventRow[];
  const converted = Number((row as { converted?: number | string } | null)?.converted ?? 0);
  // the part online exams give is not made of records: it stays, the records make up the rest
  const exam = bonusTotals(exams).get(studentId) ?? { plus: 0, minus: 0 };
  const show = (n: number) => String(n).replace(".", ",");
  if (plus + converted < exam.plus - 1e-9 || minus < exam.minus - 1e-9)
    throw new Error(
      `Bài thi trực tuyến đang cho em này cộng ${show(exam.plus)}, trừ ${show(exam.minus)}: không giảm xuống thấp hơn được ở đây. Hãy sửa mức cộng/trừ ở bài thi, hoặc nhập thêm vào ô còn lại để bù.`,
    );
  const side = (positive: boolean) =>
    events
      .filter((e) => (positive ? (points[e.kind] ?? 0) > 0 : (points[e.kind] ?? 0) < 0))
      .map((e) => ({
        id: e.id,
        weight: Math.abs(points[e.kind] ?? 0),
        own: e.owner_id === ownerId,
      }));
  const up = planSide(side(true), r2(plus + converted - exam.plus), riseBy?.points ?? 0);
  const down = planSide(side(false), r2(minus - exam.minus), -(fallBy?.points ?? 0));

  const remove = [...up.remove, ...down.remove];
  if (remove.length) {
    const { error: e } = await db
      .from("hr_behavior_events")
      .delete()
      .in("id", remove)
      .eq("owner_id", ownerId);
    if (e) throw new Error("Không xóa được ghi nhận");
  }
  const today = vnToday();
  const day = recordDay(term, onDay && onDay <= today ? onDay : today);
  const make = (kind: BehaviorKind, n: number) =>
    Array.from({ length: n }, () => ({
      class_id: book.class_id,
      student_id: studentId,
      owner_id: ownerId,
      day,
      kind,
      subject: book.subject,
      note: note || TYPED_NOTE,
    }));
  const add = [
    ...(riseBy ? make(riseBy.kind, up.add) : []),
    ...(fallBy ? make(fallBy.kind, down.add) : []),
  ];
  if (add.length) {
    const { error: e } = await db.from("hr_behavior_events").insert(add);
    if (e) throw new Error("Không lưu được ghi nhận");
  }
  const { error: e } = await db.from("gb_bonus").upsert(
    {
      book_id: book.id,
      student_id: studentId,
      plus: Math.min(99.99, up.manual),
      minus: Math.min(99.99, down.manual),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "book_id,student_id" },
  );
  if (e) throw new Error("Không lưu được điểm cộng/trừ");
}

/**
 * Manual bonuses typed before the boxes were tied to the records: turn the whole-record part into
 * records once (what is left is less than one record). Returns the students changed.
 */
export async function recordsFromManual(
  book: SyncBook,
  ownerId: string,
  term: { from: string; to: string },
  rows: {
    student_id: string;
    plus: number;
    minus: number;
    auto_plus: number;
    auto_minus: number;
    converted: number;
  }[],
): Promise<string[]> {
  const up = unitKind(book.bonus_rule, true)?.points ?? 0;
  const down = -(unitKind(book.bonus_rule, false)?.points ?? 0);
  const changed: string[] = [];
  for (const b of rows) {
    if (!((up > 0 && b.plus >= up - 1e-9) || (down > 0 && b.minus >= down - 1e-9))) continue;
    const plus = Math.max(0, b.plus + b.auto_plus - b.converted);
    const minus = b.minus + b.auto_minus;
    await syncBonus(book, ownerId, b.student_id, term, r2(plus), r2(minus));
    changed.push(b.student_id);
  }
  return changed;
}
