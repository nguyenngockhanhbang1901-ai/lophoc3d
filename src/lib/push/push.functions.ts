import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { subscriptionSchema } from "./webpush";

const token = z.string().regex(/^[0-9a-f]{64}$/);
const uuid = z.string().uuid();
const me = async (t: string) =>
  (await (await import("@/lib/exam/db.server")).sessionStudent(t)).student;
const server = () => import("./push.server");

export const pushKey = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }) => {
    await me(data.token);
    return { key: (await (await server()).vapidKeys()).publicKey };
  });

export const pushOn = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, phone: subscriptionSchema }))
  .handler(async ({ data }) => {
    await (await server()).addPhone(await me(data.token), data.phone);
    return { ok: true };
  });

export const pushOff = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, endpoint: z.string().max(1000) }))
  .handler(async ({ data }) => {
    await (await server()).dropPhone(await me(data.token), data.endpoint);
    return { ok: true };
  });

/** "Nhắc em chưa làm": students of an open exam who have not started it. */
export const remindExam = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }) => {
    const { examDb } = await import("@/lib/exam/db.server");
    const { readSettings } = await import("@/lib/exam/assignment");
    const { data: a } = await examDb()
      .from("exam_assignments")
      .select("id,title,class_id,closes_at,settings")
      .eq("id", data.assignmentId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!a) throw new Error("Không tìm thấy bài giao");
    const row = a as {
      id: string;
      title: string;
      class_id: string;
      closes_at: string;
      settings: unknown;
    };
    if (new Date(row.closes_at).getTime() <= Date.now()) throw new Error("Bài này đã đóng");
    const { data: tried } = await examDb()
      .from("exam_attempts")
      .select("student_id")
      .eq("assignment_id", row.id);
    const started = new Set(((tried ?? []) as { student_id: string }[]).map((t) => t.student_id));
    const m = await server();
    const ids = (await m.classIds(row.class_id, readSettings(row.settings).students)).filter(
      (id) => !started.has(id),
    );
    const { noticeTime } = await import("@/lib/exam/retakes.server");
    const r = await m.notify(context.userId, ids, {
      title: "Em chưa làm bài thi",
      body: `"${row.title}" đóng lúc ${noticeTime(row.closes_at)}.`,
      tag: `exam-${row.id}`,
      tab: "assigned",
    });
    return { students: ids.length, ...r };
  });

/** "Gửi nhắc" from Dự báo: the students' own page already shows why. */
export const warnLow = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bookId: uuid, studentIds: z.array(uuid).min(1).max(100) }))
  .handler(async ({ data, context }) => {
    const { examDb, studentsInClass } = await import("@/lib/exam/db.server");
    const { data: b } = await examDb()
      .from("gb_books")
      .select("id,class_id,subject")
      .eq("id", data.bookId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!b) throw new Error("Không tìm thấy sổ điểm");
    const book = b as { id: string; class_id: string; subject: string };
    const ids = await studentsInClass(book.class_id, data.studentIds);
    const r = await (
      await server()
    ).notify(context.userId, ids, {
      title: `Điểm môn ${book.subject} của em đang thấp`,
      body: "Em mở trang học sinh để xem cần bao nhiêu điểm và nên ôn phần nào.",
      tag: `low-${book.id}`,
      tab: "home",
    });
    return { students: ids.length, ...r };
  });

export const readAlertRule = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) =>
    (await import("@/lib/gradebook/alerts.server")).alertRule(context.userId),
  );
export const writeAlertRule = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ on: z.boolean(), below: z.number().min(1).max(10) }))
  .handler(async ({ data, context }) => {
    await (await import("@/lib/gradebook/alerts.server")).saveAlertRule(context.userId, data);
    return { ok: true };
  });
