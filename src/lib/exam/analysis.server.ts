// Teacher: per-question analysis of an assignment, and closing an assignment early.
import {
  countedAttempt,
  assignedStudents,
  readSettings,
  scoreAttempt,
  studentAnswerSchema,
  windowState,
  type AttemptStatus,
} from "./assignment";
import { finishAttempt, loadBodies, type AttemptRow } from "./attempt.server";
import { examDb } from "./db.server";
import type { StudentAnswer } from "./grading";
import { questionStats, type QuestionStat } from "./item-stats";
import { matrixSlotsSchema } from "./matrix";

export interface QuestionAnalysis {
  /** everyone has handed in, or the assignment has closed */
  ready: boolean;
  classSize: number;
  papers: number;
  questions: QuestionStat[];
}

const FINISHED: AttemptStatus[] = ["submitted", "timeout", "violation"];

export async function questionAnalysis(
  ownerId: string,
  assignmentId: string,
  now = Date.now(),
): Promise<QuestionAnalysis> {
  const db = examDb();
  const { data: a } = await db
    .from("exam_assignments")
    .select("id,class_id,opens_at,closes_at,settings,slots")
    .eq("id", assignmentId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!a) throw new Error("Không tìm thấy bài giao");
  const assignment = a as {
    id: string;
    class_id: string;
    opens_at: string;
    closes_at: string;
    settings: unknown;
    slots: unknown;
  };
  const settings = readSettings(assignment.settings);
  const [{ data: students }, { data: rows }] = await Promise.all([
    db.from("exam_students").select("id,full_name").eq("class_id", assignment.class_id),
    db.from("exam_attempts").select("*").eq("assignment_id", assignment.id),
  ]);
  const names = new Map(
    assignedStudents(settings, (students ?? []) as { id: string; full_name: string }[]).map((s) => [
      s.id,
      s.full_name,
    ]),
  );
  const attempts = (rows ?? []) as AttemptRow[];
  // the paper that counts for each student, by the assignment's score rule
  const chosen: AttemptRow[] = [];
  for (const id of names.keys()) {
    const own = attempts.filter(
      (r) =>
        r.student_id === id && (FINISHED.includes(r.status) || r.status === "cancelled_network"),
    );
    const pick = countedAttempt(
      own.map((r) => ({
        ...r,
        score: r.score === null ? null : Number(r.score),
        counts: r.counts_toward_attempts,
      })),
      settings,
    );
    if (pick) chosen.push(own.find((r) => r.id === pick.id)!);
  }
  const ids = chosen.map((r) => r.id);
  const answers = new Map<string, { item_index: number; answer: unknown }[]>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await db
      .from("exam_answers")
      .select("attempt_id,item_index,answer")
      .in("attempt_id", ids.slice(i, i + 100));
    for (const r of (data ?? []) as { attempt_id: string; item_index: number; answer: unknown }[])
      answers.set(r.attempt_id, [...(answers.get(r.attempt_id) ?? []), r]);
  }
  const bodies = await loadBodies([
    ...new Set(chosen.flatMap((r) => r.items.map((it) => it.questionId))),
  ]);
  const papers = chosen.map((r) => {
    const list: (StudentAnswer | null)[] = r.items.map(() => null);
    for (const x of answers.get(r.id) ?? []) {
      const parsed = studentAnswerSchema.safeParse(x.answer);
      if (parsed.success && x.item_index < list.length) list[x.item_index] = parsed.data;
    }
    const graded = scoreAttempt(
      r.items,
      r.items.map((it) => bodies.get(it.questionId) ?? null),
      list,
      settings.scale,
    );
    return {
      studentId: r.student_id,
      fullName: names.get(r.student_id) ?? "",
      items: r.items,
      answers: list,
      shares: graded.results.map((x) => x.share),
    };
  });
  // a Word exam keeps the order of its file: pinned slots number the questions
  const slots = matrixSlotsSchema.safeParse(assignment.slots);
  const pinnedAt = new Map(
    (slots.success ? slots.data : []).flatMap((s, i) => (s.questionId ? [[s.questionId, i]] : [])),
  );
  const questions = questionStats(papers, bodies).map((q) =>
    pinnedAt.has(q.questionId) ? { ...q, order: pinnedAt.get(q.questionId)! } : q,
  );
  if (pinnedAt.size) questions.sort((x, y) => x.order - y.order);
  const working = attempts.some((r) => r.status === "in_progress");
  const handedIn = new Set(
    attempts.filter((r) => FINISHED.includes(r.status)).map((r) => r.student_id),
  ).size;
  const closed = windowState(assignment.opens_at, assignment.closes_at, now) === "closed";
  return {
    ready: closed || (!working && names.size > 0 && handedIn >= names.size),
    classSize: names.size,
    papers: papers.length,
    questions,
  };
}

/**
 * "Đóng bài": the assignment closes now; papers still being written are collected and graded
 * as they stand (status timeout). Later attempts need a teacher's retake permission.
 */
export async function closeAssignmentNow(ownerId: string, assignmentId: string, now = Date.now()) {
  const db = examDb();
  const { data: a } = await db
    .from("exam_assignments")
    .select("id,opens_at,closes_at")
    .eq("id", assignmentId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!a) throw new Error("Không tìm thấy bài giao");
  const row = a as { id: string; opens_at: string; closes_at: string };
  const at = new Date(now).toISOString();
  if (new Date(row.closes_at).getTime() > now) {
    const { error } = await db
      .from("exam_assignments")
      .update({
        closes_at: at,
        ...(new Date(row.opens_at).getTime() > now ? { opens_at: at } : {}),
        updated_at: at,
      })
      .eq("id", row.id);
    if (error) throw new Error("Không đóng được bài");
  }
  const { data: open } = await db
    .from("exam_attempts")
    .select("*")
    .eq("assignment_id", row.id)
    .eq("status", "in_progress");
  let collected = 0;
  for (const r of (open ?? []) as AttemptRow[])
    if (await finishAttempt(r, "timeout", { now })) collected++;
  return { collected };
}
