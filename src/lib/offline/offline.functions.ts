// Server functions of "Chấm điểm & trả bài" (teacher) and "Bài kiểm tra offline" (student).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import type {
  MyOfflineTest,
  OfflineTestDetail,
  OfflineTestSummary,
  QrStudent,
  UploadSlot,
} from "./offline.server";

const uuid = z.string().uuid();
const token = z.string().regex(/^[0-9a-f]{64}$/);
const score = z.number().min(0).max(10).nullable();
const when = z.string().datetime({ offset: true }).nullable();

export const offlineQrRoster = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }): Promise<{ className: string; students: QrStudent[] }> => {
    const m = await import("./offline.server");
    return m.classQrRoster(context.userId, data.classId);
  });

export const listOfflineTests = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }): Promise<OfflineTestSummary[]> => {
    const m = await import("./offline.server");
    return m.listOfflineTests(context.userId);
  });

export const createOfflineTest = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      title: z.string().trim().min(1).max(200),
      subject: z.string().trim().max(100),
      testDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      releaseAt: when,
      papers: z
        .array(z.object({ studentId: uuid, pages: z.number().int().min(1).max(50), score }))
        .min(1)
        .max(120),
    }),
  )
  .handler(async ({ data, context }): Promise<{ testId: string; uploads: UploadSlot[] }> => {
    const m = await import("./offline.server");
    return m.createOfflineTest(context.userId, data);
  });

export const markOfflineUploaded = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      testId: uuid,
      files: z.array(z.object({ studentId: uuid, bytes: z.number().int().min(1) })).max(120),
    }),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./offline.server");
    await m.markUploaded(context.userId, data.testId, data.files);
    return { ok: true };
  });

export const offlineTestDetail = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ testId: uuid }))
  .handler(async ({ data, context }): Promise<OfflineTestDetail> => {
    const m = await import("./offline.server");
    return m.offlineTestDetail(context.userId, data.testId);
  });

export const setOfflineScore = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ testId: uuid, studentId: uuid, score }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./offline.server");
    await m.setPaperScore(context.userId, data.testId, data.studentId, data.score);
    return { ok: true };
  });

export const setOfflineRelease = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ testId: uuid, releaseAt: when }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./offline.server");
    await m.setRelease(context.userId, data.testId, data.releaseAt);
    return { ok: true };
  });

export const deleteOfflineTest = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ testId: uuid }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./offline.server");
    await m.deleteOfflineTest(context.userId, data.testId);
    return { ok: true };
  });

const onePaper = z.object({ testId: uuid, studentId: uuid });
export const replaceOfflinePaper = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(onePaper)
  .handler(async ({ data, context }): Promise<UploadSlot> => {
    const m = await import("./offline.server");
    return m.replacePaper(context.userId, data.testId, data.studentId);
  });
export const offlinePaperReplaced = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(onePaper.extend({ score, bytes: z.number().int().min(1) }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./offline.server");
    await m.paperReplaced(context.userId, data.testId, data.studentId, data);
    return { ok: true };
  });
export const restoreOfflinePaper = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(onePaper.extend({ score }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./offline.server");
    await m.restorePaper(context.userId, data.testId, data.studentId, data.score);
    return { ok: true };
  });
export const removeOfflineFiles = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ testId: uuid }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./offline.server");
    await m.removeFiles(context.userId, data.testId);
    return { ok: true };
  });

// ---------- student ----------

export const myOfflineTests = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }): Promise<MyOfflineTest[]> => {
    const { sessionStudent } = await import("@/lib/exam/db.server");
    const { student } = await sessionStudent(data.token);
    const m = await import("./offline.server");
    return m.myOfflineTests(student);
  });
