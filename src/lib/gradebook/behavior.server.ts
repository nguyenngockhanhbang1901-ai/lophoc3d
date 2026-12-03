// Setting how many times a record kind was given to one student on one day (the number box next
// to each "Ghi nhận trong tiết" button): adds the missing records or removes the newest extra ones.
import { examDb } from "@/lib/exam/db.server";
import type { BehaviorKind } from "./scores";

export const MAX_PER_DAY = 50;

export async function setBehaviorCount(
  ownerId: string,
  input: {
    classId: string;
    studentId: string;
    kind: BehaviorKind;
    subject: string;
    day: string;
    count: number;
  },
): Promise<{ id: string; createdAt: string }[]> {
  const db = examDb();
  const read = async () => {
    const { data, error } = await db
      .from("hr_behavior_events")
      .select("id,owner_id,created_at")
      .eq("class_id", input.classId)
      .eq("student_id", input.studentId)
      .eq("kind", input.kind)
      .eq("subject", input.subject)
      .eq("day", input.day)
      .order("created_at");
    if (error) throw new Error("Không tải được ghi nhận");
    return (data ?? []) as { id: string; owner_id: string; created_at: string }[];
  };
  const rows = await read();
  const count = Math.max(0, Math.min(MAX_PER_DAY, Math.floor(input.count)));
  if (count > rows.length) {
    const add = Array.from({ length: count - rows.length }, () => ({
      class_id: input.classId,
      student_id: input.studentId,
      owner_id: ownerId,
      day: input.day,
      kind: input.kind,
      subject: input.subject,
      note: "",
    }));
    const { error } = await db.from("hr_behavior_events").insert(add);
    if (error) throw new Error("Không lưu được ghi nhận");
  } else if (count < rows.length) {
    // the newest ones go first; only this teacher's own records can be removed
    const extra = rows
      .filter((r) => r.owner_id === ownerId)
      .slice(-(rows.length - count))
      .map((r) => r.id);
    if (extra.length) {
      const { error } = await db
        .from("hr_behavior_events")
        .delete()
        .in("id", extra)
        .eq("owner_id", ownerId);
      if (error) throw new Error("Không xóa được ghi nhận");
    }
  }
  return (await read()).map((r) => ({ id: r.id, createdAt: r.created_at }));
}
