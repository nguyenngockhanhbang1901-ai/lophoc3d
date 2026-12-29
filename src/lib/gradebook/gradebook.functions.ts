// Teacher-side server functions for the personal gradebook (sổ điểm cá nhân) and the in-class
// learning-process records. One book = one class + subject + term; students are the class's
// exam_students rows. Every call checks ownership before touching gb_* / hr_behavior_events
// with the service role. Tables: docs/quan-ly-hoc-sinh/02-dot-2a-so-diem.sql.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { everyRow } from "@/lib/exam/rows";
import {
  kindSchema,
  shareItems,
  isNumeric,
  bonusRuleSchema,
  shownBonus,
  columnsSchema,
  type BehaviorKind,
  type BonusRule,
  type BookColumn,
  type Counts,
} from "./scores";
import type { BonusDetails } from "./bonus-details";
import type { StudentStatus } from "@/lib/homeroom/profiles";

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const NOT_READY =
  "Chưa có bảng dữ liệu sổ điểm. Hãy nhờ Lovable áp dụng docs/quan-ly-hoc-sinh/02-dot-2a-so-diem.sql.";

export interface BookSummary {
  id: string;
  classId: string;
  className: string;
  subject: string;
  semester: 1 | 2;
  schoolYear: string;
  studentCount: number;
  hasSmas: boolean;
  updatedAt: string;
}

export interface SmasMap {
  sheetPath: string;
  /** column key → sheet column letter */
  columns: Record<string, string>;
  /** sheet row → student id (null = row whose student is not in the class) */
  rows: { row: number; studentId: string | null; fullName: string }[];
}

export interface BookData {
  book: BookSummary & {
    columns: BookColumn[];
    bonusTarget: string | null;
    bonusRule: BonusRule | null;
    termFrom: string;
    termTo: string;
  };
  students: { id: string; fullName: string; studentCode: string | null; status: StudentStatus }[];
  scores: { studentId: string; key: string; num: number | null; txt: string | null }[];
  /** manual plus/minus, the automatic part from records, and what became green 10s */
  bonus: {
    studentId: string;
    plus: number;
    minus: number;
    autoPlus: number;
    autoMinus: number;
    converted: number;
    note: string;
  }[];
  /** sub-scores of the columns that have them */
  subs: { studentId: string; key: string; slot: number; num: number; green: boolean }[];
  /** learning-process records of this subject in the term, per student */
  counts: Record<string, Counts>;
}

interface BookRow {
  id: string;
  owner_id: string;
  class_id: string;
  subject: string;
  semester: 1 | 2;
  school_year: string;
  columns: BookColumn[];
  bonus_target: string | null;
  bonus_rule: BonusRule | null;
  smas_template: string | null;
  smas_map: SmasMap | null;
  updated_at: string;
}

async function db() {
  const { examDb } = await import("@/lib/exam/db.server");
  return examDb();
}

async function owned(userId: string, classId: string) {
  const { ownedClass } = await import("@/lib/exam/db.server");
  return ownedClass(userId, classId);
}

async function ownedBook(userId: string, bookId: string): Promise<BookRow> {
  const { data, error } = await (
    await db()
  )
    .from("gb_books")
    .select("*")
    .eq("id", bookId)
    .eq("owner_id", userId)
    .maybeSingle();
  if (error) throw new Error(NOT_READY);
  if (!data) throw new Error("Không tìm thấy sổ điểm");
  return data as BookRow;
}

/** Work a book out again (automatic bonus, green 10s, columns with sub-scores). */
async function settle(book: BookRow, studentIds?: string[]) {
  const { refreshBook } = await import("./subscores.server");
  await refreshBook(
    book,
    await termRange(book.class_id, book.school_year, book.semester),
    studentIds,
  );
}

/** Every book of a class and subject (a record counts in the books of its term). */
async function settleSubject(userId: string, classId: string, subject: string, studentId: string) {
  const { data } = await (
    await db()
  )
    .from("gb_books")
    .select("*")
    .eq("owner_id", userId)
    .eq("class_id", classId)
    .eq("subject", subject);
  for (const b of (data ?? []) as BookRow[]) await settle(b, [studentId]);
}

async function termRange(classId: string, schoolYear: string, semester: 1 | 2) {
  const { termRange: range } = await import("./subscores.server");
  return range(classId, schoolYear, semester);
}

