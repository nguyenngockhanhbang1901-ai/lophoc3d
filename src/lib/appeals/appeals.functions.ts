import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { newAskSchema, ruleSchema } from "./appeals";

const token = z.string().regex(/^[0-9a-f]{64}$/);
const uuid = z.string().uuid();
const me = async (t: string) =>
  (await (await import("@/lib/exam/db.server")).sessionStudent(t)).student;
const server = () => import("./appeals.server");

export const getMyAppeals = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, testId: uuid }))
  .handler(async ({ data }) => (await server()).myAppeals(await me(data.token), data.testId));

export const getMyAppealCounts = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }) => (await server()).myAppealCounts(await me(data.token)));

export const askAppeal = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, testId: uuid, ask: newAskSchema }))
  .handler(async ({ data }) => (await server()).ask(await me(data.token), data.testId, data.ask));

export const takeBackAppeal = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, testId: uuid, id: uuid }))
  .handler(async ({ data }) => (await server()).unask(await me(data.token), data.testId, data.id));

export const getAppeals = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ testId: uuid }))
  .handler(async ({ data, context }) => {
    const { ownedRelease } = await import("@/lib/offline/offline.server");
    return (await server()).appealsOf(
      context.userId,
      await ownedRelease(context.userId, data.testId),
    );
  });

export const answerAppeal = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      testId: uuid,
      studentId: uuid,
      id: uuid,
      text: z.string().trim().min(1, "Hãy viết câu trả lời").max(1000),
      /** the paper's new mark; left out: unchanged */
      score: z.number().min(0).max(10).nullable().optional(),
    }),
  )
  .handler(async ({ data, context }) => (await server()).answer(context.userId, data));

export const setAppealRule = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(ruleSchema.extend({ testId: uuid }))
  .handler(async ({ data, context }) => {
    const { ownedRelease } = await import("@/lib/offline/offline.server");
    await ownedRelease(context.userId, data.testId);
    await (await server()).setRule(context.userId, data.testId, data.until);
    return { ok: true };
  });
