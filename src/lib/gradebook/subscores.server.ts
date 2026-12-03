// Server side of "điểm phụ" and the automatic bonus. After anything that can change a student's
// marks (a sub-score typed or deleted, a learning-process record, a manual bonus, the book's
// settings, an online exam's mark), refreshBook works everything out again with the pure rules of
// scores.ts: the automatic bonus from the term's records, the green 10s the bonus becomes, and the
// value each column with sub-scores shows (stored in gb_scores, so the SMAS export, the homeroom
// evaluation and every other reader keep reading one mark per column).
import { examDb } from "@/lib/exam/db.server";
import { periodRange, vnToday } from "@/lib/homeroom/periods";
import {
  DEFAULT_POINTS,
  MAX_SUBS,
  addGreens,
  autoBonus,
  greensDue,
  netBonus,
  placeSub,
  subLabels,
  subValue,
  type BehaviorKind,
  type BonusRule,
  type BookColumn,
  type Counts,
  type SubCell,
} from "./scores";

export interface BookRef {
  id: string;
  class_id: string;
  subject: string;
  columns: BookColumn[];
  bonus_target: string | null;
  bonus_rule: BonusRule | null;
}

type SubMap = Map<string, Map<string, SubCell[]>>;

export async function loadSubs(bookId: string, studentIds?: string[]): Promise<SubMap> {
  let q = examDb()
    .from("gb_subscores")
    .select("student_id,column_key,slot,num,green")
    .eq("book_id", bookId);
  if (studentIds) q = q.in("student_id", studentIds);
  const { data, error } = await q;
  if (error) throw new Error("Không tải được điểm phụ");
  const out: SubMap = new Map();
  for (const r of (data ?? []) as {
    student_id: string;
    column_key: string;
    slot: number;
    num: number | string;
    green: boolean;
  }[]) {
    const byCol = out.get(r.student_id) ?? new Map<string, SubCell[]>();
    out.set(r.student_id, byCol);
    byCol.set(r.column_key, [
      ...(byCol.get(r.column_key) ?? []),
      { slot: r.slot, num: Number(r.num), green: r.green },
    ]);
  }
  for (const byCol of out.values())
    for (const [k, cells] of byCol)
      byCol.set(
        k,
        cells.sort((a, b) => a.slot - b.slot),
      );
  return out;
}

/** Replace one student's sub-scores of one column (only the rows that changed are written). */
export async function writeSubs(
  bookId: string,
  studentId: string,
  key: string,
  before: SubCell[],
  after: SubCell[],
): Promise<void> {
  const db = examDb();
  const now = new Date().toISOString();
  const gone = before.filter((b) => !after.some((a) => a.slot === b.slot));
  for (const g of gone) {
    const { error } = await db
      .from("gb_subscores")
      .delete()
      .eq("book_id", bookId)
      .eq("student_id", studentId)
      .eq("column_key", key)
      .eq("slot", g.slot);
    if (error) throw new Error("Không lưu được điểm phụ");
  }
  const changed = after.filter(
    (a) => !before.some((b) => b.slot === a.slot && b.num === a.num && b.green === a.green),
  );
  if (changed.length) {
    const { error } = await db.from("gb_subscores").upsert(
      changed.map((c) => ({
        book_id: bookId,
        student_id: studentId,
        column_key: key,
        slot: c.slot,
        num: c.num,
        green: c.green,
        updated_at: now,
      })),
      { onConflict: "book_id,student_id,column_key,slot" },
    );
    if (error) throw new Error("Không lưu được điểm phụ");
  }
}

/** Columns grow to hold their highest slot (named 1.4, 1.5… by default), at most 30. */
export function grownColumns(
  columns: BookColumn[],
  need: Map<string, number>,
): BookColumn[] | null {
  let changed = false;
  const out = columns.map((c) => {
    const n = need.get(c.key);
    if (!c.subs || !n || n <= c.subs.labels.length) return c;
    if (n > MAX_SUBS) throw new Error(`Cột ${c.label} đã đủ ${MAX_SUBS} điểm phụ`);
    changed = true;
    const names = subLabels(columns, c.key, n);
    return {
      ...c,
      subs: { ...c.subs, labels: [...c.subs.labels, ...names.slice(c.subs.labels.length)] },
    };
  });
  return changed ? out : null;
}

