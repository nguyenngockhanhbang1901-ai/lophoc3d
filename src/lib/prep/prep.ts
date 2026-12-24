// "Luyện thi" (pure): exams a teacher puts up for practice, by khối, that students may take as
// often as they like. Who sees one, how a try is drawn and scored, and what is kept of it.
import { z } from "zod";
import {
  scoreAttempt,
  studentAnswerSchema,
  studentQuestion,
  type StudentQuestion,
} from "@/lib/exam/assignment";
import type { StudentAnswer } from "@/lib/exam/grading";
import {
  questionBodySchema,
  type QuestionBody,
  type QuestionKind,
  type QuestionLevel,
} from "@/lib/exam/questions";
import { reviewQuestion, withoutKey, type ReviewQuestion } from "@/lib/exam/review";
import { initialPartTotals, planFromParts } from "@/lib/exam/word-points";

export const GRADES = ["10", "11", "12"] as const;
export type Grade = (typeof GRADES)[number];

const uuid = z.string().uuid();
export const levelSchema = z.enum(["nb", "th", "vd", "vdc"]);

export const audienceSchema = z.object({
  all: z.boolean(),
  classes: z.array(uuid).max(100),
  /** single students, with what the teacher's screen shows of them */
  students: z
    .array(
      z.object({
        id: uuid,
        fullName: z.string().max(200),
        classId: uuid,
        className: z.string().max(100),
      }),
    )
    .max(1000),
});
export type Audience = z.infer<typeof audienceSchema>;

export const prepSettingsSchema = z.object({
  title: z.string().trim().min(1, "Hãy đặt tên đề").max(150),
  grade: z.enum(GRADES),
  /** 0 = no time limit */
  minutes: z.number().int().min(0).max(300),
  /** key: key and solutions after handing in; score: only the score and the student's own answers */
  show: z.enum(["key", "score"]),
  /** questions (inside each part) and options in a new order every time */
  shuffle: z.boolean(),
  published: z.boolean(),
  audience: audienceSchema,
});
export type PrepSettings = z.infer<typeof prepSettingsSchema>;

export const prepMetaSchema = prepSettingsSchema.extend({
  id: uuid,
  source: z.string().max(200),
  createdAt: z.string(),
  counts: z.object({ mcq: z.number(), tf: z.number(), short: z.number() }),
});
export type PrepMeta = z.infer<typeof prepMetaSchema>;

export const prepQuestionSchema = z.object({
  id: uuid,
  level: levelSchema,
  body: questionBodySchema,
});
export type PrepQuestion = z.infer<typeof prepQuestionSchema>;

/** "11A1" → 11, "Lớp 12C" → 12; null when the class name does not say. */
export function gradeOf(className: string): Grade | null {
  const m = /(?:^|\D)(1[0-2])(?!\d)/.exec(className);
  return (m?.[1] as Grade | undefined) ?? null;
}

/** Nobody chosen is nobody: an exam goes only to those the teacher named. */
export function sees(
  meta: Pick<PrepMeta, "published" | "audience">,
  student: { id: string; class_id: string },
): boolean {
  const a = meta.audience;
  return (
    meta.published &&
    (a.all || a.classes.includes(student.class_id) || a.students.some((s) => s.id === student.id))
  );
}

export function audienceProblem(s: Pick<PrepSettings, "published" | "audience">): string | null {
  const a = s.audience;
  return s.published && !a.all && !a.classes.length && !a.students.length
    ? "Hãy chọn đề này công khai với ai"
    : null;
}

export function countKinds(list: readonly { body: QuestionBody }[]): PrepMeta["counts"] {
  const n = { mcq: 0, tf: 0, short: 0 };
  for (const q of list) n[q.body.data.kind]++;
  return n;
}

// ---------- one try ----------

const drawnSchema = z.object({
  q: uuid,
  /** options in the order this try shows them (mcq) */
  o: z.array(z.number().int().min(0).max(3)).length(4).nullable(),
});
export type Drawn = z.infer<typeof drawnSchema>;
const openSchema = z.object({ id: uuid, startedAt: z.number(), items: z.array(drawnSchema) });
export const doneSchema = z.object({
  id: uuid,
  at: z.number(),
  seconds: z.number(),
  score: z.number(),
  right: z.number(),
  total: z.number(),
  /** absent on old tries: only their score is kept */
  items: z.array(drawnSchema).optional(),
  answers: z.array(studentAnswerSchema.nullable()).optional(),
});
export type Done = z.infer<typeof doneSchema>;
export const triesSchema = z.object({
  open: openSchema.nullable(),
  /** newest first */
  done: z.array(doneSchema),
  count: z.number(),
  best: z.number().nullable(),
});
export type Tries = z.infer<typeof triesSchema>;
export const NO_TRIES: Tries = { open: null, done: [], count: 0, best: null };

