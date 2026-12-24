// "Sơ đồ chỗ ngồi" (any class of the teacher): the plan, today's roll call and what was recorded
// in class today, in one read; and roll call for one student at a time.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import type { BehaviorKind, BonusItem, BonusRule } from "@/lib/gradebook/scores";
import type { AbsenceKind, Session } from "./attendance";
import { isActive, type Gender, type StudentStatus } from "./profiles";
import { emptyPlan, fitPlan, parseSeat, seatPlanSchema, type SeatPlan } from "./seating";

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const session = z.enum(["ca_ngay", "sang", "chieu"]);

export interface SeatingData {
  students: { id: string; fullName: string; gender: Gender | null }[];
  plan: SeatPlan;
  /** a plan was saved before */
  saved: boolean;
  unseated: string[];
  twoSessions: boolean;
  absences: { studentId: string; session: Session; kind: AbsenceKind }[];
  taken: Session[];
  /** gradebooks of the class this day falls in: what can be recorded, and today's records */
  subjects: {
    subject: string;
    items: BonusItem[];
    events: { id: string; studentId: string; kind: BehaviorKind }[];
  }[];
}

const db = async () => (await import("@/lib/exam/db.server")).examDb();
async function owned(userId: string, classId: string) {
  await (await import("@/lib/exam/db.server")).ownedClass(userId, classId);
}
const file = (owner: string, classId: string) => `${owner}/seating/${classId}.json`;

export const seatingData = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid, day }))
  .handler(async ({ data, context }): Promise<SeatingData> => {
    await owned(context.userId, data.classId);
    const d = await db();
    const { readKept } = await import("@/lib/kept/kept.server");
    const [students, settings, absences, taken, books, events, kept] = await Promise.all([
      d.from("exam_students").select("id,full_name").eq("class_id", data.classId),
      d.from("hr_class_settings").select("two_sessions").eq("class_id", data.classId).maybeSingle(),
      d
        .from("hr_absences")
        .select("student_id,session,kind")
        .eq("class_id", data.classId)
        .eq("day", data.day),
      d
        .from("hr_attendance_days")
        .select("session")
        .eq("class_id", data.classId)
        .eq("day", data.day),
      d
        .from("gb_books")
        .select("subject,semester,school_year,bonus_rule")
        .eq("class_id", data.classId)
        .eq("owner_id", context.userId),
      d
        .from("hr_behavior_events")
        .select("id,student_id,kind,subject")
        .eq("class_id", data.classId)
        .eq("day", data.day)
        .order("created_at"),
      readKept(file(context.userId, data.classId)),
    ]);
    if (students.error || absences.error || taken.error || books.error || events.error)
      throw new Error("Chưa tải được lớp, hãy thử lại");
    const rows = (students.data ?? []) as { id: string; full_name: string }[];
    const { data: profiles } = rows.length
      ? await d
          .from("hr_student_profiles")
          .select("student_id,gender,status")
          .in(
            "student_id",
            rows.map((r) => r.id),
          )
      : { data: [] };
    const by = new Map(
      (
        (profiles ?? []) as {
          student_id: string;
          gender: Gender | null;
          status: StudentStatus;
        }[]
      ).map((p) => [p.student_id, p]),
    );
    const { byGivenName } = await import("@/lib/exam/accounts");
    const here = rows
      .filter((r) => isActive(by.get(r.id)?.status ?? "dang_hoc"))
      .map((r) => ({ id: r.id, fullName: r.full_name, gender: by.get(r.id)?.gender ?? null }))
      .sort(byGivenName);
    const old = seatPlanSchema.safeParse(kept);
    const fitted = fitPlan(
      old.success ? old.data : emptyPlan(here.length),
      here.map((s) => s.id),
    );
    const { bookItems } = await import("@/lib/gradebook/scores");
    const { termRange } = await import("@/lib/gradebook/subscores.server");
    const subjects: SeatingData["subjects"] = [];
    for (const b of (books.data ?? []) as {
      subject: string;
      semester: 1 | 2;
      school_year: string;
      bonus_rule: BonusRule | null;
    }[]) {
      const t = await termRange(data.classId, b.school_year, b.semester);
      if (data.day < t.from || data.day > t.to || subjects.some((s) => s.subject === b.subject))
        continue;
      subjects.push({
        subject: b.subject,
        items: bookItems(b.bonus_rule),
        events: (
          (events.data ?? []) as {
            id: string;
            student_id: string;
            kind: BehaviorKind;
            subject: string;
          }[]
        )
          .filter((e) => e.subject === b.subject)
          .map((e) => ({ id: e.id, studentId: e.student_id, kind: e.kind })),
      });
    }
    return {
      students: here,
      plan: fitted.plan,
      saved: old.success,
      unseated: fitted.unseated,
      twoSessions: !!(settings.data as { two_sessions?: boolean } | null)?.two_sessions,
      absences: (
        (absences.data ?? []) as { student_id: string; session: Session; kind: AbsenceKind }[]
      ).map((a) => ({ studentId: a.student_id, session: a.session, kind: a.kind })),
      taken: ((taken.data ?? []) as { session: Session }[]).map((t) => t.session),
      subjects,
    };
  });

