// Server functions for exams made straight from a Word file (teacher only).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";

const uuid = z.string().uuid();
const level = z.enum(["nb", "th", "vd", "vdc"]);
const points = z.number().min(0).max(100);

export const createExamFromWord = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      title: z.string().trim().min(1).max(150),
      sourceFile: z.string().max(200),
      questions: z
        .array(
          z.object({
            level,
            body: z.unknown(),
            points,
            statementPoints: z.array(points).length(4).nullable().optional(),
          }),
        )
        .min(1)
        .max(200),
      shuffleOptions: z.boolean(),
      shuffleOrder: z.boolean(),
      shuffleStatements: z.boolean(),
      essay: z.unknown().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { createWordExam } = await import("./word-exam.server");
    const { wordEssaySchema } = await import("./word-essay");
    const { questionBodySchema } = await import("./questions");
    return {
      id: await createWordExam(context.userId, {
        ...data,
        questions: data.questions.map((q) => ({
          level: q.level,
          points: q.points,
          statementPoints: q.statementPoints ?? null,
          body: questionBodySchema.parse(q.body),
        })),
        essay: data.essay ? wordEssaySchema.parse(data.essay) : null,
      }),
    };
  });

export const removeWordExam = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }) => {
    const { deleteWordExam } = await import("./word-exam.server");
    return deleteWordExam(context.userId, data.id);
  });

export const getWordExamQuestions = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }) => {
    const { wordExamQuestions } = await import("./word-exam.server");
    return wordExamQuestions(context.userId, data.id);
  });

export const fixWordExamQuestion = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, questionId: uuid, level, body: z.unknown() }))
  .handler(async ({ data, context }) => {
    const { updateWordExamQuestion } = await import("./word-exam.server");
    return updateWordExamQuestion(context.userId, data.id, data.questionId, data.level, data.body);
  });

/** The question behind each position of an exam (null where it is drawn from the bank). */
export const getSlotQuestions = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ matrixId: uuid }))
  .handler(async ({ data, context }) => {
    const { slotQuestions } = await import("./word-exam.server");
    return slotQuestions(context.userId, data.matrixId);
  });

/** How big the tự luận part of a Word exam is (null: none), to set up a paper exam from it. */
export const getWordExamEssay = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ matrixId: uuid }))
  .handler(async ({ data, context }) => {
    const { readWordEssay } = await import("./word-exam.server");
    const essay = await readWordEssay(context.userId, data.matrixId);
    return essay ? { points: essay.points, count: essay.questions.length } : null;
  });
