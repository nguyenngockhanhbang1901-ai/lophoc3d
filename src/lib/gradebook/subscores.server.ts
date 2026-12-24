// Server side of "điểm phụ" and the automatic bonus. After anything that can change a student's
// marks (a sub-score typed or deleted, a learning-process record, a manual bonus, the book's
// settings, an online exam's mark), refreshBook works everything out again with the pure rules of
// scores.ts: the automatic bonus from the term's records, the green 10s the bonus becomes, and the
// value each column with sub-scores shows (stored in gb_scores, so the SMAS export, the homeroom
// evaluation and every other reader keep reading one mark per column).
import { examDb } from "@/lib/exam/db.server";
import { everyRow } from "@/lib/exam/rows";
import { bonusTotals, examBonuses } from "@/lib/exam/counted.server";
import { periodRange, vnToday } from "@/lib/homeroom/periods";
import {
  pointsOf,
  MAX_SUBS,
  addGreens,
  autoBonus,
  bulkCells,
  bulkSlot,
  greensDue,
  isOnlineSlot,
  labelIndex,
  labelsNeeded,
  netBonus,
  onlineLabels,
  ONLINE_BASE,
  placeSub,
  subLabels,
  subValue,
  type BehaviorKind,
  type BonusRule,
  type BookColumn,
  type BulkTarget,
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
  const data = await everyRow<{
    student_id: string;
    column_key: string;
    slot: number;
    num: number | string;
    green: boolean;
  }>(
    () => {
      const q = examDb()
        .from("gb_subscores")
        .select("student_id,column_key,slot,num,green")
        .eq("book_id", bookId);
      return studentIds ? q.in("student_id", studentIds) : q;
    },
    "student_id",
    "column_key",
    "slot",
  );
  if (!data) throw new Error("Không tải được điểm phụ");
  const out: SubMap = new Map();
  for (const r of data) {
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

/**
 * Columns grow to the number of named columns their marks need (named 1.4, 1.5… by default, O3,
 * O4… for a split column's online table), at most 30.
 */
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
    const names = c.subs.split ? onlineLabels(n) : subLabels(columns, c.key, n);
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
      ? {
          ...c,
          subs: { labels: subLabels(book.columns, key, 1), mode: "avg" as const, split: false },
        }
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
  // one round trip for everything the work-out reads (the whole class when no students given)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any query builder
  const only = (q: any) => (studentIds ? q.in("student_id", studentIds) : q);
  const subCols0 = book.columns.filter((c) => c.subs).map((c) => c.key);
  const [list, events, bonusRows, subs0, stored0, exams] = (await Promise.all([
    studentIds
      ? Promise.resolve(studentIds)
      : db
          .from("exam_students")
          .select("id")
          .eq("class_id", book.class_id)
          .then(({ data }) => ((data ?? []) as { id: string }[]).map((s) => s.id)),
    only(
      db
        .from("hr_behavior_events")
        .select("student_id,kind")
        .eq("class_id", book.class_id)
        .eq("subject", book.subject)
        .gte("day", term.from)
        .lte("day", term.to),
    ),
    only(
      db
        .from("gb_bonus")
        .select("student_id,plus,minus,auto_plus,auto_minus,converted")
        .eq("book_id", book.id),
    ),
    loadSubs(book.id, studentIds),
    subCols0.length
      ? only(
          db
            .from("gb_scores")
            .select("student_id,column_key,num")
            .eq("book_id", book.id)
            .in("column_key", subCols0),
        )
      : Promise.resolve({ data: [] as unknown[] }),
    examBonuses(book, studentIds),
  ])) as [
    string[],
    { data: unknown[] | null },
    { data: unknown[] | null },
    SubMap,
    { data: unknown[] | null },
    Awaited<ReturnType<typeof examBonuses>>,
  ];
  const fromExams = bonusTotals(exams);
  const students = list;
  if (!students.length) return;
  const counts = new Map<string, Counts>();
  for (const e of (events.data ?? []) as { student_id: string; kind: BehaviorKind }[]) {
    const c = counts.get(e.student_id) ?? {};
    c[e.kind] = (c[e.kind] ?? 0) + 1;
    counts.set(e.student_id, c);
  }
  const bonus = new Map(((bonusRows.data ?? []) as BonusRow[]).map((b) => [b.student_id, b]));
  const points = pointsOf(book.bonus_rule);
  const target = bonusColumn(book);

  // 1) automatic bonus and the green 10s it becomes
  const now = new Date().toISOString();
  let subs = subs0;
  const need = new Map<string, number>();
  for (const id of students) {
    const records = autoBonus(counts.get(id) ?? {}, points);
    const exam = fromExams.get(id) ?? { plus: 0, minus: 0 };
    const auto = {
      plus: Math.round((records.plus + exam.plus) * 100) / 100,
      minus: Math.round((records.minus + exam.minus) * 100) / 100,
    };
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
      const tcol = book.columns.find((c) => c.key === target)!;
      need.set(target, Math.max(need.get(target) ?? 0, labelsNeeded(tcol, after)));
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
  // the columns read at the start are the usual case; a column given sub-scores just now is read again
  const stored = subCols.every((c) => subCols0.includes(c.key))
    ? stored0.data
    : (
        await db
          .from("gb_scores")
          .select("student_id,column_key,num")
          .eq("book_id", book.id)
          .in("student_id", students)
          .in(
            "column_key",
            subCols.map((c) => c.key),
          )
      ).data;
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
  if (!col.subs.split && isOnlineSlot(slot)) throw new Error("Không có ô điểm phụ này");
  const before = (await loadSubs(book.id, [studentId])).get(studentId)?.get(key) ?? [];
  const after = num === null ? before.filter((c) => c.slot !== slot) : placeSub(before, slot, num);
  // a green 10 pushed on must stay in its own table (30 marks each)
  const limit = col.subs.split && isOnlineSlot(slot) ? ONLINE_BASE * 2 : ONLINE_BASE;
  if (after.some((c) => c.slot >= limit && !before.some((b) => b.slot === c.slot)))
    throw new Error("Đã đủ 30 điểm phụ");
  const grown = grownColumns(book.columns, new Map([[key, labelsNeeded(col, after)]]));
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
  const index = labelIndex(col, slot);
  if (index === null)
    throw new Error("Điểm ở lớp là riêng từng học sinh: xóa trong cửa sổ của học sinh đó");
  if (index >= col.subs.labels.length) throw new Error("Không có cột điểm phụ này");
  if (!col.subs.split && col.subs.labels.length <= 1)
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
      ? { ...c, subs: { ...c.subs, labels: c.subs.labels.filter((_, i) => i !== index) } }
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

/**
 * Save one student's "Điểm ở lớp" of a split column: the marks in the order shown (an empty
 * column the teacher added and left blank is simply not sent). A green 10 stays green only where
 * it is still the same 10 from the same place.
 */
export async function setClassSubs(
  book: BookRef,
  studentId: string,
  key: string,
  items: { num: number; from: number | null }[],
): Promise<void> {
  const col = book.columns.find((c) => c.key === key);
  if (!col?.subs?.split) throw new Error("Cột này không chia 2 bảng");
  if (items.length > ONLINE_BASE) throw new Error(`Tối đa ${ONLINE_BASE} điểm ở lớp`);
  const before = (await loadSubs(book.id, [studentId])).get(studentId)?.get(key) ?? [];
  const after: SubCell[] = [
    ...items.map((it, slot) => {
      const was = it.from === null ? undefined : before.find((b) => b.slot === it.from);
      return { slot, num: it.num, green: !!was?.green && was.num === it.num };
    }),
    ...before.filter((b) => isOnlineSlot(b.slot)),
  ];
  await writeSubs(book.id, studentId, key, before, after);
}

type Link = { id: string; settings: Record<string, unknown>; g: { slot: number } & object };

async function columnLinks(ownerId: string, bookId: string, key: string): Promise<Link[]> {
  const { data } = await examDb()
    .from("exam_assignments")
    .select("id,settings")
    .eq("owner_id", ownerId);
  const out: Link[] = [];
  for (const a of (data ?? []) as { id: string; settings: Record<string, unknown> | null }[]) {
    const g = a.settings?.["gradebook"] as
      { bookId?: string; column?: string; slot?: number | null } | null | undefined;
    if (!g || g.bookId !== bookId || g.column !== key || typeof g.slot !== "number") continue;
    out.push({ id: a.id, settings: a.settings ?? {}, g: g as Link["g"] });
  }
  return out;
}

async function moveLinks(links: Link[], to: (slot: number) => number | null) {
  for (const l of links) {
    const slot = to(l.g.slot);
    if (slot === l.g.slot) continue;
    const gradebook = slot === null ? null : { ...l.g, slot };
    await examDb()
      .from("exam_assignments")
      .update({ settings: { ...l.settings, gradebook } })
      .eq("id", l.id);
  }
}

async function saveColumns(book: BookRef, columns: BookColumn[]) {
  const { error } = await examDb()
    .from("gb_books")
    .update({ columns, updated_at: new Date().toISOString() })
    .eq("id", book.id);
  if (error) throw new Error("Không lưu được sổ điểm");
  book.columns = columns;
}

/**
 * One table → two: the columns online exams write into become the "Điểm kiểm tra online" table
 * (O1, O2… in the order they had), every other mark (typed, green 10s) goes to the student's own
 * "Điểm ở lớp", packed from the first column. Each student's column value is unchanged.
 */
export async function splitColumn(book: BookRef, ownerId: string, key: string): Promise<void> {
  const col = book.columns.find((c) => c.key === key);
  if (!col?.subs || col.subs.split) return;
  const links = await columnLinks(ownerId, book.id, key);
  const online = [...new Set(links.map((l) => l.g.slot))]
    .filter((s) => s < col.subs!.labels.length)
    .sort((a, b) => a - b);
  const all = await loadSubs(book.id);
  for (const [studentId, byCol] of all) {
    const before = byCol.get(key) ?? [];
    if (!before.length) continue;
    const mine = before.filter((c) => !online.includes(c.slot));
    const after: SubCell[] = [
      ...mine.map((c, i) => ({ ...c, slot: i })),
      ...before
        .filter((c) => online.includes(c.slot))
        .map((c) => ({ ...c, slot: ONLINE_BASE + online.indexOf(c.slot), green: false })),
    ];
    await writeSubs(book.id, studentId, key, before, after);
  }
  await saveColumns(
    book,
    book.columns.map((c) =>
      c.key === key && c.subs
        ? { ...c, subs: { ...c.subs, labels: onlineLabels(online.length), split: true } }
        : c,
    ),
  );
  await moveLinks(links, (slot) =>
    online.includes(slot) ? ONLINE_BASE + online.indexOf(slot) : null,
  );
}

/**
 * Two tables → one: every student's class marks keep the first columns (as many as the student
 * with the most), the online columns follow them for the whole class.
 */
export async function mergeColumn(book: BookRef, ownerId: string, key: string): Promise<void> {
  const col = book.columns.find((c) => c.key === key);
  if (!col?.subs?.split) return;
  const all = await loadSubs(book.id);
  let k = 0;
  for (const byCol of all.values())
    k = Math.max(
      k,
      ...(byCol.get(key) ?? []).filter((c) => !isOnlineSlot(c.slot)).map((c) => c.slot + 1),
    );
  const o = col.subs.labels.length;
  if (k + o > ONLINE_BASE)
    throw new Error(
      `Gộp lại thành một bảng cần ${k + o} cột (tối đa ${ONLINE_BASE}). Hãy bớt điểm trước.`,
    );
  for (const [studentId, byCol] of all) {
    const before = byCol.get(key) ?? [];
    if (!before.some((c) => isOnlineSlot(c.slot))) continue;
    const after = before.map((c) =>
      isOnlineSlot(c.slot) ? { ...c, slot: k + c.slot - ONLINE_BASE } : c,
    );
    await writeSubs(book.id, studentId, key, before, after);
  }
  const links = await columnLinks(ownerId, book.id, key);
  await saveColumns(
    book,
    book.columns.map((c) =>
      c.key === key && c.subs
        ? {
            ...c,
            subs: {
              ...c.subs,
              labels: subLabels(book.columns, key, Math.max(1, k + o)),
              split: false,
            },
          }
        : c,
    ),
  );
  await moveLinks(links, (slot) => (isOnlineSlot(slot) ? k + slot - ONLINE_BASE : slot));
}

/** Columns saved before the two tables existed: change them to two tables once (decided 2026-12). */
export async function splitOldColumns(book: BookRef, ownerId: string): Promise<boolean> {
  const old = book.columns.filter((c) => c.subs && c.subs.split === undefined);
  for (const c of old) await splitColumn(book, ownerId, c.key);
  return old.length > 0;
}

/**
 * "Vào điểm hàng loạt" into a column with sub-scores: every listed student's mark at the target
 * (a blank clears that student's mark in a named column), new named columns added as needed.
 * Returns the slot written (null for "Điểm ở lớp", where each student has their own place).
 */
export async function setBulkSubs(
  book: BookRef,
  key: string,
  target: BulkTarget,
  marks: { studentId: string; num: number | null }[],
): Promise<{ slot: number | null; label: string | null }> {
  let col = book.columns.find((c) => c.key === key);
  if (!col) throw new Error("Cột điểm không có trong sổ");
  if (!col.subs) {
    if (target.kind !== "new") throw new Error("Cột này chưa có điểm phụ");
    if (!marks.some((m) => m.num !== null)) throw new Error("Chưa nhập điểm nào");
    await enableSubs(book, key);
    col = book.columns.find((c) => c.key === key)!;
  }
  if (target.kind === "new" && !marks.some((m) => m.num !== null))
    throw new Error("Chưa nhập điểm nào");
  const slot = bulkSlot(col, target);
  const all = await loadSubs(
    book.id,
    marks.map((m) => m.studentId),
  );
  const limit = col.subs!.split ? ONLINE_BASE * 2 : ONLINE_BASE;
  const plans: { studentId: string; before: SubCell[]; after: SubCell[] }[] = [];
  let need = col.subs!.labels.length;
  if (slot !== null) need = Math.max(need, (labelIndex(col, slot) ?? -1) + 1);
  for (const m of marks) {
    const before = all.get(m.studentId)?.get(key) ?? [];
    const after = bulkCells(col, before, target, m.num);
    if (after.some((c) => c.slot >= limit && !before.some((b) => b.slot === c.slot)))
      throw new Error("Đã đủ 30 điểm phụ");
    need = Math.max(need, labelsNeeded(col, after));
    plans.push({ studentId: m.studentId, before, after });
  }
  const grown = grownColumns(book.columns, new Map([[key, need]]));
  if (grown) {
    const { error } = await examDb()
      .from("gb_books")
      .update({ columns: grown, updated_at: new Date().toISOString() })
      .eq("id", book.id);
    if (error) throw new Error("Không thêm được cột điểm phụ");
    book.columns = grown;
    col = grown.find((c) => c.key === key)!;
  }
  for (const p of plans) await writeSubs(book.id, p.studentId, key, p.before, p.after);
  const i = slot === null ? null : labelIndex(col, slot);
  return { slot, label: i === null ? null : (col.subs?.labels[i] ?? null) };
}

/** One column to empty: all of it, or (a column with sub-scores) only these slots. */
export interface ClearTarget {
  key: string;
  slots?: number[] | undefined;
}

/**
 * "Xóa điểm nhiều cột": marks of the chosen columns for the whole class. A plain column loses
 * its cells; a column with sub-scores loses its typed sub-scores — every one, or only the slots
 * listed (named sub-score columns, or slots 0–29 for a split column's "Điểm ở lớp") — but not
 * the green 10s converted from the bonus; column names stay. The caller settles the book
 * afterwards, which works the sub-score columns' cached marks out again.
 */
export async function clearColumns(book: BookRef, targets: ClearTarget[]): Promise<void> {
  const found = targets.flatMap((t) => {
    const col = book.columns.find((c) => c.key === t.key);
    return col ? [{ col, slots: col.subs ? t.slots : undefined }] : [];
  });
  if (!found.length) throw new Error("Chưa chọn cột điểm nào");
  const db = examDb();
  const plain = found.filter((f) => !f.col.subs).map((f) => f.col.key);
  if (plain.length) {
    const { error } = await db
      .from("gb_scores")
      .delete()
      .eq("book_id", book.id)
      .in("column_key", plain);
    if (error) throw new Error("Không xóa được điểm");
  }
  for (const f of found.filter((x) => x.col.subs)) {
    if (f.slots && !f.slots.length) continue;
    let q = db
      .from("gb_subscores")
      .delete()
      .eq("book_id", book.id)
      .eq("column_key", f.col.key)
      .eq("green", false);
    if (f.slots) q = q.in("slot", f.slots);
    const { error } = await q;
    if (error) throw new Error("Không xóa được điểm phụ");
  }
}