export const listBooks = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }): Promise<BookSummary[]> => {
    const d = await db();
    const { data, error } = await d
      .from("gb_books")
      .select("id,class_id,subject,semester,school_year,updated_at,smas_map")
      .eq("owner_id", context.userId)
      .order("updated_at", { ascending: false });
    if (error) throw new Error(NOT_READY);
    const rows = (data ?? []) as (Omit<BookRow, "columns" | "smas_template"> & {
      smas_map: unknown;
    })[];
    const { data: classes } = await d
      .from("exam_classes")
      .select("id,name")
      .eq("owner_id", context.userId);
    const names = new Map(
      ((classes ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]),
    );
    const { data: students } = await d
      .from("exam_students")
      .select("class_id")
      .eq("owner_id", context.userId);
    const counts = new Map<string, number>();
    for (const s of (students ?? []) as { class_id: string }[])
      counts.set(s.class_id, (counts.get(s.class_id) ?? 0) + 1);
    // by class name in alphabetical order (11A1, 11A2, 11A3, 11C1), then subject, newest term first
    const abc = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true });
    rows.sort(
      (a, b) =>
        abc(names.get(a.class_id) ?? "", names.get(b.class_id) ?? "") ||
        abc(a.subject, b.subject) ||
        b.school_year.localeCompare(a.school_year) ||
        b.semester - a.semester,
    );
    return rows.map((r) => ({
      id: r.id,
      classId: r.class_id,
      className: names.get(r.class_id) ?? "",
      subject: r.subject,
      semester: r.semester,
      schoolYear: r.school_year,
      studentCount: counts.get(r.class_id) ?? 0,
      hasSmas: !!r.smas_map,
      updatedAt: r.updated_at,
    }));
  });

export const createBook = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      subject: z.string().trim().min(1).max(60),
      semester: z.union([z.literal(1), z.literal(2)]),
      schoolYear: z.string().trim().max(20),
      columns: columnsSchema,
    }),
  )
  .handler(async ({ data, context }) => {
    await owned(context.userId, data.classId);
    const { data: row, error } = await (
      await db()
    )
      .from("gb_books")
      .insert({
        owner_id: context.userId,
        class_id: data.classId,
        subject: data.subject,
        semester: data.semester,
        school_year: data.schoolYear,
        columns: data.columns,
        ...(await usualRule(context.userId)),
      })
      .select("id")
      .single();
    if (error?.code === "23505") throw new Error("Lớp này đã có sổ điểm môn đó trong học kỳ này");
    if (error || !row) throw new Error(NOT_READY);
    return { id: (row as { id: string }).id };
  });

/** A new book records the same things as the teacher's latest one with a list of its own. */
async function usualRule(ownerId: string): Promise<{ bonus_rule?: BonusRule }> {
  const { data } = await (
    await db()
  )
    .from("gb_books")
    .select("bonus_rule")
    .eq("owner_id", ownerId)
    .order("updated_at", { ascending: false })
    .limit(20);
  const rule = ((data ?? []) as { bonus_rule: BonusRule | null }[]).find(
    (b) => b.bonus_rule?.items,
  )?.bonus_rule;
  return rule ? { bonus_rule: { ...rule, items: rule.items!.filter((i) => !i.off) } } : {};
}

export const updateBook = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      bookId: uuid,
      columns: columnsSchema.optional(),
      bonusTarget: z.string().max(20).nullable().optional(),
      bonusRule: bonusRuleSchema.nullable().optional(),
      /** the same list of things to record in every other book of the teacher */
      everywhere: z.boolean().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const columns = data.columns ?? book.columns;
    if (data.columns && book.smas_map) {
      const kept = new Set(Object.keys(book.smas_map.columns));
      if ([...kept].some((k) => !columns.some((c) => c.key === k)))
        throw new Error("Không xóa được cột lấy từ file SMAS (cần để xuất lại đúng mẫu)");
    }
    const target = data.bonusTarget === undefined ? book.bonus_target : data.bonusTarget;
    if (target && !columns.some((c) => c.key === target && c.kind === "tx"))
      throw new Error("Điểm cộng/trừ chỉ áp vào một cột ĐĐG thường xuyên");
    if (columns.some((c) => c.subs && c.kind !== "tx"))
      throw new Error("Chỉ cột ĐĐG thường xuyên có điểm phụ");
    // sub-scores turned on: the mark already there becomes the first one; turned off: the
    // sub-scores go and the column keeps the value it showed
    const { enableSubs, splitColumn, mergeColumn } = await import("./subscores.server");
    // two tables on/off: the columns are saved as they are now, then changed over (marks moved)
    const turn: { key: string; split: boolean }[] = [];
    for (const [i, c] of columns.entries()) {
      if (!c.subs) continue;
      const prev = book.columns.find((o) => o.key === c.key)?.subs;
      const now = prev ? (prev.split ?? false) : false;
      const want = c.subs.split ?? now;
      if (want !== now) turn.push({ key: c.key, split: want });
      columns[i] = {
        ...c,
        subs: {
          ...c.subs,
          // switching over rebuilds the names; otherwise keep what the teacher sent
          labels: want !== now && prev ? prev.labels : c.subs.labels,
          split: now,
        },
      };
      if (!now && !columns[i]!.subs!.labels.length)
        throw new Error("Cột có điểm phụ một bảng phải có ít nhất một cột");
    }
    for (const c of columns)
      if (c.subs && !book.columns.find((o) => o.key === c.key)?.subs) {
        const at = columns.indexOf(c);
        await enableSubs(book, c.key);
        columns[at] = { ...c, subs: { ...c.subs, labels: c.subs.labels, split: false } };
      }
    for (const o of book.columns)
      if (o.subs && !columns.find((c) => c.key === o.key)?.subs)
        await (
          await db()
        )
          .from("gb_subscores")
          .delete()
          .eq("book_id", book.id)
          .eq("column_key", o.key);
    const { error } = await (
      await db()
    )
      .from("gb_books")
      .update({
        columns,
        bonus_target: target,
        ...(data.bonusRule === undefined ? {} : { bonus_rule: data.bonusRule }),
        updated_at: new Date().toISOString(),
      })
      .eq("id", book.id);
    if (error) throw new Error("Không lưu được sổ điểm");
    const next = {
      ...book,
      columns,
      bonus_target: target,
      bonus_rule: data.bonusRule === undefined ? book.bonus_rule : data.bonusRule,
    };
    for (const t of turn) await (t.split ? splitColumn : mergeColumn)(next, context.userId, t.key);
    await settle(next);
    const items = data.bonusRule?.items;
    if (data.everywhere && items) {
      const { data: others } = await (
        await db()
      )
        .from("gb_books")
        .select("*")
        .eq("owner_id", context.userId)
        .neq("id", book.id);
      const active = items.filter((i) => !i.off);
      for (const o of (others ?? []) as (typeof book)[]) {
        const rule = shareItems(o.bonus_rule, active);
        const { error: e } = await (
          await db()
        )
          .from("gb_books")
          .update({ bonus_rule: rule })
          .eq("id", o.id);
        if (e) throw new Error("Đã lưu sổ này nhưng chưa chép được sang các sổ khác, hãy lưu lại");
        await settle({ ...o, bonus_rule: rule });
      }
    }
    return { ok: true };
  });

