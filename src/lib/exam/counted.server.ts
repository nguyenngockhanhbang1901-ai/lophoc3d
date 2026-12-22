// The counted score of each student in an assignment (by its score rule), and the "điểm cộng /
// trừ" online exams give in a gradebook: worked out from the papers every time, never stored on
// its own, so regrading, a retake, new steps or turning it off always leaves the right bonus.
import {
  countedAttempt,
  readSettings,
  tierPoints,
  type AssignmentSettings,
  type AttemptStatus,
} from "./assignment";
import { examDb } from "./db.server";

/** a paper cancelled for changing answers has no score; one cancelled for a lost connection does */
export const NO_SCORE: AttemptStatus[] = ["cancelled_edit"];

/** Counted score (on the assignment's scale) per student who has one. */
export async function countedScores(
  assignmentId: string,
  settings: AssignmentSettings,
  studentIds?: string[],
): Promise<Map<string, number>> {
  let query = examDb()
    .from("exam_attempts")
    .select("id,student_id,score,attempt_no,counts_toward_attempts,status")
    .eq("assignment_id", assignmentId);
  if (studentIds) query = query.in("student_id", studentIds);
  const { data, error } = await query;
  if (error) throw new Error("Không đọc được điểm bài thi");
  const byStudent = new Map<string, Parameters<typeof countedAttempt>[0]>();
  for (const r of (data ?? []) as {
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
  const out = new Map<string, number>();
  for (const [id, list] of byStudent) {
    const score = countedAttempt(list, settings)?.score;
    if (score !== null && score !== undefined) out.set(id, score);
  }
  return out;
}

export interface ExamBonus {
  studentId: string;
  title: string;
  score: number;
  /** above 0: added, below 0: taken off */
  points: number;
}

/** What the class's online exams add to or take off a gradebook's bonus. */
export async function examBonuses(
  book: { id: string; class_id: string },
  studentIds?: string[],
): Promise<ExamBonus[]> {
  const { data, error } = await examDb()
    .from("exam_assignments")
    .select("id,title,settings")
    .eq("class_id", book.class_id);
  if (error) throw new Error("Không đọc được bài thi của lớp");
  const linked = ((data ?? []) as { id: string; title: string; settings: unknown }[])
    .map((a) => ({ id: a.id, title: a.title, settings: readSettings(a.settings) }))
    .filter((a) => a.settings.bonus?.bookId === book.id);
  const lists = await Promise.all(
    linked.map(async (a) => {
      const scores = await countedScores(a.id, a.settings, studentIds);
      return [...scores].map(([studentId, score]) => ({
        studentId,
        title: a.title,
        score,
        points: tierPoints(score, a.settings.bonus!.tiers),
      }));
    }),
  );
  return lists.flat().filter((x) => x.points !== 0);
}

/** One student's (or everyone's) exam bonus as plus and minus totals. */
export function bonusTotals(list: ExamBonus[]): Map<string, { plus: number; minus: number }> {
  const out = new Map<string, { plus: number; minus: number }>();
  const r = (n: number) => Math.round(n * 100) / 100;
  for (const x of list) {
    const t = out.get(x.studentId) ?? { plus: 0, minus: 0 };
    if (x.points > 0) t.plus = r(t.plus + x.points);
    else t.minus = r(t.minus - x.points);
    out.set(x.studentId, t);
  }
  return out;
}
