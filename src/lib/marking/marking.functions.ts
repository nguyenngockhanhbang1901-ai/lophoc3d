import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { askMarking, markingAiInput } from "./ai";
import { jobSchema, paperSchema } from "./marking";

const id = z.string().uuid();
const server = () => import("./marking.server");

export const listMarking = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) =>
    (await (await server()).listOf(context.userId)).filter((j) => !j.test && !j.exam),
  );

export const createMarking = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ job: jobSchema }))
  .handler(async ({ data, context }) => (await server()).create(context.userId, data.job));

export const saveMarking = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, job: jobSchema }))
  .handler(async ({ data, context }) => {
    await (await server()).saveJob(context.userId, data.id, data.job);
    return { ok: true };
  });

export const readMarking = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id }))
  .handler(async ({ data, context }) => (await server()).read(context.userId, data.id));

export const deleteMarking = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id }))
  .handler(async ({ data, context }) => (await server()).remove(context.userId, data.id));

export const markingPhotoSlots = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, paper: id, count: z.number().int().min(1).max(12) }))
  .handler(async ({ data, context }) =>
    (await server()).photoSlots(context.userId, data.id, data.paper, data.count),
  );

export const saveMarkedPaper = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, paper: paperSchema }))
  .handler(async ({ data, context }) => {
    await (await server()).savePaper(context.userId, data.id, data.paper);
    return { ok: true };
  });

export const deleteMarkedPaper = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, paper: id, keepPhotos: z.boolean() }))
  .handler(async ({ data, context }) => {
    await (await server()).removePaper(context.userId, data.id, data.paper, data.keepPhotos);
    return { ok: true };
  });

/** The teacher's Gemini key is used for this request only: never stored, returned or logged. */
export const askMarkingAi = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((input: unknown) => markingAiInput.parse(input))
  .handler(({ data }) => askMarking(data));

export const openTestMarking = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ testId: id }))
  .handler(async ({ data, context }) => {
    const { ownedTest } = await import("@/lib/offline/offline.server");
    const t = await ownedTest(context.userId, data.testId);
    await (
      await server()
    ).openTest(context.userId, { id: t.id, title: t.title, classId: t.class_id });
    return { ok: true };
  });
