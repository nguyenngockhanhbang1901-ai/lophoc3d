// Teacher server functions of paper exams (Thi trên giấy): draw and print the sheets, save scans.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { studentAnswerSchema } from "./assignment";
import type { PaperBundle, SavedScan } from "./paper.server";

const uuid = z.string().uuid();

/** Draw an exam for every student still without one, then return all sheets for printing. */
export const paperSheets = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid, prepare: z.boolean().default(true) }))
  .handler(async ({ data, context }): Promise<PaperBundle & { made: number }> => {
    const { preparePaperSheets, loadPaperSheets } = await import("./paper.server");
    const made = data.prepare ? await preparePaperSheets(context.userId, data.assignmentId) : 0;
    return { ...(await loadPaperSheets(context.userId, data.assignmentId)), made };
  });

/** Save one scanned answer card (a rescan replaces the earlier paper). */
export const savePaperScan = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      assignmentId: uuid,
      qr: z.string().max(100),
      answers: z.array(studentAnswerSchema.nullable()).max(200),
    }),
  )
  .handler(async ({ data, context }): Promise<SavedScan> => {
    const { savePaperScan: save } = await import("./paper.server");
    return save(context.userId, data);
  });

/** Throw away the sheets not scanned yet, so the next print draws new exams for them. */
export const redrawPaperSheets = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }): Promise<{ removed: number }> => {
    const { clearUnscannedSheets } = await import("./paper.server");
    return { removed: await clearUnscannedSheets(context.userId, data.assignmentId) };
  });