export const deleteBook = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bookId: uuid }))
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const { error } = await (await db()).from("gb_books").delete().eq("id", book.id);
    if (error) throw new Error("Không xóa được sổ điểm");
    return { ok: true };
  });

export const bookData = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bookId: uuid }))
  .handler(async ({ data, context }): Promise<BookData> => {
    const book = await ownedBook(context.userId, data.bookId);
    const d = await db();
    const [cls, range] = await Promise.all([
      owned(context.userId, book.class_id),
      termRange(book.class_id, book.school_year, book.semester),
    ]);
    // records made elsewhere (class officers, other screens) count at once: settle first
    const { refreshBook, loadSubs, bonusColumn, splitOldColumns } =
      await import("./subscores.server");
    // columns saved before the two tables existed become two tables once
    await splitOldColumns(book, context.userId);
    await refreshBook(book, range);
    // everything the page shows, in one round trip (status comes with the students when the
    // database lets the profile be read along, else in a second query)
    const read = () =>
      Promise.all([
        loadSubs(book.id),
        d
          .from("exam_students")
          .select("id,full_name,student_code,hr_student_profiles(status)")
          .eq("class_id", book.class_id),
        d.from("gb_scores").select("student_id,column_key,num,txt").eq("book_id", book.id),
        d
          .from("gb_bonus")
          .select("student_id,plus,minus,auto_plus,auto_minus,converted,note")
          .eq("book_id", book.id),
        d
          .from("hr_behavior_events")
          .select("student_id,kind")
          .eq("class_id", book.class_id)
          .eq("subject", book.subject)
          .gte("day", range.from)
          .lte("day", range.to),
      ]);
    let [subMap, students, scores, bonus, events] = await read();
    // a manual bonus typed before the boxes were tied to the records becomes records once
    const manual = ((bonus.data ?? []) as Record<string, number | string>[])
      .filter((r) => Number(r["plus"]) > 0 || Number(r["minus"]) > 0)
      .map((r) => ({
        student_id: String(r["student_id"]),
        plus: Number(r["plus"]),
        minus: Number(r["minus"]),
        auto_plus: Number(r["auto_plus"]),
        auto_minus: Number(r["auto_minus"]),
        converted: Number(r["converted"]),
      }));
    if (manual.length) {
      const { recordsFromManual } = await import("./bonus-sync.server");
      const changed = await recordsFromManual(book, context.userId, range, manual);
      if (changed.length) {
        await refreshBook(book, range, changed);
        [subMap, students, scores, bonus, events] = await read();
      }
    }
    if (students.error) {
      // no profile relation to read along: students alone
      const plain = await d
        .from("exam_students")
        .select("id,full_name,student_code")
        .eq("class_id", book.class_id);
      students = plain as typeof students;
    }
    if (students.error || scores.error || bonus.error || events.error) throw new Error(NOT_READY);
    type StudentRow = {
      id: string;
      hr_student_profiles?: { status: StudentStatus } | { status: StudentStatus }[] | null;
    };
    const rows = (students.data ?? []) as unknown as StudentRow[];
    const ids = rows.map((s) => s.id);
    const status = new Map<string, StudentStatus>();
    const embedded = rows.some((r) => "hr_student_profiles" in r);
    for (const r of rows) {
      const p = Array.isArray(r.hr_student_profiles)
        ? r.hr_student_profiles[0]
        : r.hr_student_profiles;
      if (p?.status) status.set(r.id, p.status);
    }
    if (!embedded && ids.length) {
      const { data: prof } = await d
        .from("hr_student_profiles")
        .select("student_id,status")
        .in("student_id", ids);
      for (const p of (prof ?? []) as { student_id: string; status: StudentStatus }[])
        status.set(p.student_id, p.status);
    }
    const counts: Record<string, Counts> = {};
    for (const e of (events.data ?? []) as { student_id: string; kind: BehaviorKind }[]) {
      const c = (counts[e.student_id] ??= {});
      c[e.kind] = (c[e.kind] ?? 0) + 1;
    }
    const total = ids.length;
    return {
      book: {
        id: book.id,
        classId: book.class_id,
        className: cls.name,
        subject: book.subject,
        semester: book.semester,
        schoolYear: book.school_year,
        studentCount: total,
        hasSmas: !!book.smas_map,
        updatedAt: book.updated_at,
        columns: book.columns,
        // the bonus goes to the chosen TX column, else the first one
        bonusTarget: bonusColumn(book),
        bonusRule: book.bonus_rule,
        termFrom: range.from,
        termTo: range.to,
      },
      students: (
        (students.data ?? []) as { id: string; full_name: string; student_code: string | null }[]
      ).map((s) => ({
        id: s.id,
        fullName: s.full_name,
        studentCode: s.student_code,
        status: status.get(s.id) ?? "dang_hoc",
      })),
      scores: (
        (scores.data ?? []) as {
          student_id: string;
          column_key: string;
          num: number | string | null;
          txt: string | null;
        }[]
      ).map((r) => ({
        studentId: r.student_id,
        key: r.column_key,
        num: r.num === null ? null : Number(r.num),
        txt: r.txt,
      })),
      bonus: (
        (bonus.data ?? []) as {
          student_id: string;
          plus: number | string;
          minus: number | string;
          auto_plus: number | string;
          auto_minus: number | string;
          converted: number | string;
          note: string;
        }[]
      ).map((b) => ({
        studentId: b.student_id,
        plus: Number(b.plus),
        minus: Number(b.minus),
        autoPlus: Number(b.auto_plus),
        autoMinus: Number(b.auto_minus),
        converted: Number(b.converted),
        note: b.note,
      })),
      subs: [...subMap].flatMap(([studentId, byCol]) =>
        [...byCol].flatMap(([key, cells]) => cells.map((c) => ({ studentId, key, ...c }))),
      ),
      counts,
    };
  });

