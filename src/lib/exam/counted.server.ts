// The counted score of each student in an assignment (by its score rule), and the "điểm cộng /
// trừ" online exams give in a gradebook: worked out from the papers every time, never stored on
// its own, so regrading, a retake, new steps or turning it off always leaves the right bonus.
import {
  countedAttempt,
  readSettings,
  tierPoints,
  tierRange,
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
  const papers = await countedPapers(assignmentId, settings, studentIds);
  return new Map([...papers].map(([id, p]) => [id, p.score]));
}

/** The counted score and when that paper was handed in. */
async function countedPapers(
  assignmentId: string,
  settings: AssignmentSettings,
  studentIds?: string[],
): Promise<Map<string, { score: number; at: string | null }>> {
  let query = examDb()
    .from("exam_attempts")
    .select("id,student_id,score,attempt_no,counts_toward_attempts,status,started_at,finished_at")
    .eq("assignment_id", assignmentId);
  if (studentIds) query = query.in("student_id", studentIds);
  const { data, error } = await query;
  if (error) throw new Error("Không đọc được điểm bài thi");
  const byStudent = new Map<
    string,
    (Parameters<typeof countedAttempt>[0][number] & { at: string | null })[]
  >();
  for (const r of (data ?? []) as {
    id: string;
    student_id: string;
    score: number | string | null;
    attempt_no: number;
    counts_toward_attempts: boolean;
    status: AttemptStatus;
    started_at?: string | null;
    finished_at?: string | null;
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
        at: r.finished_at ?? r.started_at ?? null,
      },
    ]);
  }
  const out = new Map<string, { score: number; at: string | null }>();
  for (const [id, list] of byStudent) {
    const best = countedAttempt(list, settings);
    if (best && best.score !== null) out.set(id, { score: best.score, at: best.at });
  }
  return out;
}

export interface ExamBonus {
  studentId: string;
  title: string;
  score: number;
  /** above 0: added, below 0: taken off */
  points: number;
  /** the score range that gives them, in words */
  range: string;
  /** when the paper was handed in */
  at: string | null;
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
      const papers = await countedPapers(a.id, a.settings, studentIds);
      return [...papers].map(([studentId, { score, at }]) => ({
        studentId,
        title: a.title,
        score,
        points: tierPoints(score, a.settings.bonus!.tiers),
        range: tierRange(score, a.settings.bonus!.tiers),
        at,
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