/** Turn on sub-scores for a TX column: a mark already in it becomes its first sub-score. */
export async function enableSubs(book: BookRef, key: string): Promise<BookColumn[]> {
  const col = book.columns.find((c) => c.key === key);
  if (!col || col.kind !== "tx") throw new Error("Chỉ cột ĐĐG thường xuyên có điểm phụ");
  if (col.subs) return book.columns;
  const db = examDb();
  const columns = book.columns.map((c) =>
    c.key === key
      ? { ...c, subs: { labels: subLabels(book.columns, key, 1), mode: "avg" as const } }
      : c,
  );
  const { data } = await db
    .from("gb_scores")
    .select("student_id,num")
    .eq("book_id", book.id)
    .eq("column_key", key);
  const marks = ((data ?? []) as { student_id: string; num: number | string | null }[]).filter(
    (r) => r.num !== null,
  );
  if (marks.length) {
    const { error } = await db.from("gb_subscores").upsert(
      marks.map((r) => ({
        book_id: book.id,
        student_id: r.student_id,
        column_key: key,
        slot: 0,
        num: Number(r.num),
        green: false,
      })),
      { onConflict: "book_id,student_id,column_key,slot" },
    );
    if (error) throw new Error("Không chuyển được điểm cũ thành điểm phụ");
  }
  const { error } = await db
    .from("gb_books")
    .update({ columns, updated_at: new Date().toISOString() })
    .eq("id", book.id);
  if (error) throw new Error("Không lưu được sổ điểm");
  book.columns = columns;
  return columns;
}

/** The column the bonus goes to: the one chosen, else the first TX column. */
export function bonusColumn(book: Pick<BookRef, "columns" | "bonus_target">): string | null {
  const t = book.bonus_target;
  if (t && book.columns.some((c) => c.key === t && c.kind === "tx")) return t;
  return book.columns.find((c) => c.kind === "tx")?.key ?? null;
}

interface BonusRow {
  student_id: string;
  plus: number | string;
  minus: number | string;
  auto_plus: number | string;
  auto_minus: number | string;
  converted: number | string;
}

/**
 * Work out a book again for some students (all when omitted): automatic bonus from the term's
 * records, green 10s for a bonus above 10, and the stored value of every column with sub-scores.
 */
