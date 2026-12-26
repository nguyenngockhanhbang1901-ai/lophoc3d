// Server functions of "Thu thập thông tin" and "Thu chi" (teacher), and the student's own form.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { opSchema, type FeeBook } from "./fees";
import { formSchema, photoSchema, thumbSchema, type InfoAnswer, type InfoForm } from "./info";
import type { StudentStatus } from "./profiles";

const uuid = z.string().uuid();
const token = z.string().regex(/^[0-9a-f]{64}$/);
const values = z
  .record(z.string().max(40), z.string().max(500))
  .refine((v) => Object.keys(v).length <= 60);
const photo = z.object({ small: thumbSchema, large: photoSchema }).optional();

export interface CareStudent {
  id: string;
  fullName: string;
  birthDate: string | null;
  studentCode: string | null;
  status: StudentStatus;
  /** the main contact */
  guardian: { name: string; relation: string; phone: string } | null;
}
async function students(owner: string, classId: string): Promise<CareStudent[]> {
  const { examDb, ownedClass } = await import("@/lib/exam/db.server");
  await ownedClass(owner, classId);
  const db = examDb();
  const { data, error } = await db
    .from("exam_students")
    .select("id,full_name,birth_date,student_code")
    .eq("class_id", classId);
  if (error) throw new Error("Không đọc được danh sách học sinh");
  const list = (data ?? []) as {
    id: string;
    full_name: string;
    birth_date: string | null;
    student_code: string | null;
  }[];
  const ids = list.map((s) => s.id);
  if (!ids.length) return [];
  const [p, g] = await Promise.all([
    db.from("hr_student_profiles").select("student_id,status").in("student_id", ids),
    db
      .from("hr_guardians")
      .select("student_id,full_name,relation,phone,is_primary,position")
      .in("student_id", ids)
      .order("position"),
  ]);
  if (p.error || g.error) throw new Error("Không đọc được hồ sơ học sinh");
  const status = new Map(
    ((p.data ?? []) as { student_id: string; status: StudentStatus }[]).map((r) => [
      r.student_id,
      r.status,
    ]),
  );
  const contact = new Map<string, CareStudent["guardian"]>();
  for (const r of (g.data ?? []) as {
    student_id: string;
    full_name: string;
    relation: string;
    phone: string;
    is_primary: boolean;
  }[])
    if (r.is_primary || !contact.has(r.student_id))
      contact.set(r.student_id, { name: r.full_name, relation: r.relation, phone: r.phone });
  return list.map((s) => ({
    id: s.id,
    fullName: s.full_name,
    birthDate: s.birth_date,
    studentCode: s.student_code,
    status: status.get(s.id) ?? "dang_hoc",
    guardian: contact.get(s.id) ?? null,
  }));
}
const isHere = (s: CareStudent) => s.status === "dang_hoc" || s.status === "chuyen_den";
async function owned(owner: string, classId: string) {
  await (await import("@/lib/exam/db.server")).ownedClass(owner, classId);
}

// ---------- thu chi ----------
export const getFees = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }): Promise<{ book: FeeBook; students: CareStudent[] }> => {
    const { readFees } = await import("./fees.server");
    const [list, book] = await Promise.all([
      students(context.userId, data.classId),
      readFees(context.userId, data.classId),
    ]);
    return { book, students: list };
  });
export const changeFees = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      ops: z.array(opSchema).min(1).max(300),
      seen: z.number().int().min(0),
    }),
  )
  .handler(async ({ data, context }): Promise<FeeBook> => {
    await owned(context.userId, data.classId);
    const { writeFees } = await import("./fees.server");
    return writeFees(context.userId, data.classId, data.ops, data.seen);
  });

// ---------- thông tin ----------
export const getInfo = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(
    async ({
      data,
      context,
    }): Promise<{
      form: InfoForm | null;
      students: CareStudent[];
      answers: Record<string, InfoAnswer>;
    }> => {
      const list = await students(context.userId, data.classId);
      const s = await import("./info.server");
      const [form, answers] = await Promise.all([
        s.readForm(context.userId, data.classId),
        s.readAnswers(
          context.userId,
          data.classId,
          list.map((x) => x.id),
        ),
      ]);
      return { form, students: list, answers: Object.fromEntries(answers) };
    },
  );
export const saveInfoForm = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid, form: formSchema }))
  .handler(async ({ data, context }) => {
    await owned(context.userId, data.classId);
    await (await import("./info.server")).saveForm(context.userId, data.classId, data.form);
    return { ok: true };
  });
export const saveInfoFor = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid, studentId: uuid, values, photo }))
  .handler(async ({ data, context }): Promise<InfoAnswer> => {
    await owned(context.userId, data.classId);
    const { studentsInClass } = await import("@/lib/exam/db.server");
    if (!(await studentsInClass(data.classId, [data.studentId])).length)
      throw new Error("Học sinh không thuộc lớp này");
    const s = await import("./info.server");
    const form = await s.readForm(context.userId, data.classId);
    if (!form) throw new Error("Lớp chưa có phiếu thông tin");
    return s.writeAnswer(
      { id: data.studentId, class_id: data.classId, owner_id: context.userId },
      form,
      data,
      true,
    );
  });
export const getInfoPhoto = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid, studentId: uuid }))
  .handler(async ({ data, context }) => {
    await owned(context.userId, data.classId);
    const s = await import("./info.server");
    return { photo: await s.largePhoto(context.userId, data.classId, data.studentId) };
  });
export const copyInfoToProfiles = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }) => {
    const list = await students(context.userId, data.classId);
    const { intoProfiles } = await import("./info.server");
    return {
      changed: await intoProfiles(
        context.userId,
        data.classId,
        list.map((s) => s.id),
      ),
    };
  });
/** A notice on the phones of those who have not finished. */
export const remindInfo = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }) => {
    const list = (await students(context.userId, data.classId)).filter(isHere);
    const { infoLeft } = await import("./info.server");
    const left =
      (await infoLeft(
        context.userId,
        data.classId,
        list.map((s) => s.id),
      )) ?? [];
    const { notify } = await import("@/lib/push/push.server");
    const r = await notify(
      context.userId,
      left.map((x) => x.id),
      {
        title: "Bổ sung thông tin cá nhân",
        body: "Thầy cô chủ nhiệm cần em nhập đủ thông tin. Bấm vào đây để nhập.",
        tag: "hr-info",
        tab: "info",
      },
    );
    return { asked: left.length, reached: r.reached };
  });

/** For the overview: money owed and information not in yet. */
export const careSummary = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }) => {
    const list = (await students(context.userId, data.classId)).filter(isHere);
    const ids = list.map((s) => s.id);
    const [{ readFees }, { infoLeft }, { owing }, { vnToday }] = await Promise.all([
      import("./fees.server"),
      import("./info.server"),
      import("./fees"),
      import("./periods"),
    ]);
    const [book, info] = await Promise.all([
      readFees(context.userId, data.classId),
      infoLeft(context.userId, data.classId, ids),
    ]);
    const o = owing(book, ids, vnToday());
    return {
      owing: o.length,
      late: o.filter((x) => x.late).length,
      left: o.reduce((n, x) => n + x.left, 0),
      info: info?.length ?? 0,
    };
  });

// ---------- the student ----------
const me = async (t: string) =>
  (await (await import("@/lib/exam/db.server")).sessionStudent(t)).student;
export const myInfo = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }) => (await import("./info.server")).myInfo(await me(data.token)));
export const saveMyInfo = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, values, photo }))
  .handler(async ({ data }) =>
    (await import("./info.server")).saveMyInfo(await me(data.token), data),
  );