const cellSchema = z.object({
  studentId: uuid,
  key: z.string().regex(/^[a-z0-9_]{1,20}$/),
  num: z.number().min(0).max(10).nullable(),
  txt: z.string().trim().max(255).nullable(),
});

async function writeCells(
  bookId: string,
  classId: string,
  cells: z.infer<typeof cellSchema>[],
  onlyEmpty = false,
) {
  if (!cells.length) return 0;
  const { studentsInClass } = await import("@/lib/exam/db.server");
  const valid = new Set(
    await studentsInClass(classId, [...new Set(cells.map((c) => c.studentId))]),
  );
  let list = cells.filter((c) => valid.has(c.studentId));
  const d = await db();
  if (onlyEmpty) {
    const { data } = await d
      .from("gb_scores")
      .select("student_id,column_key")
      .eq("book_id", bookId);
    const taken = new Set(
      ((data ?? []) as { student_id: string; column_key: string }[]).map(
        (r) => `${r.student_id}|${r.column_key}`,
      ),
    );
    list = list.filter((c) => !taken.has(`${c.studentId}|${c.key}`));
  }
  const blank = list.filter((c) => c.num === null && !c.txt);
  const filled = list.filter((c) => c.num !== null || !!c.txt);
  for (const c of blank) {
    const { error } = await d
      .from("gb_scores")
      .delete()
      .eq("book_id", bookId)
      .eq("student_id", c.studentId)
      .eq("column_key", c.key);
    if (error) throw new Error("Không lưu được điểm");
  }
  if (filled.length) {
    const now = new Date().toISOString();
    const { error } = await d.from("gb_scores").upsert(
      filled.map((c) => ({
        book_id: bookId,
        student_id: c.studentId,
        column_key: c.key,
        num: c.num,
        txt: c.txt || null,
        updated_at: now,
      })),
    );
    if (error) throw new Error("Không lưu được điểm");
  }
  await d.from("gb_books").update({ updated_at: new Date().toISOString() }).eq("id", bookId);
  return list.length;
}

