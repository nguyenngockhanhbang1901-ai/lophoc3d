// Server functions of Thống kê, Tổng quan, the search box, question labels and "Luyện lại câu sai".
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { studentAnswerSchema } from "./assignment";
import type { StudentAnswer } from "./grading";

const uuid = z.string().uuid();
const level = z.enum(["nb", "th", "vd", "vdc"]);

export const getTeacherStats = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid.nullable().optional(),
      days: z.number().int().min(1).max(3650).nullable().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { teacherStats } = await import("./insights.server");
    return teacherStats(context.userId, data);
  });

export const getStudentReport = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ studentId: uuid }))
  .handler(async ({ data, context }) => {
    const { studentReport } = await import("./insights.server");
    return studentReport(context.userId, data.studentId);
  });

export const getTeacherToday = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => {
    const { teacherToday } = await import("./today.server");
    return teacherToday(context.userId);
  });

export const getSearchIndex = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => {
    const { searchIndex } = await import("./today.server");
    return searchIndex(context.userId);
  });

export const getQuestionCatalog = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => {
    const { questionCatalog } = await import("./insights.server");
    return questionCatalog(context.userId);
  });

export const setQuestionLabels = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      ids: z.array(uuid).min(1).max(5000),
      level: level.optional(),
      lesson: z.string().max(150).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { labelQuestions } = await import("./insights.server");
    return labelQuestions(context.userId, data);
  });

export const copyQuestionsToBank = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ ids: z.array(uuid).min(1).max(200), bankId: uuid }))
  .handler(async ({ data, context }) => {
    const { copyToBank } = await import("./insights.server");
    return copyToBank(context.userId, data);
  });

/** Whole questions (with pictures), in the order asked: put on slides. */
export const getQuestionBodies = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ ids: z.array(uuid).min(1).max(20) }))
  .handler(async ({ data, context }) => {
    const { questionBodies } = await import("./insights.server");
    const byId = await questionBodies(context.userId, data.ids);
    return { bodies: data.ids.flatMap((id) => byId.get(id) ?? []) };
  });

export const getPracticePool = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid, studentId: uuid.nullable() }))
  .handler(async ({ data, context }) => {
    const { practicePool } = await import("./practice-exam.server");
    return practicePool(context.userId, data);
  });

export const createPracticeExam = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      studentId: uuid.nullable(),
      title: z.string().trim().min(1).max(150),
      lessons: z.array(z.string().max(150)).min(1).max(20),
      counts: z.object({
        mcq: z.number().int().min(0).max(40),
        tf: z.number().int().min(0).max(20),
        short: z.number().int().min(0).max(20),
      }),
      first: z.enum(["new", "wrong"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const { makePracticeExam } = await import("./practice-exam.server");
    return makePracticeExam(context.userId, data);
  });

/** Averages and times spoken of a class, for the name picker of the slide show. */
export const getCallHints = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }) => {
    const { callHints } = await import("@/lib/gradebook/call-hints.server");
    return callHints(context.userId, data.classId);
  });

// ---------- student ----------

const token = z.string().regex(/^[0-9a-f]{64}$/);

export const myPractice = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }) => {
    const { sessionStudent } = await import("./db.server");
    const { practiceList } = await import("./practice.server");
    const { student } = await sessionStudent(data.token);
    return { items: await practiceList(student.id) };
  });

export const openPractice = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, questionId: uuid }))
  .handler(async ({ data }) => {
    const { sessionStudent } = await import("./db.server");
    const { practiceQuestion } = await import("./practice.server");
    const { student } = await sessionStudent(data.token);
    return { question: await practiceQuestion(student.id, data.questionId) };
  });

export const checkPractice = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, questionId: uuid, answer: studentAnswerSchema }))
  .handler(async ({ data }) => {
    const { sessionStudent } = await import("./db.server");
    const { practiceCheck } = await import("./practice.server");
    const { student } = await sessionStudent(data.token);
    const result = await practiceCheck(student.id, data.questionId, data.answer as StudentAnswer);
    // towards the weekly goal; never in the way of the answer
    const { countPractice } = await import("@/lib/study/study.server");
    await countPractice(student, data.questionId).catch(() => undefined);
    return result;
  });
