// An exam counts once in a gradebook: as a mark in a column, or as points added and taken off.
// When it is turned into points, the marks it wrote before are taken out again, also those left
// behind by an earlier "Lấy điểm" that was switched off in between.
import { columnsSchema, type SubCell } from "@/lib/gradebook/scores";
import { loadSubs, writeSubs } from "@/lib/gradebook/subscores.server";
import {
  gradebookValue,
  mergeGradebook,
  readSettings,
  type AssignmentSettings,
} from "./assignment";
import { countedScores } from "./counted.server";
import { examDb } from "./db.server";
import { everyRow } from "./rows";

interface Place {
  column: string;
  slot: number | null;
}
const key = (p: Place) => `${p.column}|${p.slot ?? ""}`;

/**
 * Take this exam's marks out of the book. `was`: the settings before the change. A cell is only
 * emptied (or given back the mark it held before) while it still holds what this exam wrote:
 * marks the teacher typed over stay. Returns how many cells, and the names of their columns.
 */
export async function withdrawMarks(
  assignmentId: string,
  bookId: string,
  was: AssignmentSettings,
): Promise<{ cells: number; columns: string[] }> {
  const db = examDb();
  const none = { cells: 0, columns: [] };
  const { data: row } = await db
    .from("gb_books")
    .select("id,class_id,columns")
    .eq("id", bookId)
    .maybeSingle();
  if (!row) return none;
  const book = row as { class_id: string; columns: unknown };
  const columns = columnsSchema.parse(book.columns);
  const scores = await countedScores(assignmentId, was);
  if (!scores.size) return none;
  const [{ data: exams }, plain, subs] = await Promise.all([
    db.from("exam_assignments").select("id,settings").eq("class_id", book.class_id),
    everyRow<{ student_id: string; column_key: string; num: number | string | null }>(
      () => db.from("gb_scores").select("student_id,column_key,num").eq("book_id", bookId),
      "student_id",
      "column_key",
    ),
    loadSubs(bookId),
  ]);
  if (!exams || !plain) throw new Error("Không đọc được sổ điểm");
  const old = was.gradebook?.bookId === bookId ? was.gradebook : null;
  /** cells another exam writes into are its own */
  const taken = new Set(
    (exams as { id: string; settings: unknown }[]).flatMap((e) => {
      const g = readSettings(e.settings).gradebook;
      return e.id !== assignmentId && g?.bookId === bookId ? [key(g)] : [];
    }),
  );
  const places = new Map<string, { at: Place; marks: Map<string, number> }>();
  const add = (at: Place, student: string, num: number) => {
    const k = key(at);
    if (!places.has(k)) places.set(k, { at, marks: new Map() });
    places.get(k)!.marks.set(student, num);
  };
  for (const c of columns) {
    if (!["tx", "gk", "ck"].includes(c.kind)) continue;
    if (!c.subs)
      for (const r of plain)
        if (r.column_key === c.key && r.num !== null)
          add({ column: c.key, slot: null }, r.student_id, Number(r.num));
  }
  for (const [student, byColumn] of subs)
    for (const [column, cells] of byColumn)
      for (const s of cells) if (!s.green) add({ column, slot: s.slot }, student, s.num);

  let count = 0;
  const names: string[] = [];
  let next = columns;
  for (const [k, { at, marks }] of places) {
    if (taken.has(k)) continue;
    const linked = !!old && key(old) === k;
    const wrote = (id: string) => {
      const s = scores.get(id);
      if (s === undefined) return undefined;
      const mark = gradebookValue(s, was.scale);
      return linked ? mergeGradebook(old.mode, old.base[id], mark) : mark;
    };
    const same = [...marks].filter(([id, n]) => {
      const w = wrote(id);
      return w !== undefined && Math.abs(w - n) < 0.006;
    });
    // not linked now: only a column that is plainly this exam's
    if (!linked && (same.length < 5 || same.length < marks.size * 0.8)) continue;
    if (!same.length) continue;
    for (const [id, n] of same) {
      const before = linked ? old.base[id] : undefined;
      const back = before !== undefined && Math.abs(before - n) >= 0.006 ? before : null;
      if (at.slot === null) {
        const cell = db.from("gb_scores");
        const { error } = await (
          back === null
            ? cell.delete()
            : cell.update({ num: back, updated_at: new Date().toISOString() })
        )
          .eq("book_id", bookId)
          .eq("student_id", id)
          .eq("column_key", at.column);
        if (error) throw new Error("Không gỡ được điểm khỏi cột");
      } else {
        const cells = subs.get(id)!.get(at.column)!;
        const left = cells.flatMap((c): SubCell[] =>
          c.slot !== at.slot ? [c] : back === null ? [] : [{ ...c, num: back }],
        );
        await writeSubs(bookId, id, at.column, cells, left);
        subs.get(id)!.set(at.column, left);
      }
      if (back === null) marks.delete(id);
      count += 1;
    }
    const col = columns.find((c) => c.key === at.column)!;
    const i = at.slot === null ? null : at.slot - (col.subs?.split ? 30 : 0);
    names.push(i === null ? col.label : (col.subs?.labels[i] ?? col.label));
    // the online column made for this exam, now empty and the last one, goes too
    if (col.subs?.split && i !== null && !marks.size && i === col.subs.labels.length - 1)
      next = next.map((c) =>
        c.key === col.key ? { ...c, subs: { ...c.subs!, labels: c.subs!.labels.slice(0, -1) } } : c,
      );
  }
  if (next !== columns) {
    const { error } = await db
      .from("gb_books")
      .update({ columns: next, updated_at: new Date().toISOString() })
      .eq("id", bookId);
    if (error) throw new Error("Không lưu được các cột của sổ");
  }
  return { cells: count, columns: names };
}