export const saveScores = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bookId: uuid, cells: z.array(cellSchema).max(1000) }))
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const keys = new Set(book.columns.map((c) => c.key));
    if (data.cells.some((c) => !keys.has(c.key))) throw new Error("Cột điểm không có trong sổ");
    return { saved: await writeCells(book.id, book.class_id, data.cells) };
  });

export const saveBonus = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      bookId: uuid,
      studentId: uuid,
      plus: z.number().min(0).max(99),
      minus: z.number().min(0).max(99),
      note: z.string().trim().max(300).default(""),
      /** the day the added points were earned (new records get it); today when not given */
      day: day.optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const { studentsInClass } = await import("@/lib/exam/db.server");
    if (!(await studentsInClass(book.class_id, [data.studentId])).length)
      throw new Error("Học sinh không thuộc lớp này");
    // plus/minus are the numbers shown in the boxes (shownBonus): the records follow them
    const d = await db();
    const { data: old } = await d
      .from("gb_bonus")
      .select("plus,minus,auto_plus,auto_minus,converted,note")
      .eq("book_id", book.id)
      .eq("student_id", data.studentId)
      .maybeSingle();
    const o = (old ?? {}) as Record<string, number | string | undefined>;
    const prev = shownBonus({
      plus: Number(o["plus"] ?? 0),
      minus: Number(o["minus"] ?? 0),
      autoPlus: Number(o["auto_plus"] ?? 0),
      autoMinus: Number(o["auto_minus"] ?? 0),
      converted: Number(o["converted"] ?? 0),
    });
    const round = (n: number) => Math.round(n * 100) / 100;
    const plus = round(data.plus);
    const minus = round(data.minus);
    if (prev.plus !== plus || prev.minus !== minus) {
      const { syncBonus } = await import("./bonus-sync.server");
      const range = await termRange(book.class_id, book.school_year, book.semester);
      await syncBonus(
        book,
        context.userId,
        data.studentId,
        range,
        plus,
        minus,
        data.note,
        data.day,
      );
    }
    if (data.note !== String(o["note"] ?? ""))
      await d
        .from("gb_bonus")
        .update({ note: data.note })
        .eq("book_id", book.id)
        .eq("student_id", data.studentId);
    await settle(book, [data.studentId]);
    if (prev.plus !== plus || prev.minus !== minus)
      await d.from("gb_bonus_log").insert({
        book_id: book.id,
        student_id: data.studentId,
        owner_id: context.userId,
        plus_old: prev.plus,
        plus_new: plus,
        minus_old: prev.minus,
        minus_new: minus,
        note: data.note,
      });
    return { ok: true };
  });

/** What one student's bonus and penalty are made of. */
export const studentBonus = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bookId: uuid, studentId: uuid }))
  .handler(async ({ data, context }): Promise<BonusDetails> => {
    const book = await ownedBook(context.userId, data.bookId);
    const { bonusDetails } = await import("./bonus-details.server");
    return bonusDetails(book, data.studentId);
  });

export const bonusHistory = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bookId: uuid, studentId: uuid }))
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const { data: rows, error } = await (
      await db()
    )
      .from("gb_bonus_log")
      .select("plus_old,plus_new,minus_old,minus_new,note,at")
      .eq("book_id", book.id)
      .eq("student_id", data.studentId)
      .order("at", { ascending: false })
      .limit(50);
    if (error) throw new Error(NOT_READY);
    return (
      (rows ?? []) as {
        plus_old: number;
        plus_new: number;
        minus_old: number;
        minus_new: number;
        note: string;
        at: string;
      }[]
    ).map((r) => ({
      plusOld: Number(r.plus_old),
      plusNew: Number(r.plus_new),
      minusOld: Number(r.minus_old),
      minusNew: Number(r.minus_new),
      note: r.note,
      at: r.at,
    }));
  });

/**
 * Import a SMAS sheet into a book (created when missing). Scores fill empty cells unless
 * overwrite is set; students matched by name get their SMAS code when they had none.
 */