export async function refreshBook(
  book: BookRef,
  term: { from: string; to: string },
  studentIds?: string[],
): Promise<void> {
  const db = examDb();
  let students = studentIds;
  if (!students) {
    const { data } = await db.from("exam_students").select("id").eq("class_id", book.class_id);
    students = ((data ?? []) as { id: string }[]).map((s) => s.id);
  }
  if (!students.length) return;

  const [events, bonusRows] = await Promise.all([
    db
      .from("hr_behavior_events")
      .select("student_id,kind")
      .eq("class_id", book.class_id)
      .eq("subject", book.subject)
      .gte("day", term.from)
      .lte("day", term.to)
      .in("student_id", students),
    db
      .from("gb_bonus")
      .select("student_id,plus,minus,auto_plus,auto_minus,converted")
      .eq("book_id", book.id)
      .in("student_id", students),
  ]);
  const counts = new Map<string, Counts>();
  for (const e of (events.data ?? []) as { student_id: string; kind: BehaviorKind }[]) {
    const c = counts.get(e.student_id) ?? {};
    c[e.kind] = (c[e.kind] ?? 0) + 1;
    counts.set(e.student_id, c);
  }
  const bonus = new Map(((bonusRows.data ?? []) as BonusRow[]).map((b) => [b.student_id, b]));
  const points = { ...DEFAULT_POINTS, ...(book.bonus_rule?.points ?? {}) };
  const target = bonusColumn(book);

  // 1) automatic bonus and the green 10s it becomes
  const now = new Date().toISOString();
  let subs = await loadSubs(book.id, students);
  const need = new Map<string, number>();
  for (const id of students) {
    const auto = autoBonus(counts.get(id) ?? {}, points);
    const row = bonus.get(id);
    const totals = {
      plus: Number(row?.plus ?? 0),
      minus: Number(row?.minus ?? 0),
      autoPlus: auto.plus,
      autoMinus: auto.minus,
      converted: Number(row?.converted ?? 0),
    };
    const greens = target ? greensDue(netBonus(totals)) : 0;
    if (greens && target) {
      if (!book.columns.find((c) => c.key === target)?.subs) {
        await enableSubs(book, target);
        subs = await loadSubs(book.id, students);
      }
      const before = subs.get(id)?.get(target) ?? [];
      const after = addGreens(before, greens);
      await writeSubs(book.id, id, target, before, after);
      const byCol = subs.get(id) ?? new Map<string, SubCell[]>();
      byCol.set(target, after);
      subs.set(id, byCol);
      need.set(target, Math.max(need.get(target) ?? 0, after[after.length - 1]!.slot + 1));
      totals.converted += 10 * greens;
    }
    if (
      !row ||
      Number(row.auto_plus) !== totals.autoPlus ||
      Number(row.auto_minus) !== totals.autoMinus ||
      Number(row.converted) !== totals.converted
    ) {
      const { error } = await db.from("gb_bonus").upsert(
        {
          book_id: book.id,
          student_id: id,
          plus: totals.plus,
          minus: totals.minus,
          auto_plus: totals.autoPlus,
          auto_minus: totals.autoMinus,
          converted: totals.converted,
          ...(row ? {} : { note: "" }),
          updated_at: now,
        },
        { onConflict: "book_id,student_id" },
      );
      if (error) throw new Error("Không lưu được điểm cộng/trừ");
    }
    bonus.set(id, {
      student_id: id,
      plus: totals.plus,
      minus: totals.minus,
      auto_plus: totals.autoPlus,
      auto_minus: totals.autoMinus,
      converted: totals.converted,
    });
  }
  const grown = grownColumns(book.columns, need);
  if (grown) {
    await db.from("gb_books").update({ columns: grown }).eq("id", book.id);
    book.columns = grown;
  }

  // 2) the value each column with sub-scores shows
  const subCols = book.columns.filter((c) => c.subs);
  if (!subCols.length) return;
  const { data: stored } = await db
    .from("gb_scores")
    .select("student_id,column_key,num")
    .eq("book_id", book.id)
    .in("student_id", students)
    .in(
      "column_key",
      subCols.map((c) => c.key),
    );
  const have = new Map(
    (
      (stored ?? []) as { student_id: string; column_key: string; num: number | string | null }[]
    ).map((r) => [`${r.student_id}|${r.column_key}`, r.num === null ? null : Number(r.num)]),
  );
  for (const id of students)
    for (const c of subCols) {
      const b = bonus.get(id);
      const net =
        c.key === target && b
          ? netBonus({
              plus: Number(b.plus),
              minus: Number(b.minus),
              autoPlus: Number(b.auto_plus),
              autoMinus: Number(b.auto_minus),
              converted: Number(b.converted),
            })
          : 0;
      const v = subValue(subs.get(id)?.get(c.key) ?? [], c.subs!.mode, net);
      const k = `${id}|${c.key}`;
      if ((have.get(k) ?? null) === v && have.has(k) === (v !== null)) continue;
      if (v === null) {
        await db
          .from("gb_scores")
          .delete()
          .eq("book_id", book.id)
          .eq("student_id", id)
          .eq("column_key", c.key);
      } else {
        const { error } = await db.from("gb_scores").upsert(
          {
            book_id: book.id,
            student_id: id,
            column_key: c.key,
            num: v,
            txt: null,
            updated_at: now,
          },
          { onConflict: "book_id,student_id,column_key" },
        );
        if (error) throw new Error("Không lưu được điểm");
      }
    }
}

/** Put a mark in one sub-score slot (a green 10 there moves on); null removes the slot's mark. */
export async function setSub(
  book: BookRef,
  studentId: string,
  key: string,
  slot: number,
  num: number | null,
): Promise<void> {
  const col = book.columns.find((c) => c.key === key);
  if (!col?.subs) throw new Error("Cột này chưa có điểm phụ");
  const before = (await loadSubs(book.id, [studentId])).get(studentId)?.get(key) ?? [];
  const after = num === null ? before.filter((c) => c.slot !== slot) : placeSub(before, slot, num);
  const top = after.length ? after[after.length - 1]!.slot + 1 : 0;
  const grown = grownColumns(book.columns, new Map([[key, top]]));
  if (grown) {
    const { error } = await examDb().from("gb_books").update({ columns: grown }).eq("id", book.id);
    if (error) throw new Error("Không thêm được cột điểm phụ");
    book.columns = grown;
  }
  await writeSubs(book.id, studentId, key, before, after);
}

