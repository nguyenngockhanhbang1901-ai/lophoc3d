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
import { everyRow } from "./rows";
import type { StudentAnswer } from "./grading";
import { questionStats, type QuestionStat } from "./item-stats";
import { countedScores } from "./counted.server";
import { questionFlags, spread, type QuestionFlag, type Spread } from "./insights";
import { matrixSlotsSchema } from "./matrix";

export interface QuestionAnalysis {
  /** everyone has handed in, or the assignment has closed */
  ready: boolean;
  classSize: number;
  papers: number;
  questions: QuestionStat[];
  /** what stands out about a question, by question id */
  flags: Record<string, QuestionFlag[]>;
  /** counted scores out of 10: this class first, then other classes given the same exam */
  spreads: { classId: string; className: string; title: string; spread: Spread }[];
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
    .select("id,class_id,matrix_id,title,opens_at,closes_at,settings,slots")
    .eq("id", assignmentId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!a) throw new Error("Không tìm thấy bài giao");
  const assignment = a as {
    id: string;
    class_id: string;
    matrix_id: string | null;
    title: string;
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
    const data = await everyRow<{ attempt_id: string; item_index: number; answer: unknown }>(
      () =>
        db
          .from("exam_answers")
          .select("attempt_id,item_index,answer")
          .in("attempt_id", ids.slice(i, i + 100)),
      "attempt_id",
      "item_index",
    );
    if (!data) throw new Error("Không đọc được bài làm của học sinh");
    for (const r of data) answers.set(r.attempt_id, [...(answers.get(r.attempt_id) ?? []), r]);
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
  const spreads = await spreadsOf(
    ownerId,
    assignment,
    chosen.flatMap((r) =>
      r.score === null || !settings.scale ? [] : [(Number(r.score) / settings.scale) * 10],
    ),
  );
  const closed = windowState(assignment.opens_at, assignment.closes_at, now) === "closed";
  return {
    ready: closed || (!working && names.size > 0 && handedIn >= names.size),
    classSize: names.size,
    papers: papers.length,
    questions,
    flags: Object.fromEntries(questionFlags(questions)),
    spreads,
  };
}

/** The score spread of this class, and of the teacher's other classes given the same exam. */
async function spreadsOf(
  ownerId: string,
  a: { id: string; class_id: string; matrix_id: string | null; title: string },
  scores: number[],
): Promise<QuestionAnalysis["spreads"]> {
  const db = examDb();
  const [{ data: classRows }, { data: sameRows }] = await Promise.all([
    db.from("exam_classes").select("id,name").eq("owner_id", ownerId),
    a.matrix_id
      ? db
          .from("exam_assignments")
          .select("id,class_id,title,settings")
          .eq("owner_id", ownerId)
          .eq("matrix_id", a.matrix_id)
          .neq("id", a.id)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);
  const names = new Map(
    ((classRows ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]),
  );
  const others = await Promise.all(
    ((sameRows ?? []) as { id: string; class_id: string; title: string; settings: unknown }[]).map(
      async (o) => {
        const s = readSettings(o.settings);
        const list = [...(await countedScores(o.id, s)).values()];
        return {
          classId: o.class_id,
          className: names.get(o.class_id) ?? "",
          title: o.title,
          spread: spread(s.scale ? list.map((x) => (x / s.scale) * 10) : []),
        };
      },
    ),
  );
  return [
    {
      classId: a.class_id,
      className: names.get(a.class_id) ?? "",
      title: a.title,
      spread: spread(scores),
    },
    ...others
      .filter((o) => o.spread.papers > 0)
      .sort((x, y) => x.className.localeCompare(y.className, "vi")),
  ];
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
