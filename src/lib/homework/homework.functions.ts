// Server functions of Bài tập về nhà: the teacher's (requireOwner) and the student's (exam token).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { gameQuestionSchema } from "@/lib/slides/game";
import { recordSchema, type AiData } from "./ai-mark";
import { MAX_HW_QUESTIONS, MAX_PHOTO_BYTES, SHOW_KEY } from "./homework";
import type {
  HwResultRow,
  HwSummary,
  HwQuestionWork,
  MyHwItem,
  MyHwView,
  RosterStudent,
} from "./homework.server";

const uuid = z.string().uuid();
const token = z.string().regex(/^[0-9a-f]{64}$/);
const iso = z.string().datetime({ offset: true });

// ---------- teacher ----------

export const listHomework = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }): Promise<HwSummary[]> => {
    const m = await import("./homework.server");
    return m.listHomework(context.userId);
  });

export const homeworkRoster = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }): Promise<RosterStudent[]> => {
    const m = await import("./homework.server");
    return m.classRoster(context.userId, data.classId);
  });

export const saveHomework = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      id: uuid.nullable(),
      classId: uuid,
      title: z.string().max(200),
      note: z.string().max(2000),
      questions: z.array(gameQuestionSchema).min(1).max(MAX_HW_QUESTIONS),
      opensAt: iso,
      closesAt: iso,
      targetAll: z.boolean(),
      targetIds: z.array(uuid).max(200),
      showKey: z.enum(SHOW_KEY),
    }),
  )
  .handler(async ({ data, context }): Promise<{ id: string }> => {
    const m = await import("./homework.server");
    return { id: await m.saveHomework(context.userId, data) };
  });

export const deleteHomework = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./homework.server");
    await m.deleteHomework(context.userId, data.id);
    return { ok: true };
  });

export const closeHomeworkNow = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./homework.server");
    await m.closeHomeworkNow(context.userId, data.id);
    return { ok: true };
  });

export const homeworkResults = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }): Promise<{ homework: HwSummary; rows: HwResultRow[] }> => {
    const m = await import("./homework.server");
    return m.homeworkResults(context.userId, data.id);
  });

export const homeworkWork = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, studentId: uuid }))
  .handler(
    async ({
      data,
      context,
    }): Promise<{
      fullName: string;
      teacherScore: number | null;
      teacherNote: string;
      objectiveScore: number | null;
      items: HwQuestionWork[];
    }> => {
      const m = await import("./homework.server");
      return m.homeworkWork(context.userId, data.id, data.studentId);
    },
  );

export const markHomework = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      id: uuid,
      studentId: uuid,
      score: z.number().min(0).max(10).nullable(),
      note: z.string().max(2000),
    }),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./homework.server");
    await m.markHomework(context.userId, data);
    return { ok: true };
  });

/** "Báo cáo bài tập": texts, keys and photos for the teacher's browser, and what came of it. */
export const homeworkForAi = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }): Promise<AiData> => {
    const m = await import("./homework.server");
    return m.homeworkForAi(context.userId, data.id);
  });

export const saveHomeworkAi = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, record: recordSchema }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./homework.server");
    await m.saveAiRecord(context.userId, data.id, data.record);
    return { ok: true };
  });

/** "Sửa bài tập" of an online exam: on (or its deadline changed). Off = deleteHomework. */
export const saveCorrection = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      assignmentId: uuid,
      closesAt: iso,
      note: z.string().max(2000),
      showKey: z.enum(SHOW_KEY),
    }),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./correction.server");
    await m.saveCorrection(context.userId, data);
    return { ok: true };
  });

// ---------- student ----------

async function student(t: string) {
  const { sessionStudent } = await import("@/lib/exam/db.server");
  return (await sessionStudent(t)).student;
}

export const myHomework = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }): Promise<MyHwItem[]> => {
    const m = await import("./homework.server");
    return m.myHomework(await student(data.token));
  });

export const openMyHomework = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, id: uuid }))
  .handler(async ({ data }): Promise<MyHwView> => {
    const m = await import("./homework.server");
    return m.openMyHomework(await student(data.token), data.id);
  });

export const saveMyHomeworkAnswer = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      token,
      id: uuid,
      questionId: z.string().min(1).max(60),
      answer: z.string().max(200).nullable(),
    }),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const m = await import("./homework.server");
    await m.saveMyAnswer(await student(data.token), data);
    return { ok: true };
  });

export const addMyHomeworkPhoto = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      token,
      id: uuid,
      questionId: z.string().min(1).max(60),
      dataUrl: z.string().max(Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 64),
    }),
  )
  .handler(async ({ data }): Promise<{ id: string; url: string }> => {
    const m = await import("./homework.server");
    return m.addMyPhoto(await student(data.token), data);
  });

export const removeMyHomeworkPhoto = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, id: uuid, photoId: uuid }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const m = await import("./homework.server");
    await m.removeMyPhoto(await student(data.token), data);
    return { ok: true };
  });