export const importSmas = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      subject: z.string().trim().min(1).max(60),
      semester: z.union([z.literal(1), z.literal(2)]),
      schoolYear: z.string().trim().max(20),
      columns: columnsSchema,
      template: z.string().max(3_000_000),
      map: z.object({
        sheetPath: z.string().max(100),
        columns: z.record(z.string(), z.string().regex(/^[A-Z]{1,3}$/)),
        rows: z
          .array(
            z.object({
              row: z.number().int().min(1),
              studentId: uuid.nullable(),
              fullName: z.string().max(100),
            }),
          )
          .max(200),
      }),
      cells: z.array(cellSchema).max(3000),
      overwrite: z.boolean(),
      /** columns whose marks in the file replace the book's (the others only fill empty cells) */
      overwriteKeys: z
        .array(z.string().regex(/^[a-z0-9_]{1,20}$/))
        .max(60)
        .default([]),
      setCodes: z
        .array(z.object({ studentId: uuid, code: z.string().trim().min(1).max(30) }))
        .max(200),
    }),
  )
  .handler(async ({ data, context }) => {
    await owned(context.userId, data.classId);
    const d = await db();
    const { data: existing, error: readErr } = await d
      .from("gb_books")
      .select("id,columns")
      .eq("class_id", data.classId)
      .eq("subject", data.subject)
      .eq("semester", data.semester)
      .maybeSingle();
    if (readErr) throw new Error(NOT_READY);
    let bookId = (existing as { id: string } | null)?.id;
    const values = {
      school_year: data.schoolYear,
      smas_template: data.template,
      smas_map: data.map,
      updated_at: new Date().toISOString(),
    };
    if (bookId) {
      // keep the teacher's own extra columns, take SMAS's columns as they are now, but a column
      // the web already has keeps its sub-scores (one or two tables) and their marks
      const { mergeImportedColumns } = await import("./smas-plan");
      const columns = mergeImportedColumns(
        (existing as { columns: BookColumn[] }).columns ?? [],
        data.columns,
      );
      const { error } = await d
        .from("gb_books")
        .update({ ...values, columns })
        .eq("id", bookId);
      if (error) throw new Error("Không cập nhật được sổ điểm");
    } else {
      const { data: row, error } = await d
        .from("gb_books")
        .insert({
          ...values,
          owner_id: context.userId,
          class_id: data.classId,
          subject: data.subject,
          semester: data.semester,
          columns: data.columns,
          ...(await usualRule(context.userId)),
        })
        .select("id")
        .single();
      if (error || !row) throw new Error(NOT_READY);
      bookId = (row as { id: string }).id;
    }
    const { studentsInClass } = await import("@/lib/exam/db.server");
    const valid = new Set(
      await studentsInClass(
        data.classId,
        data.setCodes.map((c) => c.studentId),
      ),
    );
    for (const c of data.setCodes.filter((x) => valid.has(x.studentId)))
      await d
        .from("exam_students")
        .update({ student_code: c.code })
        .eq("id", c.studentId)
        .is("student_code", null);
    // a column with sub-scores keeps the mark the web works out from them (SMAS's value is not
    // written there)
    const { data: cols } = await d.from("gb_books").select("*").eq("id", bookId).maybeSingle();
    const book = cols as BookRow | null;
    const subKeys = new Set((book?.columns ?? []).filter((c) => c.subs).map((c) => c.key));
    const cells = data.cells.filter((c) => !subKeys.has(c.key));
    const over = new Set(data.overwriteKeys);
    const replace = cells.filter((c) => data.overwrite || over.has(c.key));
    const fillOnly = cells.filter((c) => !(data.overwrite || over.has(c.key)));
    const saved =
      (await writeCells(bookId, data.classId, replace, false)) +
      (await writeCells(bookId, data.classId, fillOnly, true));
    if (book && subKeys.size) await settle(book);
    return { bookId, saved, skipped: data.cells.length - cells.length };
  });

/** Before importing a SMAS tab: the book it will go into (same class, subject and term), its
 * columns and how many marks each already has, so the dialog can say where every column goes. */