/** Whole papers kept, and scores kept: a student may take one exam a hundred times. */
const KEEP_PAPERS = 5;
const KEEP_SCORES = 50;

export function addDone(t: Tries, d: Done): Tries {
  return {
    open: null,
    count: t.count + 1,
    best: Math.max(t.best ?? 0, d.score),
    done: [d, ...t.done].slice(0, KEEP_SCORES).map((x, i) => {
      if (i < KEEP_PAPERS) return x;
      const { items: _i, answers: _a, ...rest } = x;
      return rest;
    }),
  };
}

function mixed<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const PARTS: QuestionKind[] = ["mcq", "tf", "short"];

/** Phần I, II, III as in the real exam, whatever order the file had. */
export function drawTry(
  questions: readonly PrepQuestion[],
  shuffle: boolean,
  random: () => number = Math.random,
): Drawn[] {
  return PARTS.flatMap((kind) => {
    const part = questions.filter((q) => q.body.data.kind === kind);
    return (shuffle ? mixed(part, random) : part).map((q) => ({
      q: q.id,
      o: kind === "mcq" && shuffle ? mixed([0, 1, 2, 3], random) : null,
    }));
  });
}

/** The questions of a try with nothing that tells the answer. */
export function shownQuestions(
  questions: readonly PrepQuestion[],
  items: readonly Drawn[],
): StudentQuestion[] {
  const by = new Map(questions.map((q) => [q.id, q.body]));
  return items.map((it) => {
    const body = by.get(it.q);
    if (!body) throw new Error("Đề đã được giáo viên thay đổi, em hãy bắt đầu lại");
    return studentQuestion(body, { optionOrder: it.o });
  });
}

/** Score out of 10 (parts weighted as in the bank's exams, đúng/sai by the THPT rule) and review. */
export function markTry(
  questions: readonly PrepQuestion[],
  items: readonly Drawn[],
  answers: readonly (StudentAnswer | null)[],
  show: PrepSettings["show"],
): { score: number; right: number; total: number; review: ReviewQuestion[] } {
  const by = new Map(questions.map((q) => [q.id, q.body]));
  const here = items
    .map((it, i) => ({ it, body: by.get(it.q), answer: answers[i] ?? null }))
    .filter((x): x is typeof x & { body: QuestionBody } => !!x.body);
  const kinds = here.map((x) => x.body.data.kind);
  const plan = planFromParts(kinds, initialPartTotals(kinds), true).scores;
  const drawn = here.map((x, i) => ({
    kind: kinds[i]!,
    points: plan[i]!.points,
    optionOrder: x.it.o,
    statementOrder: null,
  }));
  const r = scoreAttempt(
    drawn,
    here.map((x) => x.body),
    here.map((x) => x.answer),
    10,
  );
  const review = here.map((x, i) => {
    const q = reviewQuestion(drawn[i]!, x.body, x.answer, r.results[i]!);
    return show === "key" ? q : withoutKey(q);
  });
  return { score: r.score, right: r.correctCount, total: here.length, review };
}

// ---------- drafts for the question bank ----------

/** Where a draft goes: a dạng toán that exists, or a new one in a bài (null = Chưa phân loại). */
export const placeSchema = z.union([
  z.object({ bankId: uuid }),
  z.object({ topicId: uuid.nullable(), form: z.string().trim().min(1).max(150) }),
]);
export type Place = z.infer<typeof placeSchema>;

export const draftLabelSchema = z.object({
  id: uuid,
  level: levelSchema,
  place: placeSchema.nullable(),
  /** who said so: nobody yet, the words of the question, the AI, the teacher */
  by: z.enum(["", "words", "ai", "teacher"]),
  note: z.string().max(300),
});
export type DraftLabel = z.infer<typeof draftLabelSchema>;
export const draftSchema = draftLabelSchema.extend({ body: questionBodySchema });
export type Draft = z.infer<typeof draftSchema>;
export const batchSchema = z.object({
  id: uuid,
  title: z.string(),
  grade: z.enum(GRADES),
  createdAt: z.string(),
  items: z.array(draftSchema),
});
export type Batch = z.infer<typeof batchSchema>;
export type { QuestionLevel };
