import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { jobSchema } from "./gen";

const id = z.string().uuid();
const server = () => import("./gen.server");

export const getGenJobs = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => (await server()).listJobs(context.userId));

export const openGenJob = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id }))
  .handler(async ({ data, context }) => (await server()).readJob(context.userId, data.id));

export const keepGenJob = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, job: jobSchema }))
  .handler(async ({ data, context }) => {
    await (await server()).saveJob(context.userId, data.id, data.job);
    return { ok: true };
  });

export const dropGenJob = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id }))
  .handler(async ({ data, context }) => {
    await (await server()).removeJob(context.userId, data.id);
    return { ok: true };
  });

export const getMissedQuestions = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: id.nullable(),
      studentId: id.nullable(),
      days: z.number().int().min(1).max(3650),
      limit: z.number().int().min(1).max(40),
    }),
  )
  .handler(async ({ data, context }) => (await server()).missedQuestions(context.userId, data));
