import { examDb } from "@/lib/exam/db.server";
import type { BonusDetails } from "./bonus-details";
import { bonusDetails } from "./bonus-details.server";
import type { BonusTotals, SubCell } from "./scores";
import { refreshBookById } from "./subscores.server";
import { studentBook, type StudentBook, type StudentBookSource } from "./student-view";

const n = (v: number | string | null) => (v === null ? null : Number(v));

/** Every gradebook of the student's class (any subject, any term), this student's row only. */
export async function studentGrades(student: {
  id: string;
  class_id: string;
  owner_id: string;
}): Promise<StudentBook[]> {
  const db = examDb();
  const readBooks = async () => {
    const { data, error } = await db
      .from("gb_books")
      .select("id,subject,semester,school_year,columns,bonus_target")
      .eq("class_id", student.class_id)
      .eq("owner_id", student.owner_id);
    if (error) throw new Error("Chưa tải được sổ điểm, hãy thử lại");
    return (data ?? []) as StudentBookSource[];
  };
  let list = await readBooks();
  if (!list.length) return [];
  const ids = list.map((b) => b.id);
  // settle this student first, as opening the book does for the teacher: both must read the same
  // bonus and penalty. If that fails the stored marks are still shown.
  await Promise.all(ids.map((id) => refreshBookById(id, [student.id]).catch(() => undefined)));
  // a new green 10 may have added a sub-score column
  list = await readBooks();
  const [scores, bonus, subs] = await Promise.all([
    db
      .from("gb_scores")
      .select("book_id,column_key,num,txt")
      .eq("student_id", student.id)
      .in("book_id", ids),
    db
      .from("gb_bonus")
      .select("book_id,plus,minus,auto_plus,auto_minus,converted")
      .eq("student_id", student.id)
      .in("book_id", ids),
    db
      .from("gb_subscores")
      .select("book_id,column_key,slot,num,green")
      .eq("student_id", student.id)
      .in("book_id", ids),
  ]);
  if (scores.error || bonus.error || subs.error)
    throw new Error("Chưa tải được sổ điểm, hãy thử lại");
  const out = list.map((b) => {
    const mine = (
      (scores.data ?? []) as {
        book_id: string;
        column_key: string;
        num: number | string | null;
        txt: string | null;
      }[]
    )
      .filter((s) => s.book_id === b.id)
      .map((s) => ({ column_key: s.column_key, num: n(s.num), txt: s.txt }));
    const br = (
      (bonus.data ?? []) as {
        book_id: string;
        plus: number | string;
        minus: number | string;
        auto_plus: number | string;
        auto_minus: number | string;
        converted: number | string;
      }[]
    ).find((x) => x.book_id === b.id);
    const totals: BonusTotals | undefined = br && {
      plus: Number(br.plus),
      minus: Number(br.minus),
      autoPlus: Number(br.auto_plus),
      autoMinus: Number(br.auto_minus),
      converted: Number(br.converted),
    };
    const cells = new Map<string, SubCell[]>();
    for (const s of (subs.data ?? []) as {
      book_id: string;
      column_key: string;
      slot: number;
      num: number | string;
      green: boolean;
    }[]) {
      if (s.book_id !== b.id) continue;
      cells.set(s.column_key, [
        ...(cells.get(s.column_key) ?? []),
        { slot: s.slot, num: Number(s.num), green: s.green },
      ]);
    }
    return studentBook(b, mine, totals, cells);
  });
  return out.sort(
    (a, b) =>
      b.schoolYear.localeCompare(a.schoolYear) ||
      b.semester - a.semester ||
      a.subject.localeCompare(b.subject, "vi"),
  );
}

/** One book's bonus and penalty line by line: only a book of the student's class, only their own. */
export async function studentBonusDetails(
  student: { id: string; class_id: string; owner_id: string },
  bookId: string,
): Promise<BonusDetails> {
  const { data } = await examDb()
    .from("gb_books")
    .select("id,class_id,subject,semester,school_year,bonus_rule")
    .eq("id", bookId)
    .eq("class_id", student.class_id)
    .eq("owner_id", student.owner_id)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy sổ điểm");
  return bonusDetails(data as Parameters<typeof bonusDetails>[0], student.id);
}
