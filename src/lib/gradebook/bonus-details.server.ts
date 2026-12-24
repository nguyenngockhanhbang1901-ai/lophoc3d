import { examBonuses } from "@/lib/exam/counted.server";
import { examDb } from "@/lib/exam/db.server";
import { vnToday } from "@/lib/homeroom/periods";
import { bonusLines, type BonusDetails } from "./bonus-details";
import { bookItems, labelOf, pointsOf, type BehaviorKind, type BonusRule } from "./scores";
import { termRange } from "./subscores.server";

/** The same records, exams and typed rest refreshBook adds up, one line each. */
export async function bonusDetails(
  book: {
    id: string;
    class_id: string;
    subject: string;
    semester: 1 | 2;
    school_year: string;
    bonus_rule: BonusRule | null;
  },
  studentId: string,
): Promise<BonusDetails> {
  const db = examDb();
  const term = await termRange(book.class_id, book.school_year, book.semester);
  const [events, bonus, exams] = await Promise.all([
    db
      .from("hr_behavior_events")
      .select("day,kind,note")
      .eq("class_id", book.class_id)
      .eq("subject", book.subject)
      .eq("student_id", studentId)
      .gte("day", term.from)
      .lte("day", term.to),
    db
      .from("gb_bonus")
      .select("plus,minus,converted,note")
      .eq("book_id", book.id)
      .eq("student_id", studentId)
      .maybeSingle(),
    examBonuses(book, [studentId]),
  ]);
  if (events.error || bonus.error) throw new Error("Chưa tải được chi tiết điểm cộng/trừ");
  const items = bookItems(book.bonus_rule);
  const points = pointsOf(book.bonus_rule);
  const row = (bonus.data ?? {}) as {
    plus?: number | string;
    minus?: number | string;
    converted?: number | string;
    note?: string | null;
  };
  return {
    converted: Number(row.converted ?? 0),
    lines: bonusLines({
      records: (
        (events.data ?? []) as { day: string; kind: BehaviorKind; note: string | null }[]
      ).map((e) => ({
        day: e.day,
        label: labelOf(e.kind, items),
        note: e.note ?? "",
        points: points[e.kind] ?? 0,
      })),
      exams: exams.map((x) => ({ ...x, day: x.at ? vnToday(new Date(x.at)) : null })),
      typed: {
        plus: Number(row.plus ?? 0),
        minus: Number(row.minus ?? 0),
        note: row.note ?? "",
        day: null,
      },
    }),
  };
}