export const smasImportTarget = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      subject: z.string().trim().min(1).max(60),
      semester: z.union([z.literal(1), z.literal(2)]),
    }),
  )
  .handler(async ({ data, context }) => {
    await owned(context.userId, data.classId);
    const d = await db();
    const { data: row } = await d
      .from("gb_books")
      .select("id,columns")
      .eq("class_id", data.classId)
      .eq("subject", data.subject)
      .eq("semester", data.semester)
      .maybeSingle();
    const book = row as { id: string; columns: BookColumn[] | null } | null;
    if (!book) return null;
    const [{ data: cells }, subs] = await Promise.all([
      d.from("gb_scores").select("column_key,student_id,num,txt").eq("book_id", book.id),
      everyRow<{ column_key: string; student_id: string }>(
        () => d.from("gb_subscores").select("column_key,student_id").eq("book_id", book.id),
        "student_id",
        "column_key",
        "slot",
      ),
    ]);
    const filled: Record<string, number> = {};
    const marks: Record<string, Record<string, number | string>> = {};
    for (const c of (cells ?? []) as {
      column_key: string;
      student_id: string;
      num: number | string | null;
      txt: string | null;
    }[]) {
      if (c.num === null && !c.txt) continue;
      filled[c.column_key] = (filled[c.column_key] ?? 0) + 1;
      (marks[c.column_key] ??= {})[c.student_id] = c.num !== null ? Number(c.num) : c.txt!;
    }
    const withSubs: Record<string, number> = {};
    const seen = new Set<string>();
    for (const c of (subs ?? []) as { column_key: string; student_id: string }[]) {
      const k = `${c.column_key}|${c.student_id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      withSubs[c.column_key] = (withSubs[c.column_key] ?? 0) + 1;
    }
    return { bookId: book.id, columns: book.columns ?? [], filled, withSubs, marks };
  });

/** The stored SMAS file and where each student's row is, for exporting back into SMAS. */
export const smasTemplate = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bookId: uuid }))
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    if (!book.smas_template || !book.smas_map) throw new Error("Sổ này không tạo từ file SMAS");
    return { template: book.smas_template, map: book.smas_map };
  });

// ---------- in-class records ----------

export interface BehaviorEvent {
  id: string;
  studentId: string;
  kind: BehaviorKind;
  createdAt: string;
}

export const recordBehavior = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      studentId: uuid,
      kind: kindSchema,
      subject: z.string().trim().max(60),
      day,
      note: z.string().trim().max(200).default(""),
      /** given by the browser: the same mark sent twice is one mark */
      id: uuid.optional(),
    }),
  )
  .handler(async ({ data, context }): Promise<BehaviorEvent> => {
    await owned(context.userId, data.classId);
    const { studentsInClass } = await import("@/lib/exam/db.server");
    if (!(await studentsInClass(data.classId, [data.studentId])).length)
      throw new Error("Học sinh không thuộc lớp này");
    const d = await db();
    const made = await d
      .from("hr_behavior_events")
      .insert({
        ...(data.id ? { id: data.id } : {}),
        class_id: data.classId,
        student_id: data.studentId,
        owner_id: context.userId,
        day: data.day,
        kind: data.kind,
        subject: data.subject,
        note: data.note,
      })
      .select("id,created_at")
      .single();
    // it had arrived, only the answer was lost
    const { data: row, error } =
      data.id && made.error?.code === "23505"
        ? await d
            .from("hr_behavior_events")
            .select("id,created_at")
            .eq("id", data.id)
            .eq("owner_id", context.userId)
            .single()
        : made;
    if (error || !row) throw new Error("Máy chủ chưa nhận được, hãy thử lại");
    const r = row as { id: string; created_at: string };
    await settleSubject(context.userId, data.classId, data.subject, data.studentId);
    return { id: r.id, studentId: data.studentId, kind: data.kind, createdAt: r.created_at };
  });

export const undoBehavior = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }) => {
    const d = await db();
    const { data: ev } = await d
      .from("hr_behavior_events")
      .select("class_id,student_id,subject")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .maybeSingle();
    const { error } = await d
      .from("hr_behavior_events")
      .delete()
      .eq("id", data.id)
      .eq("owner_id", context.userId);
    if (error) throw new Error("Không xóa được ghi nhận");
    const e = ev as { class_id: string; student_id: string; subject: string } | null;
    // the bonus goes down again; green 10s already given stay
    if (e) await settleSubject(context.userId, e.class_id, e.subject, e.student_id);
    return { ok: true };
  });

export const behaviorOfDay = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid, subject: z.string().trim().max(60), day }))
  .handler(async ({ data, context }): Promise<BehaviorEvent[]> => {
    await owned(context.userId, data.classId);
    const { data: rows, error } = await (
      await db()
    )
      .from("hr_behavior_events")
      .select("id,student_id,kind,created_at")
      .eq("class_id", data.classId)
      .eq("subject", data.subject)
      .eq("day", data.day)
      .order("created_at");
    if (error) throw new Error(NOT_READY);
    return (
      (rows ?? []) as { id: string; student_id: string; kind: BehaviorKind; created_at: string }[]
    ).map((r) => ({
      id: r.id,
      studentId: r.student_id,
      kind: r.kind,
      createdAt: r.created_at,
    }));
  });

/** Set how many records of one kind a student has on a day (typed number instead of taps). */
export const setBehaviorCount = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      studentId: uuid,
      kind: kindSchema,
      subject: z.string().trim().max(60),
      day,
      count: z.number().int().min(0).max(50),
    }),
  )
  .handler(async ({ data, context }): Promise<BehaviorEvent[]> => {
    await owned(context.userId, data.classId);
    const { studentsInClass } = await import("@/lib/exam/db.server");
    if (!(await studentsInClass(data.classId, [data.studentId])).length)
      throw new Error("Học sinh không thuộc lớp này");
    const { setBehaviorCount: set } = await import("./behavior.server");
    const rows = await set(context.userId, data);
    await settleSubject(context.userId, data.classId, data.subject, data.studentId);
    return rows.map((r) => ({
      id: r.id,
      studentId: data.studentId,
      kind: data.kind,
      createdAt: r.createdAt,
    }));
  });

/** Put (or remove, num = null) a sub-score; a green 10 in that slot moves on to the next one. */
export const saveSub = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      bookId: uuid,
      studentId: uuid,
      key: z.string().regex(/^[a-z0-9_]{1,20}$/),
      slot: z.number().int().min(0).max(59),
      num: z.number().min(0).max(10).nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const { studentsInClass } = await import("@/lib/exam/db.server");
    if (!(await studentsInClass(book.class_id, [data.studentId])).length)
      throw new Error("Học sinh không thuộc lớp này");
    const { setSub } = await import("./subscores.server");
    await setSub(book, data.studentId, data.key, data.slot, data.num);
    await settle(book, [data.studentId]);
    return { ok: true };
  });

/** One student's "Điểm ở lớp" of a split column, in the order shown (blanks left out). */
export const saveClassSubs = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      bookId: uuid,
      studentId: uuid,
      key: z.string().regex(/^[a-z0-9_]{1,20}$/),
      items: z
        .array(
          z.object({
            num: z.number().min(0).max(10),
            from: z.number().int().min(0).max(29).nullable(),
          }),
        )
        .max(30),
    }),
  )
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const { studentsInClass } = await import("@/lib/exam/db.server");
    if (!(await studentsInClass(book.class_id, [data.studentId])).length)
      throw new Error("Học sinh không thuộc lớp này");
    const { setClassSubs } = await import("./subscores.server");
    await setClassSubs(book, data.studentId, data.key, data.items);
    await settle(book, [data.studentId]);
    return { ok: true };
  });

/** Remove one sub-score column (and its marks) for the whole class. */
export const deleteSubColumn = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      bookId: uuid,
      key: z.string().regex(/^[a-z0-9_]{1,20}$/),
      slot: z.number().int().min(0).max(59),
    }),
  )
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const { removeSubColumn } = await import("./subscores.server");
    const removed = await removeSubColumn(book, context.userId, data.key, data.slot);
    await settle(book);
    return { removed };
  });

/**
 * "Vào điểm hàng loạt": one column typed for the whole class in one go. A column without
 * sub-scores (or the target "column") is replaced outright (a blank clears the student's mark);
 * a named sub-score column likewise; "new" adds the next named sub-score column (turning
 * sub-scores on for a plain TX column, its marks becoming the first one); "class" adds one more
 * "Điểm ở lớp" mark to a split column for the students who have one typed.
 */
export const bulkScores = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      bookId: uuid,
      key: z.string().regex(/^[a-z0-9_]{1,20}$/),
      target: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("column") }),
        z.object({ kind: z.literal("slot"), slot: z.number().int().min(0).max(59) }),
        z.object({ kind: z.literal("new") }),
        z.object({ kind: z.literal("class") }),
      ]),
      cells: z
        .array(
          z.object({
            studentId: uuid,
            num: z.number().min(0).max(10).nullable(),
            txt: z.string().trim().max(255).nullable(),
          }),
        )
        .min(1)
        .max(200),
    }),
  )
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const col = book.columns.find((c) => c.key === data.key);
    if (!col) throw new Error("Cột điểm không có trong sổ");
    const { studentsInClass } = await import("@/lib/exam/db.server");
    const valid = new Set(
      await studentsInClass(book.class_id, [...new Set(data.cells.map((c) => c.studentId))]),
    );
    const cells = data.cells.filter((c) => valid.has(c.studentId));
    if (data.target.kind === "column") {
      if (col.subs) throw new Error("Cột này có điểm phụ: hãy chọn cột phụ để vào điểm");
      const numeric = isNumeric(col);
      const saved = await writeCells(
        book.id,
        book.class_id,
        cells.map((c) => ({
          studentId: c.studentId,
          key: col.key,
          num: numeric ? c.num : null,
          txt: numeric ? null : c.txt || null,
        })),
      );
      await settle(
        book,
        cells.map((c) => c.studentId),
      );
      return { saved, slot: null, label: col.label };
    }
    const { setBulkSubs } = await import("./subscores.server");
    const out = await setBulkSubs(
      book,
      col.key,
      data.target,
      cells.map((c) => ({ studentId: c.studentId, num: c.num })),
    );
    await settle(book);
    return { saved: cells.length, ...out };
  });

/** "Xóa điểm nhiều cột": the chosen columns (or sub-score columns) emptied for the class. */
export const clearScoreColumns = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      bookId: uuid,
      targets: z
        .array(
          z.object({
            key: z.string().regex(/^[a-z0-9_]{1,20}$/),
            slots: z.array(z.number().int().min(0).max(59)).max(60).optional(),
          }),
        )
        .min(1)
        .max(40),
    }),
  )
  .handler(async ({ data, context }) => {
    const book = await ownedBook(context.userId, data.bookId);
    const { clearColumns } = await import("./subscores.server");
    await clearColumns(book, data.targets);
    await settle(book);
    return { cleared: data.targets.length };
  });
