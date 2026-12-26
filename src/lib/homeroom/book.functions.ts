// Server functions of "Sổ chủ nhiệm".
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { bookSchema, MARK_OF, type HomeBook, type Known } from "./book";
import type { Level } from "./evaluation";

const uuid = z.string().uuid();
const bookId = z.string().regex(/^[a-z0-9-]{3,40}$/i);

export const getBooks = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => (await import("./book.server")).listBooks(context.userId));

export const getBook = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: bookId }))
  .handler(async ({ data, context }): Promise<HomeBook> => {
    const b = await (await import("./book.server")).readBook(context.userId, data.id);
    if (!b) throw new Error("Không tìm thấy sổ này");
    return b;
  });

export const saveBook = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ book: bookSchema, force: z.boolean().default(false) }))
  .handler(async ({ data, context }) => {
    bookId.parse(data.book.id);
    if (data.book.classId) {
      const { ownedClass } = await import("@/lib/exam/db.server");
      await ownedClass(context.userId, data.book.classId);
    }
    return (await import("./book.server")).saveBook(context.userId, data.book, data.force);
  });

export const deleteBook = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: bookId }))
  .handler(async ({ data, context }) => {
    await (await import("./book.server")).dropBook(context.userId, data.id);
    return { ok: true };
  });

/** What the site knows about the students of a class, for the teacher to go through. */
export const bookKnown = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }): Promise<Known[]> => {
    const { examDb, ownedClass } = await import("@/lib/exam/db.server");
    await ownedClass(context.userId, data.classId);
    const db = examDb();
    const st = await db
      .from("exam_students")
      .select("id,full_name,birth_date")
      .eq("class_id", data.classId);
    if (st.error) throw new Error("Không đọc được danh sách học sinh");
    const students = (st.data ?? []) as {
      id: string;
      full_name: string;
      birth_date: string | null;
    }[];
    const ids = students.map((s) => s.id);
    if (!ids.length) return [];
    const { readAnswers } = await import("./info.server");
    const [profiles, guardians, evals, answers] = await Promise.all([
      db
        .from("hr_student_profiles")
        .select(
          "student_id,gender,ethnicity,permanent_address,current_address,class_role,group_name,status",
        )
        .in("student_id", ids),
      db
        .from("hr_guardians")
        .select("student_id,phone,is_primary,position")
        .in("student_id", ids)
        .order("position"),
      db
        .from("hr_evaluations")
        .select("student_id,term,study_level,conduct_level")
        .eq("class_id", data.classId),
      readAnswers(context.userId, data.classId, ids),
    ]);
    if (profiles.error || guardians.error || evals.error)
      throw new Error("Không đọc được hồ sơ học sinh");
    const p = new Map(
      ((profiles.data ?? []) as Record<string, string | null>[]).map((r) => [r["student_id"]!, r]),
    );
    const phones = new Map<string, string>();
    for (const g of (guardians.data ?? []) as {
      student_id: string;
      phone: string;
      is_primary: boolean;
    }[])
      if (g.phone && (g.is_primary || !phones.has(g.student_id))) phones.set(g.student_id, g.phone);
    const marks = new Map<string, Known["marks"]>();
    for (const e of (evals.data ?? []) as {
      student_id: string;
      term: number;
      study_level: Level | null;
      conduct_level: Level | null;
    }[]) {
      if (e.term !== 1 && e.term !== 3) continue;
      const m = marks.get(e.student_id) ?? (["", "", "", ""] as Known["marks"]);
      const at = e.term === 1 ? 0 : 2;
      m[at] = e.conduct_level ? MARK_OF[e.conduct_level] : "";
      m[at + 1] = e.study_level ? MARK_OF[e.study_level] : "";
      marks.set(e.student_id, m);
    }
    const { byGivenName } = await import("@/lib/exam/accounts");
    return students
      .map((s) => ({ s, fullName: s.full_name }))
      .sort(byGivenName)
      .map(({ s }): Known => {
        const r = p.get(s.id);
        const a = answers.get(s.id)?.values ?? {};
        const gender = r?.["gender"] ?? { Nam: "nam", Nữ: "nu" }[a["gender"] ?? ""] ?? null;
        return {
          id: s.id,
          name: s.full_name,
          birthDate: s.birth_date,
          female: gender === null ? null : gender === "nu",
          ethnicity: r?.["ethnicity"] || a["ethnicity"] || "",
          address:
            r?.["permanent_address"] ||
            a["permanent"] ||
            r?.["current_address"] ||
            a["current"] ||
            "",
          phone:
            phones.get(s.id) || a["father_phone"] || a["mother_phone"] || a["guardian_phone"] || "",
          role: r?.["class_role"] ?? "",
          group: r?.["group_name"] ?? "",
          here: ["dang_hoc", "chuyen_den"].includes(r?.["status"] ?? "dang_hoc"),
          marks: marks.get(s.id) ?? ["", "", "", ""],
        };
      });
  });
