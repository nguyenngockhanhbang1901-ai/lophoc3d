// "Phần tự luận" of a paper exam (pure): the answer card gives the multiple-choice part, the
// written part is marked from photos (AI first, the teacher approves). A paper has a score only
// when both parts have theirs, so nothing half-marked reaches a gradebook or a student.
import { z } from "zod";
import { questionMediaSchema } from "./questions";
import type { AssignmentSettings, ItemResult } from "./assignment";

/** The written questions printed after the multiple-choice part. */
export const essayTextSchema = z.object({
  questions: z
    .array(
      z.object({
        stem: z.string().max(8000),
        media: questionMediaSchema.nullable(),
        /** the worked solution found in the teacher's file: for the key, never printed */
        solution: z.string().max(12000),
      }),
    )
    .max(20),
});
export type EssayText = z.infer<typeof essayTextSchema>;
export const NO_ESSAY_TEXT: EssayText = { questions: [] };

/** One student's written part once the teacher approved it, in the points of the key. */
export const essayMarkSchema = z.object({
  /** the marked paper it comes from; null: the teacher said there is none */
  paper: z.string().uuid().nullable(),
  got: z.number().min(0),
  max: z.number().positive(),
  items: z
    .array(
      z.object({
        id: z.string().max(20),
        got: z.number(),
        max: z.number(),
        /** what was lost and why, step by step */
        notes: z.array(z.string().max(1000)).max(24),
      }),
    )
    .max(80),
  comment: z.string().max(1200),
  at: z.string().max(40),
});
export type EssayMark = z.infer<typeof essayMarkSchema>;

type S = Pick<AssignmentSettings, "paper" | "essay" | "scale">;
const cents = (n: number) => Math.round((n + 1e-9) * 100) / 100;

export const hasEssay = (s: Pick<S, "paper" | "essay">): boolean => s.paper && !!s.essay;
/** What the multiple-choice part is worth. */
export const objectiveScale = (s: S): number =>
  hasEssay(s) ? Math.max(0, cents(s.scale - s.essay!.points)) : s.scale;
/** The approved written part in the exam's own points. */
export const essayPoints = (s: S, m: Pick<EssayMark, "got" | "max">): number =>
  hasEssay(s) ? cents((Math.min(m.got, m.max) / m.max) * s.essay!.points) : 0;
/** Both parts together; null while the written part is not approved. */
export function wholeScore(s: S, objective: number, essay: EssayMark | null): number | null {
  if (!hasEssay(s)) return objective;
  return essay ? cents(objective + essayPoints(s, essay)) : null;
}
/** The multiple-choice part of a graded paper, from its stored results. */
export function objectiveScore(results: unknown, s: S): number | null {
  if (!Array.isArray(results) || !results.length) return null;
  const list = results as (Partial<ItemResult> | null)[];
  const total = list.reduce((n, r) => n + (r?.points ?? 0), 0);
  const earned = list.reduce((n, r) => n + (r?.earned ?? 0), 0);
  return total > 0 ? cents((earned / total) * objectiveScale(s)) : 0;
}
/** The exam's scale when a written part joins questions worth `objective` points. */
export function scaleWith(objective: number, essay: number | null): number {
  if (essay === null) return objective;
  const both = cents(objective + essay);
  // a multiple-choice part that fills the ten points by itself gives way to the written one
  return both <= 10 || objective > 10 ? both : 10;
}

/** Where the marking of a written part stands, counted from the papers themselves. */
export interface EssayCount {
  papers: number;
  done: number;
  /** the teacher pressed "Bắt đầu chấm" for these, and they are not marked yet */
  asked: number;
  /** asked, but the AI could not read them after several tries */
  lost: number;
  /** what the key still lacks */
  keyProblem: string;
  /** why the web has to wait (nothing left with Gemini today, …) */
  why: string;
}
export function essayLine(c: EssayCount): { text: string; going: boolean } {
  const { papers, done, asked, lost } = c;
  const waiting = papers - done - asked - lost;
  const rest = [
    waiting > 0 && `${waiting} bài chờ thầy cô bấm Bắt đầu chấm`,
    lost > 0 && `${lost} bài AI chưa đọc được, hãy xem ảnh rồi bấm chấm lại`,
  ].filter(Boolean);
  const say = (first: string, going = false) => ({ text: [first, ...rest].join(", "), going });
  if (!papers) return { text: "", going: false };
  if (done >= papers) return { text: `Đã chấm xong ${papers} bài`, going: false };
  if (!asked) return { text: rest.join(", "), going: false };
  if (c.keyProblem) return say(`${asked} bài chờ chấm: ${c.keyProblem.toLowerCase()}`);
  if (c.why) return say(`Đã chấm ${done}/${papers} bài. ${c.why.replace(/\.$/, "")}`);
  return say(`AI đang chấm ${done}/${papers} bài`, true);
}

/** What the teacher's list says about the written part. */
export interface EssayState {
  /** students with photos */
  papers: number;
  /** students whose written part has its points (0 for those who handed in none) */
  approved: number;
  /** the key is ready and confirmed */
  key: boolean;
  /** how the marking goes, or what it waits for */
  text: string;
  /** the AI is at it: worth looking again in a moment */
  going: boolean;
}
