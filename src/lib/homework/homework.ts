// Bài tập về nhà (pure rules). A teacher hands questions (from a Word file, essays included) to a
// whole class or to chosen students; until the closing time each student answers the objective
// questions online and sends photos of their written work, question by question. Questions are
// slide-activity GameQuestions, so the Word importer, the editor and the grading rules are shared.
import { z } from "zod";
import { TF_SHARES_THPT } from "@/lib/exam/grading";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import type { ReviewQuestion } from "@/lib/exam/review";
import { gameQuestionSchema, type GameQuestion } from "@/lib/slides/game";
import { isCorrect, publicQuestion, tfRight, type PublicQuestion } from "@/lib/slides/game-run";

export const MAX_HW_QUESTIONS = 60;
/** photos a student may send for one essay question */
export const MAX_PHOTOS_PER_QUESTION = 6;
/** one photo, as sent by the browser (already shrunk) */
export const MAX_PHOTO_BYTES = 1_500_000;

export const hwQuestionsSchema = z.array(gameQuestionSchema).min(1).max(MAX_HW_QUESTIONS);

export const SHOW_KEY = ["after_close", "never"] as const;
export type ShowKey = (typeof SHOW_KEY)[number];
export const SHOW_KEY_LABEL: Record<ShowKey, string> = {
  after_close: "Sau khi đóng bài",
  never: "Không cho xem",
};

export type HwState = "upcoming" | "open" | "closed";
export function hwState(opensAt: string, closesAt: string, now = Date.now()): HwState {
  if (now < new Date(opensAt).getTime()) return "upcoming";
  if (now >= new Date(closesAt).getTime()) return "closed";
  return "open";
}
export const HW_STATE_LABEL: Record<HwState, string> = {
  upcoming: "Chưa mở",
  open: "Đang mở",
  closed: "Đã đóng",
};

/** Is this student one the homework is for? (whole class, or picked by name) */
export function forStudent(
  hw: { class_id: string; target_all: boolean },
  student: { id: string; class_id: string },
  targets: ReadonlySet<string>,
): boolean {
  if (hw.class_id !== student.class_id) return false;
  return hw.target_all || targets.has(student.id);
}

/**
 * Stored answers, by question id: mcq "A"–"D"; đúng/sai four characters D / S / - (not answered
 * yet) in statement order; short answer the typed text. Essays are photos, never text here.
 */
export function answerValid(q: GameQuestion, answer: string): boolean {
  const a = answer.trim();
  switch (q.data.kind) {
    case "mcq":
      return (OPTION_LETTERS as readonly string[]).includes(a);
    case "tf":
      return /^[DS-]{4}$/.test(a) && /[DS]/.test(a);
    case "short":
      return a.length > 0 && a.length <= 200;
    case "essay":
      return false;
  }
}

/** Share of a question earned by an answer (0–1), or null when it has no key or is an essay. */
export function questionShare(q: GameQuestion, answer: string | undefined): number | null {
  const d = q.data;
  if (d.kind === "essay") return null;
  if (d.kind === "tf") {
    if (d.correct.some((c) => c === null)) return null;
    return TF_SHARES_THPT[tfRight(q, answer ?? "")] ?? 0;
  }
  const right = isCorrect(q, answer);
  return right === null ? null : right ? 1 : 0;
}

/** Questions the computer can mark (objective with a key). */
export function gradable(questions: readonly GameQuestion[]): GameQuestion[] {
  return questions.filter((q) => questionShare(q, undefined) !== null);
}

/**
 * The objective part's mark out of 10 (each gradable question weighs the same; đúng/sai by
 * the THPT shares), or null when nothing is gradable.
 */
export function objectiveScore(
  questions: readonly GameQuestion[],
  answers: Readonly<Record<string, string>>,
): number | null {
  const marked = gradable(questions);
  if (!marked.length) return null;
  const sum = marked.reduce((t, q) => t + (questionShare(q, answers[q.id]) ?? 0), 0);
  return Math.round((sum / marked.length) * 10 * 100) / 100;
}

/** How much of the homework a student has done: answered objective questions + essays with a photo. */
export function progress(
  questions: readonly GameQuestion[],
  answers: Readonly<Record<string, string>>,
  photoCounts: Readonly<Record<string, number>>,
): { done: number; total: number } {
  const done = questions.filter((q) =>
    q.data.kind === "essay" ? (photoCounts[q.id] ?? 0) > 0 : !!answers[q.id]?.trim(),
  ).length;
  return { done, total: questions.length };
}

/** What a student receives while the homework is open: no key, no worked solution. */
export type HwPublicQuestion = PublicQuestion & { id: string };
export function hwPublicQuestion(q: GameQuestion): HwPublicQuestion {
  return { ...publicQuestion(q), id: q.id };
}

/**
 * "Sửa bài": what the student answered in the exam, without giving the key away (for đúng/sai
 * only how many statements were right, never which).
 */
export function mistakeText(q: {
  answer: ReviewQuestion["answer"];
  correct: ReviewQuestion["correct"];
}): string {
  const { answer, correct } = q;
  if (!answer || (answer.kind === "mcq" && answer.choice === null))
    return "Trong bài thi em chưa trả lời câu này.";
  if (answer.kind === "tf") {
    const right =
      correct.kind === "tf"
        ? answer.choices.filter((c, i) => c !== null && c === correct.values[i]).length
        : 0;
    const mine = answer.choices.map(
      (c, i) => `${STATEMENT_LETTERS[i]}) ${c === null ? "chưa chọn" : c ? "Đúng" : "Sai"}`,
    );
    return `Trong bài thi em chọn ${mine.join(", ")}: đúng ${right}/4 ý.`;
  }
  const mine = answer.kind === "mcq" ? OPTION_LETTERS[answer.choice!] : answer.text.trim();
  return mine
    ? `Trong bài thi em ${answer.kind === "mcq" ? "chọn" : "điền"} ${mine}: chưa đúng.`
    : "Trong bài thi em chưa trả lời câu này.";
}

/** Kinds in the list, for the teacher's summary ("5 trắc nghiệm, 2 tự luận"). */
export function kindSummary(questions: readonly GameQuestion[]): string {
  const n = (k: GameQuestion["data"]["kind"]) => questions.filter((q) => q.data.kind === k).length;
  return [
    [n("mcq"), "trắc nghiệm"],
    [n("tf"), "đúng/sai"],
    [n("short"), "trả lời ngắn"],
    [n("essay"), "tự luận"],
  ]
    .filter(([c]) => (c as number) > 0)
    .map(([c, l]) => `${c} ${l}`)
    .join(", ");
}