export const saveSeating = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      plan: seatPlanSchema,
      /** also write "Tổ" and "Chỗ ngồi" on the students' profiles */
      toProfiles: z.boolean(),
    }),
  )
  .handler(async ({ data, context }) => {
    await owned(context.userId, data.classId);
    const { studentsInClass } = await import("@/lib/exam/db.server");
    const ids = await studentsInClass(data.classId, Object.values(data.plan.seats));
    const { plan } = fitPlan(data.plan, ids);
    const { writeKept } = await import("@/lib/kept/kept.server");
    await writeKept(file(context.userId, data.classId), plan);
    if (data.toProfiles && Object.keys(plan.seats).length) {
      const { error } = await (await db()).from("hr_student_profiles").upsert(
        Object.entries(plan.seats).map(([k, student_id]) => {
          const s = parseSeat(k);
          return {
            student_id,
            owner_id: context.userId,
            group_name: `Tổ ${s.group + 1}`,
            seat: `Bàn ${s.row + 1}`,
            updated_at: new Date().toISOString(),
          };
        }),
      );
      if (error) throw new Error("Đã lưu sơ đồ, nhưng chưa ghi được vào hồ sơ học sinh");
    }
    return { ok: true };
  });

export const saveGenders = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      list: z.array(z.object({ id: uuid, gender: z.enum(["nam", "nu"]) })).max(200),
    }),
  )
  .handler(async ({ data, context }) => {
    await owned(context.userId, data.classId);
    const { studentsInClass } = await import("@/lib/exam/db.server");
    const here = new Set(
      await studentsInClass(
        data.classId,
        data.list.map((x) => x.id),
      ),
    );
    const rows = data.list.filter((x) => here.has(x.id));
    if (!rows.length) return { ok: true };
    const { error } = await (await db()).from("hr_student_profiles").upsert(
      rows.map((x) => ({
        student_id: x.id,
        owner_id: context.userId,
        gender: x.gender,
        updated_at: new Date().toISOString(),
      })),
    );
    if (error) throw new Error("Không lưu được giới tính");
    return { ok: true };
  });

/**
 * Roll call from the seat plan. `studentId` null: everyone who is not marked is present (the
 * session counts as taken). Marking someone also takes the session, as on the Điểm danh page.
 */
export const markSeat = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid,
      day,
      session,
      studentId: uuid.nullable(),
      kind: z.enum(["co_phep", "khong_phep", "di_muon"]).nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    await owned(context.userId, data.classId);
    const d = await db();
    if (data.studentId) {
      const { studentsInClass } = await import("@/lib/exam/db.server");
      if (!(await studentsInClass(data.classId, [data.studentId])).length)
        throw new Error("Học sinh không thuộc lớp này");
      // changing P to K keeps the reason typed on the Điểm danh page
      const { data: had } = await d
        .from("hr_absences")
        .select("reason")
        .eq("class_id", data.classId)
        .eq("student_id", data.studentId)
        .eq("day", data.day)
        .eq("session", data.session)
        .maybeSingle();
      const del = await d
        .from("hr_absences")
        .delete()
        .eq("class_id", data.classId)
        .eq("student_id", data.studentId)
        .eq("day", data.day)
        .eq("session", data.session);
      if (del.error) throw new Error("Không lưu được điểm danh");
      if (data.kind) {
        const ins = await d.from("hr_absences").insert({
          class_id: data.classId,
          student_id: data.studentId,
          owner_id: context.userId,
          day: data.day,
          session: data.session,
          kind: data.kind,
          reason: (had as { reason?: string } | null)?.reason ?? "",
        });
        if (ins.error) throw new Error("Không lưu được điểm danh");
      }
    }
    const mark = await d.from("hr_attendance_days").upsert({
      class_id: data.classId,
      owner_id: context.userId,
      day: data.day,
      session: data.session,
      taken_at: new Date().toISOString(),
    });
    if (mark.error) throw new Error("Không lưu được điểm danh");
    return { ok: true };
  });
