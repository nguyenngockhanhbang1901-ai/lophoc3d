// "Tạo đề luyện": an exam of the lessons a class or one student is weakest in, made of the
// teacher's own questions. It is an ordinary fixed exam (like one read from a Word file), so
// giving it out, sitting it and marking it are the same as always.
import { examDb } from "./db.server";
import { questionKey } from "./insights";
import { loadPapers, loadQuestions, questionBodies } from "./insights.server";
import {
  questionGaps,
  type QuestionBody,
  type QuestionKind,
  type QuestionLevel,
} from "./questions";
import { choosePractice, type PracticeCandidate } from "./practice-exam";
import { createWordExam } from "./word-exam.server";
import { initialPartTotals, planFromParts } from "./word-points";

/** Marks these exams among the teacher's fixed exams. */
export const PRACTICE_SOURCE = "Tự tạo theo dạng yếu";

/**
 * Hidden banks of fixed exams that some class has not finished with: made but never given, or
 * given and not closed yet. Their questions must not turn up in homework.
 */
async function reservedBanks(ownerId: string, now: number): Promise<Set<string>> {
  const db = examDb();
  const [{ data: matrices, error }, { data: given, error: failed }] = await Promise.all([
    db
      .from("exam_matrices")
      .select("id,source_bank_id,source_file")
      .eq("owner_id", ownerId)
      .eq("purpose", "word_exam"),
    db.from("exam_assignments").select("matrix_id,closes_at").eq("owner_id", ownerId),
  ]);
  if (error || failed) throw new Error("Không đọc được danh sách đề");
  const closes = new Map<string, number>();
  for (const a of (given ?? []) as { matrix_id: string | null; closes_at: string }[])
    if (a.matrix_id)
      closes.set(
        a.matrix_id,
        Math.max(closes.get(a.matrix_id) ?? 0, new Date(a.closes_at).getTime()),
      );
  return new Set(
    ((matrices ?? []) as { id: string; source_bank_id: string | null; source_file: string }[])
      .filter((m) => m.source_bank_id && m.source_file !== PRACTICE_SOURCE)
      .filter((m) => !closes.has(m.id) || closes.get(m.id)! > now)
      .map((m) => m.source_bank_id!),
  );
}

interface Target {
  classId: string;
  studentId: string | null;
}

async function candidates(ownerId: string, target: Target, now: number) {
  const [{ questions }, { papers, students }, reserved] = await Promise.all([
    loadQuestions(ownerId),
    loadPapers(ownerId, { classId: target.classId }),
    reservedBanks(ownerId, now),
  ]);
  if (target.studentId && !students.some((s) => s.id === target.studentId))
    throw new Error("Học sinh không thuộc lớp này");
  const done = new Map<string, { seen: number; sum: number }>();
  for (const p of papers) {
    if (target.studentId && p.studentId !== target.studentId) continue;
    for (const it of p.items) {
      const r = done.get(it.questionId) ?? { seen: 0, sum: 0 };
      r.seen++;
      r.sum += it.share;
      done.set(it.questionId, r);
    }
  }
  const groups = new Map<string, typeof questions>();
  for (const q of questions) {
    if (!q.data || !q.shelf) continue;
    const key = questionKey({ stem: q.stem, data: q.data });
    groups.set(key, [...(groups.get(key) ?? []), q]);
  }
  let held = 0;
  const pool: PracticeCandidate[] = [];
  for (const [key, copies] of groups) {
    if (copies.some((q) => reserved.has(q.bankId))) {
      held++;
      continue;
    }
    const q = copies.find((c) => c.inBank) ?? copies[0]!;
    // pictures are not read here: an option that is only a picture looks empty, and is checked
    // again when the exam is made
    const seen = copies.reduce((n, c) => n + (done.get(c.id)?.seen ?? 0), 0);
    const sum = copies.reduce((n, c) => n + (done.get(c.id)?.sum ?? 0), 0);
    pool.push({
      key,
      id: q.id,
      kind: q.kind,
      level: q.level,
      lesson: q.shelf,
      seen,
      rate: seen ? sum / seen : null,
    });
  }
  return { pool, held };
}

export interface PracticePool {
  /** usable questions of each lesson */
  lessons: Record<string, { mcq: number; tf: number; short: number; unseen: number }>;
  /** questions left out because an exam still to come uses them */
  held: number;
}

export async function practicePool(
  ownerId: string,
  target: Target,
  now = Date.now(),
): Promise<PracticePool> {
  const { pool, held } = await candidates(ownerId, target, now);
  const lessons: PracticePool["lessons"] = {};
  for (const q of pool) {
    const l = (lessons[q.lesson] ??= { mcq: 0, tf: 0, short: 0, unseen: 0 });
    l[q.kind]++;
    if (!q.seen) l.unseen++;
  }
  return { lessons, held };
}

export async function makePracticeExam(
  ownerId: string,
  input: Target & {
    title: string;
    lessons: string[];
    counts: Record<QuestionKind, number>;
    first: "new" | "wrong";
  },
  now = Date.now(),
): Promise<{ matrixId: string; count: number }> {
  const { pool } = await candidates(ownerId, input, now);
  const chosen = choosePractice(pool, input);
  const questions: { level: QuestionLevel; lesson: string; body: QuestionBody }[] = [];
  // pictures travel inside the questions: a few at a time
  for (let i = 0; i < chosen.length; i += 10) {
    const part = chosen.slice(i, i + 10);
    const bodies = await questionBodies(
      ownerId,
      part.map((q) => q.id),
    );
    for (const q of part) {
      const body = bodies.get(q.id);
      if (body && !questionGaps(body).length)
        questions.push({ level: q.level, lesson: q.lesson, body });
    }
  }
  if (!questions.length) throw new Error("Không có câu nào dùng được cho các bài đã chọn");
  const kinds = questions.map((q) => q.body.data.kind);
  // đúng/sai follow the national exam's rule
  const plan = planFromParts(kinds, initialPartTotals(kinds), true);
  const matrixId = await createWordExam(ownerId, {
    title: input.title,
    sourceFile: PRACTICE_SOURCE,
    questions: questions.map((q, i) => ({ ...q, points: plan.scores[i]!.points })),
    shuffleOptions: true,
    shuffleOrder: true,
    shuffleStatements: true,
  });
  return { matrixId, count: questions.length };
}
