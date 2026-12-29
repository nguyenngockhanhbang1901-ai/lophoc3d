// The tự luận part of an exam made from a Word file (pure). It is never answered on screen:
// it waits with the exam and becomes the written part of a paper exam given from it.
import { z } from "zod";
import { essayTextSchema, type EssayText } from "./essay";
import type { QuestionBody, QuestionMedia } from "./questions";

/** At most this many written questions, as for the written part of a paper exam. */
export const MAX_ESSAYS = 20;

export const wordEssaySchema = z.object({
  /** what the written part is worth when the exam is given on paper */
  points: z.number().min(0.25).max(99),
  questions: essayTextSchema.shape.questions.min(1),
});
export type WordEssay = z.infer<typeof wordEssaySchema>;

const vn = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

/** Points of the written part as the file has them: each question's own, 1 where none is said. */
export function essayPointsFromFile(list: { points?: number | null }[]): number {
  const sum = list.reduce((t, q) => t + (q.points ?? 1), 0);
  return Math.round(sum * 100) / 100;
}

/** The written questions as printed: "(1 điểm)" read from the file goes back before the stem. */
export function essayQuestionsFrom(
  list: { body: QuestionBody; points?: number | null }[],
): EssayText["questions"] {
  return list.map(({ body, points }) => ({
    stem: `${points ? `(${vn(points)} điểm) ` : ""}${body.stem}`.slice(0, 8000),
    media: (body.media ?? null) as QuestionMedia | null,
    solution: (body.explanation ?? "").slice(0, 12000),
  }));
}