/** Term dates: the homeroom settings of the class when it has them, else the usual dates. */
export async function termRange(classId: string, schoolYear: string, semester: 1 | 2) {
  const start = Number(schoolYear.slice(0, 4)) || Number(vnToday().slice(0, 4));
  const { data } = await examDb()
    .from("hr_class_settings")
    .select("year_start,term2_start,year_end")
    .eq("class_id", classId)
    .maybeSingle();
  const s = (data ?? {}) as { year_start?: string; term2_start?: string; year_end?: string };
  const terms = {
    yearStart: s.year_start ?? null,
    term2Start: s.term2_start ?? null,
    yearEnd: s.year_end ?? null,
  };
  return periodRange(
    semester === 1 ? "term1" : "term2",
    semester === 1 ? `${start}-10-01` : `${start + 1}-03-01`,
    terms,
  );
}

/** Work out one book again by id (used by the online exam's "Lấy điểm"). */
export async function refreshBookById(bookId: string, studentIds?: string[]): Promise<void> {
  const { data } = await examDb().from("gb_books").select("*").eq("id", bookId).maybeSingle();
  if (!data) return;
  const b = data as BookRef & { school_year: string; semester: 1 | 2 };
  await refreshBook(b, await termRange(b.class_id, b.school_year, b.semester), studentIds);
}

/**
 * Remove one sub-score column of a TX column for the whole class: its marks go, the columns after
 * it move one place left (marks and names), and online exams writing into that column are
 * unlinked (into the removed slot) or moved along (slots after it).
 */
export async function removeSubColumn(
  book: BookRef,
  ownerId: string,
  key: string,
  slot: number,
): Promise<number> {
  const db = examDb();
  const col = book.columns.find((c) => c.key === key);
  if (!col?.subs) throw new Error("Cột này chưa có điểm phụ");
  if (slot >= col.subs.labels.length) throw new Error("Không có cột điểm phụ này");
  if (col.subs.labels.length <= 1)
    throw new Error("Cột phải còn ít nhất một cột điểm phụ (muốn bỏ hẳn thì tắt ở Cài đặt sổ)");
  const all = await loadSubs(book.id);
  let removed = 0;
  for (const [studentId, byCol] of all) {
    const before = byCol.get(key) ?? [];
    if (!before.some((c) => c.slot >= slot)) continue;
    removed += before.filter((c) => c.slot === slot).length;
    const after = before
      .filter((c) => c.slot !== slot)
      .map((c) => (c.slot > slot ? { ...c, slot: c.slot - 1 } : c));
    await writeSubs(book.id, studentId, key, before, after);
  }
  const columns = book.columns.map((c) =>
    c.key === key && c.subs
      ? { ...c, subs: { ...c.subs, labels: c.subs.labels.filter((_, i) => i !== slot) } }
      : c,
  );
  const { error } = await db
    .from("gb_books")
    .update({ columns, updated_at: new Date().toISOString() })
    .eq("id", book.id);
  if (error) throw new Error("Không xóa được cột điểm phụ");
  book.columns = columns;

  // online exams taking their marks into this column
  const { data: links } = await db
    .from("exam_assignments")
    .select("id,settings")
    .eq("owner_id", ownerId);
  for (const a of (links ?? []) as { id: string; settings: Record<string, unknown> | null }[]) {
    const g = a.settings?.["gradebook"] as
      { bookId?: string; column?: string; slot?: number | null } | null | undefined;
    if (!g || g.bookId !== book.id || g.column !== key || g.slot === null || g.slot === undefined)
      continue;
    if (g.slot < slot) continue;
    const gradebook = g.slot === slot ? null : { ...g, slot: g.slot - 1 };
    await db
      .from("exam_assignments")
      .update({ settings: { ...a.settings, gradebook } })
      .eq("id", a.id);
  }
  return removed;
}
