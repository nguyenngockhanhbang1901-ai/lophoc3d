import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { CARDS } from "./cards";
import { goalSchema } from "./study";

const token = z.string().regex(/^[0-9a-f]{64}$/);
const uuid = z.string().uuid();
const me = async (t: string) =>
  (await (await import("@/lib/exam/db.server")).sessionStudent(t)).student;
const server = () => import("./study.server");

/** The student's goal, week, badges, and subjects whose average is low. */
export const myStudy = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }) => (await server()).studyOf(await me(data.token)));

export const mySetGoal = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, goal: goalSchema }))
  .handler(async ({ data }) => {
    await (await server()).saveGoal(await me(data.token), data.goal);
    return { ok: true };
  });

export const myCards = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }) => ({ study: await (await server()).readStudy(await me(data.token)) }));

export const myCardDone = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      token,
      id: z.string().refine((x) => CARDS.some((c) => c.id === x)),
      knew: z.boolean(),
    }),
  )
  .handler(async ({ data }) => ({
    study: await (await server()).saveCard(await me(data.token), data.id, data.knew),
  }));

export const getClassStudy = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }) => (await server()).classStudy(context.userId, data.classId));
