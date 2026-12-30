// "Phần tự luận" of a paper exam, for its teacher.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { essayTextSchema, type EssayState } from "./essay";

const uuid = z.string().uuid();
const room = () => import("./essay-room.server");

export const openEssayMarking = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }) => (await room()).openEssay(context.userId, data.id));

export const saveEssayText = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, text: essayTextSchema }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await (await room()).essayExam(context.userId, data.id);
    const { writeEssayText } = await import("./essay-marks.server");
    await writeEssayText(context.userId, data.id, data.text);
    return { ok: true };
  });

export const approveEssays = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, papers: z.array(uuid).min(1).max(100) }))
  .handler(async ({ data, context }) => ({
    approved: await (await room()).approveEssays(context.userId, data.id, data.papers),
  }));

export const noEssays = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }) => ({
    students: await (await room()).noEssays(context.userId, data.id),
  }));

/** The teacher's device marks now: the web leaves the keys to it for a moment. */
export const holdEssays = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }): Promise<{ ok: true }> => {
    await (await import("./essay-job.server")).markedElsewhere(context.userId);
    return { ok: true };
  });

/** "Bắt đầu chấm" and "Dừng" of the written part. */
export const startEssays = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid, papers: z.array(uuid).min(1).max(200) }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await (await room()).essayExam(context.userId, data.id);
    await (await import("./essay-job.server")).startEssays(context.userId, data.id, data.papers);
    return { ok: true };
  });
export const stopEssays = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await (await import("./essay-job.server")).stopEssays(context.userId, data.id);
    return { ok: true };
  });

export const essayStates = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ ids: z.array(uuid).max(200) }))
  .handler(async ({ data, context }): Promise<Record<string, EssayState>> =>
    (await room()).essayStates(context.userId, data.ids),
  );
