// "Sửa bài tập" of an online exam: once the exam is over, each student gets back the questions
// they got wrong, works them out on paper and sends photos. It is a homework (hw_assignments row)
// with the SAME id as the exam assignment and an empty question list: the questions are worked out
// per student from the counted attempt, so photos, marking and closing times are the homework's.
import {
  assignedTo,
  countedAttempt,
  readSettings,
  type AssignmentSettings,
  type ItemResult,
} from "@/lib/exam/assignment";
import type { AttemptRow } from "@/lib/exam/attempt.server";
import { objectiveScale } from "@/lib/exam/essay";
import { NO_SCORE } from "@/lib/exam/counted.server";
import { examDb } from "@/lib/exam/db.server";
import { everyRow } from "@/lib/exam/rows";
import { itemLabels, type ReviewQuestion } from "@/lib/exam/review";
import type { GameQuestion } from "@/lib/slides/game";
import type { ShowKey } from "./homework";
import { applySay, redoing, type Mode } from "./ai-review";
import { readBacks, readSay, writeSay } from "./ai-mark.server";

export function isCorrection(hw: { questions: readonly unknown[] }): boolean {
  return hw.questions.length === 0;
}

export interface WrongList {
  attempt: AttemptRow;
  /** positions in the attempt of the questions not fully right */
  indexes: number[];
}
export interface CorrectionExam {
  id: string;
  title: string;
  closesAt: string;
  settings: AssignmentSettings;
  /** per student with a counted paper */
  students: Map<string, WrongList>;
}

/** Exams being corrected, with what each student (or only these) got wrong. */
export async function correctionExams(
  ids: string[],
  studentId?: string,
): Promise<Map<string, CorrectionExam>> {
  const out = new Map<string, CorrectionExam>();
  if (!ids.length) return out;
  const db = examDb();
  const [{ data: exams }, attempts] = await Promise.all([
    db.from("exam_assignments").select("id,title,closes_at,settings").in("id", ids),
    everyRow<AttemptRow>(() => {
      const query = db.from("exam_attempts").select("*").in("assignment_id", ids);
      return studentId ? query.eq("student_id", studentId) : query;
    }, "id"),
  ]);
  if (!attempts) throw new Error("Không đọc được bài làm của học sinh");
  const rows = attempts;
  for (const e of (exams ?? []) as {
    id: string;
    title: string;
    closes_at: string;
    settings: unknown;
  }[]) {
    const settings = readSettings(e.settings);
    const byStudent = new Map<string, AttemptRow[]>();
    for (const r of rows)
      if (
        r.assignment_id === e.id &&
        r.status !== "in_progress" &&
        !NO_SCORE.includes(r.status) &&
        Array.isArray(r.results)
      )
        byStudent.set(r.student_id, [...(byStudent.get(r.student_id) ?? []), r]);
    const students = new Map<string, WrongList>();
    for (const [id, list] of byStudent) {
      const pick = countedAttempt(
        list.map((r) => ({
          id: r.id,
          status: r.status,
          score: r.score === null ? null : Number(r.score),
          attempt_no: r.attempt_no,
          counts: r.counts_toward_attempts,
        })),
        settings,
      );
      const attempt = list.find((r) => r.id === pick?.id);
      if (!attempt) continue;
      const results = attempt.results as unknown as (ItemResult | null)[];
      students.set(id, {
        attempt,
        indexes: attempt.items.flatMap((_, i) => ((results[i]?.share ?? 0) < 1 ? [i] : [])),
      });
    }
    out.set(e.id, { id: e.id, title: e.title, closesAt: e.closes_at, settings, students });
  }
  return out;
}

export interface FixQuestion {
  /** "Câu 3 (Phần I)" as numbered on the student's paper */
  label: string;
  review: ReviewQuestion;
}

/** The questions a student has to correct, as homework questions answered by photo. */
export function wrongAsHomework(w: WrongList): GameQuestion[] {
  return w.indexes.map((i) => ({
    id: w.attempt.items[i]!.questionId,
    stem: "",
    media: null,
    explanation: "",
    data: { kind: "essay" },
  }));
}

/** What they are called on the student's paper, by question id. */
export function wrongLabels(w: WrongList): Map<string, string> {
  const labels = itemLabels(w.attempt.items.map((i) => i.kind));
  return new Map(w.indexes.map((i) => [w.attempt.items[i]!.questionId, labels[i]!]));
}

/** The same questions with everything the student saw and answered, by question id. */
export async function wrongInFull(
  exam: CorrectionExam,
  w: WrongList,
): Promise<Map<string, FixQuestion>> {
  const { questionsOf } = await import("@/lib/exam/review.server");
  const all = await questionsOf(w.attempt, objectiveScale(exam.settings));
  const labels = itemLabels(w.attempt.items.map((i) => i.kind));
  return new Map(
    w.indexes.map((i) => [w.attempt.items[i]!.questionId, { label: labels[i]!, review: all[i]! }]),
  );
}

