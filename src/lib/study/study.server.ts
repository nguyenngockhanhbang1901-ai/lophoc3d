import { readSettings } from "@/lib/exam/assignment";
import { examDb } from "@/lib/exam/db.server";
import { everyRow } from "@/lib/exam/rows";
import { averageNow, comingExams, isLow, needed, type Need } from "@/lib/gradebook/forecast";
import { alertRule } from "@/lib/gradebook/alerts.server";
import { vnToday } from "@/lib/homeroom/periods";
import { readKept, readMany, writeKept } from "@/lib/kept/kept.server";
import {
  badges,
  countOne,
  emptyStudy,
  reviewCard,
  setGoal,
  studySchema,
  weekCount,
  goalMet,
  type Goal,
  type Study,
} from "./study";

interface Student {
  id: string;
  class_id: string;
  owner_id: string;
}
const file = (s: Student) => `${s.owner_id}/study/${s.id}.json`;
const parse = (v: unknown): Study => {
  const r = studySchema.safeParse(v ?? {});
  return r.success ? r.data : emptyStudy();
};
export const readStudy = async (s: Student) => parse(await readKept(file(s)));

async function change(s: Student, fn: (x: Study, today: string) => Study): Promise<Study> {
  const now = await readStudy(s);
  const next = fn(now, vnToday());
  if (next !== now) await writeKept(file(s), next);
  return next;
}
export const saveGoal = (s: Student, goal: Goal) => change(s, (x, t) => setGoal(x, goal, t));
export const saveCard = (s: Student, id: string, knew: boolean) =>
  change(s, (x, t) => reviewCard(x, id, knew, t));
export const countPractice = (s: Student, questionId: string) =>
  change(s, (x, t) => countOne(x, "p", questionId, t));

/** Scores out of 10 of finished exams, oldest first (one per exam: its best). */
async function examScores(ids: string[]): Promise<Map<string, number[]>> {
  const db = examDb();
  const out = new Map<string, number[]>();
  if (!ids.length) return out;
  const rows =
    (await everyRow<{
      student_id: string;
      assignment_id: string;
      score: number | string | null;
    }>(
      () =>
        db
          .from("exam_attempts")
          .select("student_id,assignment_id,score,status,started_at")
          .in("student_id", ids)
          .in("status", ["submitted", "timeout"]),
      "started_at",
      "id",
    )) ?? [];
  const exams = [...new Set(rows.map((r) => r.assignment_id))];
  if (!exams.length) return out;
  const { data: meta } = await db.from("exam_assignments").select("id,settings").in("id", exams);
  const scale = new Map(
    ((meta ?? []) as { id: string; settings: unknown }[]).map((a) => [
      a.id,
      readSettings(a.settings).scale,
    ]),
  );
  const best = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (r.score === null) continue;
    const mine = best.get(r.student_id) ?? new Map<string, number>();
    const ten = (Number(r.score) / (scale.get(r.assignment_id) || 10)) * 10;
    mine.set(r.assignment_id, Math.max(ten, mine.get(r.assignment_id) ?? 0));
    best.set(r.student_id, mine);
  }
  for (const [id, m] of best) out.set(id, [...m.values()]);
  return out;
}

export interface LowSubject {
  subject: string;
  average: number;
  below: number;
  need: Need;
  coming: string[];
}

export async function studyOf(student: Student) {
  const { studentGrades } = await import("@/lib/gradebook/student-view.server");
  const [study, scores, rule, books] = await Promise.all([
    readStudy(student),
    examScores([student.id]),
    alertRule(student.owner_id),
    studentGrades(student).catch(() => []),
  ]);
  const today = vnToday();
  const low: LowSubject[] = [];
  const seen = new Set<string>();
  // books come newest term first: only the current one of each subject
  for (const b of books) {
    if (seen.has(b.subject)) continue;
    seen.add(b.subject);
    if (!isLow(b.marks, rule)) continue;
    low.push({
      subject: b.subject,
      average: averageNow(b.marks)!,
      below: rule.below,
      need: needed(b.marks, rule.below),
      coming: comingExams(b.marks),
    });
  }
  return {
    goal: study.goal,
    week: weekCount(study, today),
    met: goalMet(study, today),
    badges: badges(study, scores.get(student.id) ?? []),
    low,
  };
}

export interface ClassStudy {
  id: string;
  fullName: string;
  week: { p: number; c: number };
  goal: Goal;
  met: boolean;
  weeks: number;
  badges: string[];
}
/** This week of the whole class, for its teacher. */
export async function classStudy(ownerId: string, classId: string): Promise<ClassStudy[]> {
  const { ownedClass } = await import("@/lib/exam/db.server");
  await ownedClass(ownerId, classId);
  const { byGivenName } = await import("@/lib/exam/accounts");
  const { data } = await examDb()
    .from("exam_students")
    .select("id,full_name")
    .eq("class_id", classId);
  const students = ((data ?? []) as { id: string; full_name: string }[])
    .map((s) => ({ id: s.id, fullName: s.full_name }))
    .sort(byGivenName);
  const ids = students.map((s) => s.id);
  const [kept, scores] = await Promise.all([readMany(`${ownerId}/study`, ids), examScores(ids)]);
  const today = vnToday();
  return students.map((s) => {
    const x = parse(kept.get(s.id));
    return {
      ...s,
      week: weekCount(x, today),
      goal: x.goal,
      met: goalMet(x, today),
      weeks: x.met.length,
      badges: badges(x, scores.get(s.id) ?? [])
        .filter((b) => b.have >= b.need)
        .map((b) => b.name),
    };
  });
}
