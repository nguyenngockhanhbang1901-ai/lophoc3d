// After the teacher changes how an assignment is scored (question points, per-statement points,
// the THPT rule, the scale): every handed-in paper is graded again with the new points. And
// "Lấy điểm": each student's counted score is written to a column of the teacher's gradebook.
import {
  countedAttempt,
  gradebookValue,
  mergeGradebook,
  readSettings,
  scoreAttempt,
  withSlotPoints,
  type AttemptStatus,
} from "./assignment";
import { loadAnswers, loadBodies, type AttemptRow } from "./attempt.server";
import { examDb } from "./db.server";

/** a paper cancelled for changing answers has no score; one cancelled for a lost connection does */
const NO_SCORE: AttemptStatus[] = ["cancelled_edit"];

/** Grade every finished paper again with the assignment's current points; returns how many. */
export async function regradeAssignment(assignmentId: string): Promise<number> {
  const db = examDb();
  const { data: a } = await db
    .from("exam_assignments")
    .select("id,settings,slots")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!a) throw new Error("Không tìm thấy bài giao");
  const { settings: raw, slots } = a as { settings: unknown; slots: unknown };
  const settings = readSettings(raw);
  const { data: rows } = await db
    .from("exam_attempts")
    .select("*")
    .eq("assignment_id", assignmentId);
  const finished = ((rows ?? []) as AttemptRow[]).filter((r) => r.status !== "in_progress");
  const bodies = await loadBodies([
    ...new Set(finished.flatMap((r) => r.items.map((i) => i.questionId))),
  ]);
  let count = 0;
  for (const attempt of finished) {
    await regradeAttempt(attempt, slots, settings.scale, bodies);
    count += 1;
  }
  await syncGradebook(assignmentId);
  return count;
}

/** Grade one finished paper again from its saved answers (points from the assignment's slots). */
export async function regradeAttempt(
  attempt: AttemptRow,
  slots: unknown,
  scale: number,
  known?: Map<string, import("./questions").QuestionBody | null>,
): Promise<{ score: number | null; correctCount: number | null }> {
  const items = withSlotPoints(attempt.items, slots);
  const bodies = known ?? (await loadBodies([...new Set(items.map((i) => i.questionId))]));
  const answers = await loadAnswers(attempt.id, items.length);
  const graded = scoreAttempt(
    items,
    items.map((i) => bodies.get(i.questionId) ?? null),
    answers,
    scale,
  );
  const cancelled = NO_SCORE.includes(attempt.status);
  const out = {
    score: cancelled ? null : graded.score,
    correctCount: cancelled ? null : graded.correctCount,
  };
  const { error } = await examDb()
    .from("exam_attempts")
    .update({
      items,
      results: graded.results,
      score: out.score,
      correct_count: out.correctCount,
    })
    .eq("id", attempt.id);
  if (error) throw new Error("Không chấm lại được bài làm");
  return out;
}

/**
 * Copy counted scores (by the assignment's score rule, out of 10) to the gradebook column the
 * teacher chose. Only students of the assignment's class with a counted score are written;
 * everyone else's cell is left as it is. Returns how many cells were written (0 when off).
 */
export async function syncGradebook(assignmentId: string, studentId?: string): Promise<number> {
  const db = examDb();
  const { data: a } = await db
    .from("exam_assignments")
    .select("id,owner_id,class_id,settings")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!a) return 0;
  const assignment = a as { owner_id: string; class_id: string; settings: unknown };
  const settings = readSettings(assignment.settings);
  const target = settings.gradebook;
  if (!target) return 0;
  const { data: book } = await db
    .from("gb_books")
    .select("id,class_id,columns")
    .eq("id", target.bookId)
    .eq("owner_id", assignment.owner_id)
    .maybeSingle();
  const b = book as { class_id: string; columns: unknown } | null;
  if (!b || b.class_id !== assignment.class_id) return 0;
  const column = (Array.isArray(b.columns) ? b.columns : []).find(
    (c: { key?: string }) => c?.key === target.column,
  ) as { kind?: string } | undefined;
  if (!column || !["tx", "gk", "ck"].includes(column.kind ?? "")) return 0;

  let query = db
    .from("exam_attempts")
    .select("id,student_id,score,attempt_no,counts_toward_attempts,status")
    .eq("assignment_id", assignmentId);
  if (studentId) query = query.eq("student_id", studentId);
  const { data: rows } = await query;
  const byStudent = new Map<
    string,
    {
      id: string;
      status: AttemptStatus;
      score: number | null;
      attempt_no: number;
      counts: boolean;
    }[]
  >();
  for (const r of (rows ?? []) as {
    id: string;
    student_id: string;
    score: number | string | null;
    attempt_no: number;
    counts_toward_attempts: boolean;
    status: AttemptStatus;
  }[]) {
    if (r.status === "in_progress" || NO_SCORE.includes(r.status)) continue;
    byStudent.set(r.student_id, [
      ...(byStudent.get(r.student_id) ?? []),
      {
        id: r.id,
        status: r.status,
        score: r.score === null ? null : Number(r.score),
        attempt_no: r.attempt_no,
        counts: r.counts_toward_attempts,
      },
    ]);
  }
  // one student's sync only needs to know whether that student is in the class
  let classQuery = db.from("exam_students").select("id").eq("class_id", assignment.class_id);
  if (studentId) classQuery = classQuery.eq("id", studentId);
  const { data: students } = await classQuery;
  const inClass = new Set(((students ?? []) as { id: string }[]).map((s) => s.id));
  const now = new Date().toISOString();
  let written = 0;
  if (target.slot !== null) {
    // a column made of sub-scores: this exam owns one slot (a green 10 there moves on)
    const { loadSubs, writeSubs, refreshBookById } =
      await import("@/lib/gradebook/subscores.server");
    const { placeSub } = await import("@/lib/gradebook/scores");
    const touched: string[] = [];
    const subs = await loadSubs(target.bookId, studentId ? [studentId] : undefined);
    for (const [id, list] of byStudent) {
      if (!inClass.has(id)) continue;
      const pick = countedAttempt(list, settings);
      if (!pick || pick.score === null) continue;
      const value = mergeGradebook(
        target.mode,
        target.base[id],
        gradebookValue(pick.score, settings.scale),
      );
      const before = subs.get(id)?.get(target.column) ?? [];
      const here = before.find((c) => c.slot === target.slot && !c.green);
      if (here?.num === value) continue;
      await writeSubs(
        target.bookId,
        id,
        target.column,
        before,
        placeSub(before, target.slot, value),
      );
      touched.push(id);
      written += 1;
    }
    if (touched.length) await refreshBookById(target.bookId, touched);
    return written;
  }
  for (const [id, list] of byStudent) {
    if (!inClass.has(id)) continue;
    const pick = countedAttempt(list, settings);
    if (!pick || pick.score === null) continue;
    const { error } = await db.from("gb_scores").upsert(
      {
        book_id: target.bookId,
        student_id: id,
        column_key: target.column,
        num: mergeGradebook(
          target.mode,
          target.base[id],
          gradebookValue(pick.score, settings.scale),
        ),
        txt: null,
        updated_at: now,
      },
      { onConflict: "book_id,student_id,column_key" },
    );
    if (error) throw new Error("Không ghi được điểm vào sổ điểm");
    written += 1;
  }
  if (written) await db.from("gb_books").update({ updated_at: now }).eq("id", target.bookId);
  return written;
}