/** Is this student among those the exam was given to? */
export function examIsFor(exam: CorrectionExam, studentId: string): boolean {
  return assignedTo(exam.settings, studentId);
}

// ---------- teacher ----------

export interface CorrectionInput {
  assignmentId: string;
  closesAt: string;
  note: string;
  showKey: ShowKey;
  /** the right answers are shown while the questions are being corrected */
  keyNow: boolean;
  mode: Mode;
}

/** Turn "Sửa bài tập" on for an exam, or change its deadline and note. */
export async function saveCorrection(ownerId: string, input: CorrectionInput): Promise<void> {
  const db = examDb();
  const { data } = await db
    .from("exam_assignments")
    .select("id,class_id,title,closes_at")
    .eq("id", input.assignmentId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  const exam = data as { id: string; class_id: string; title: string; closes_at: string } | null;
  if (!exam) throw new Error("Không tìm thấy bài thi");
  const now = new Date();
  const from = Math.max(now.getTime(), new Date(exam.closes_at).getTime());
  if (new Date(input.closesAt).getTime() <= from)
    throw new Error("Hạn nộp bài sửa phải sau bây giờ và sau giờ đóng bài thi");
  const row = {
    title: `Sửa bài: ${exam.title}`.slice(0, 200),
    note: input.note.trim().slice(0, 2000),
    closes_at: input.closesAt,
    show_key: input.showKey,
    updated_at: now.toISOString(),
  };
  const { data: old } = await db
    .from("hw_assignments")
    .select("id")
    .eq("id", exam.id)
    .maybeSingle();
  const { error } = old
    ? await db.from("hw_assignments").update(row).eq("id", exam.id).eq("owner_id", ownerId)
    : await db.from("hw_assignments").insert({
        ...row,
        id: exam.id,
        owner_id: ownerId,
        class_id: exam.class_id,
        questions: [] as never,
        opens_at: now.toISOString(),
        target_all: true,
      });
  if (error) throw new Error("Không lưu được phần sửa bài");
  const say = await readSay(ownerId, exam.id, "tell");
  if (say.mode !== input.mode || !!say.keyNow !== input.keyNow)
    await writeSay(ownerId, exam.id, applySay(say, { mode: input.mode, keyNow: input.keyNow }));
}

export interface CorrectionState {
  closesAt: string;
  note: string;
  showKey: ShowKey;
  keyNow: boolean;
  mode: Mode;
  /** students who have sent at least one photo */
  sent: number;
}

/** "Sửa bài tập" of these exams (only those that have it). */
export async function correctionStates(ids: string[]): Promise<Map<string, CorrectionState>> {
  const out = new Map<string, CorrectionState>();
  if (!ids.length) return out;
  const db = examDb();
  const { data } = await db
    .from("hw_assignments")
    .select("id,owner_id,closes_at,note,show_key")
    .in("id", ids);
  await Promise.all(
    (
      (data ?? []) as {
        id: string;
        owner_id: string;
        closes_at: string;
        note: string;
        show_key: ShowKey;
      }[]
    ).map(async (r) => {
      const [{ data: photos }, say] = await Promise.all([
        db.from("hw_photos").select("student_id").eq("assignment_id", r.id),
        readSay(r.owner_id, r.id, "tell").catch(() => ({ mode: "tell" as const, keyNow: false })),
      ]);
      out.set(r.id, {
        closesAt: r.closes_at,
        note: r.note,
        showKey: r.show_key,
        keyNow: !!say.keyNow,
        mode: say.mode,
        sent: new Set(((photos ?? []) as { student_id: string }[]).map((p) => p.student_id)).size,
      });
    }),
  );
  return out;
}

/** Of these exams, those whose "Sửa bài" this student is doing again now, and until when. */
export async function redoOf(
  rows: readonly { id: string; owner_id: string }[],
  studentId: string,
): Promise<Map<string, string>> {
  const { namesKept } = await import("@/lib/kept/kept.server");
  const out = new Map<string, string>();
  for (const owner of new Set(rows.map((r) => r.owner_id))) {
    const there = new Set(await namesKept(`${owner}/hw-back`));
    await Promise.all(
      rows
        .filter((r) => r.owner_id === owner && there.has(`${r.id}.json`))
        .map(async (r) => {
          const until = redoing((await readBacks(owner, r.id))[studentId]);
          if (until) out.set(r.id, until);
        }),
    );
  }
  return out;
}
