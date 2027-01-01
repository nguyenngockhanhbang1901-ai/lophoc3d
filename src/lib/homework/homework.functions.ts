// Server functions of Bài tập về nhà: the teacher's (requireOwner) and the student's (exam token).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { FREE_MODELS, type FreeModel } from "@/lib/ai/gemini-free";
import { requireOwner } from "@/lib/owner-middleware";
import { gameQuestionSchema } from "@/lib/slides/game";
import type { AutoState } from "./ai-job";
import { patchSchema, type AiData, type Record_ } from "./ai-mark";
import { MODES, sayPatchSchema } from "./ai-review";
import { MAX_HW_QUESTIONS, MAX_PHOTO_BYTES, SHOW_KEY } from "./homework";
import type { PenaltyState } from "./penalty";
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

/** What one request brought: written at once, over what is there. */
export const saveHomeworkAi = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, patch: patchSchema }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./homework.server");
    await m.saveAiPatch(context.userId, data.id, data.patch);
    return { ok: true };
  });

/** What the teacher decided about it. */
export const sayHomeworkAi = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, patch: sayPatchSchema }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./homework.server");
    await m.saveSayPatch(context.userId, data.id, data.patch);
    return { ok: true };
  });

/** Results to the students, question by question, with a mark or without. */
export const giveBackHomework = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      id: uuid,
      studentIds: z.array(uuid).min(1).max(200),
      mode: z.enum(MODES),
      until: iso.nullable(),
    }),
  )
  .handler(async ({ data, context }): Promise<{ sent: number }> => {
    const m = await import("./homework.server");
    return m.giveBack(context.userId, data);
  });

/** Marking on the web while the phone is put away: how it stands, with the record when it moved. */
export const homeworkAuto = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, seen: z.string().max(40).nullable() }))
  .handler(async ({ data, context }): Promise<{ auto: AutoState; record: Record_ | null }> => {
    const m = await import("./ai-job.server");
    return m.autoState(context.userId, data.id, data.seen);
  });

/** Ticks one homework: marked by itself when it closes, with the keys of the account. */
export const setHomeworkAuto = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, on: z.boolean() }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./ai-job.server");
    await m.setAuto(context.userId, data.id, data.on);
    return { ok: true };
  });

/** The homework ticked to be marked by themselves. */
export const homeworkAutoPicks = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }): Promise<string[]> => {
    const m = await import("./ai-job.server");
    return m.autoPicks(context.userId);
  });

export const askHomeworkAuto = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      id: uuid,
      what: z.enum(["now", "stop"]),
      model: z.enum(FREE_MODELS as [FreeModel, ...FreeModel[]]).nullable(),
    }),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./ai-job.server");
    await m.askJob(context.userId, data.id, data.what, data.model);
    return { ok: true };
  });

/** "Tự trừ điểm không làm bài": the ticked homework and the lists made so far. */
export const homeworkPenaltyOverview = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(
    async ({ context }): Promise<{ picked: string[]; lists: Record<string, PenaltyState> }> => {
      const m = await import("./penalty.server");
      return m.penaltyOverview(context.userId);
    },
  );

export const setHomeworkPenalty = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, on: z.boolean() }))
  .handler(async ({ data, context }): Promise<{ picked: boolean; state: PenaltyState | null }> => {
    const m = await import("./penalty.server");
    await m.setPenaltyPick(context.userId, data.id, data.on);
    return m.penaltyOf(context.userId, data.id);
  });

/** One homework's list (made now when it closed and was never made). */
export const homeworkPenalty = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }): Promise<{ picked: boolean; state: PenaltyState | null }> => {
    const m = await import("./penalty.server");
    return m.penaltyOf(context.userId, data.id);
  });

/** The teacher's word: take the points off these students, or not (given back when taken). */
export const decideHomeworkPenalty = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({ id: uuid, studentIds: z.array(uuid).min(1).max(200), take: z.boolean() }),
  )
  .handler(async ({ data, context }): Promise<PenaltyState> => {
    const m = await import("./penalty.server");
    return m.decidePenalty(context.userId, data.id, data.studentIds, data.take);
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
      keyNow: z.boolean().default(false),
      mode: z.enum(MODES),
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
      /** the same photo in small, for lists */
      smallUrl: z.string().max(200_000).optional(),
    }),
  )
  .handler(async ({ data }): Promise<{ id: string; url: string; small?: string }> => {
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
