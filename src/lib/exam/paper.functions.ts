// Teacher server functions of paper exams (Thi trên giấy): draw and print the sheets, save scans.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { studentAnswerSchema } from "./assignment";
import type { PaperBundle, SavedScan, ScanPhotoLink } from "./paper.server";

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
      photo: z
        .string()
        .max(Math.ceil((800_000 * 4) / 3) + 64)
        .optional(),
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

/** A short-lived link to the photo of a scanned card (null for an online paper). */
export const paperScanPhoto = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ attemptId: uuid }))
  .handler(async ({ data, context }): Promise<{ url: string | null }> => {
    const { scanPhotoUrl } = await import("./paper.server");
    return { url: await scanPhotoUrl(context.userId, data.attemptId) };
  });

/** The teacher corrects one answer of a scanned paper; the paper is graded again. */
export const correctPaperAnswer = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      attemptId: uuid,
      index: z.number().int().min(0).max(200),
      answer: studentAnswerSchema.nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { correctPaperAnswer: correct } = await import("./paper.server");
    return correct(context.userId, data);
  });

/** A one-time link to send a scanned card's photo straight to Storage (null if unavailable). */
export const paperScanUpload = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ sheetId: uuid }))
  .handler(async ({ data, context }): Promise<{ path: string; token: string } | null> => {
    const { scanPhotoSlot } = await import("./paper.server");
    return scanPhotoSlot(context.userId, data.sheetId);
  });

/** Links to the photos kept with an assignment's scanned cards (to download them). */
export const paperScanPhotos = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }): Promise<ScanPhotoLink[]> => {
    const { listScanPhotos } = await import("./paper.server");
    return listScanPhotos(context.userId, data.assignmentId);
  });

/** Delete the kept card photos of an assignment; the students' papers and scores stay. */
export const deletePaperScanPhotos = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }): Promise<{ removed: number }> => {
    const { deleteScanPhotos } = await import("./paper.server");
    return deleteScanPhotos(context.userId, data.assignmentId);
  });
