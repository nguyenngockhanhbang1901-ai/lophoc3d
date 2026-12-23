// What "Gọi tên" may lean on: each student's exam average and how often they spoke lately.
import { examDb } from "@/lib/exam/db.server";
import { loadPapers } from "@/lib/exam/insights.server";
import type { Hints } from "@/lib/slides/names";

/** about one term */
const LATELY = 120 * 86_400_000;

export async function callHints(
  ownerId: string,
  classId: string,
  now = Date.now(),
): Promise<Hints> {
  // also refuses a class that is not the teacher's
  const { papers } = await loadPapers(ownerId, { classId });
  const sums = new Map<string, { n: number; sum: number }>();
  for (const p of papers) {
    const s = sums.get(p.studentId) ?? { n: 0, sum: 0 };
    s.n++;
    s.sum += p.score;
    sums.set(p.studentId, s);
  }
  const spoke: Record<string, number> = {};
  for (let from = 0; ; from += 1000) {
    const { data, error } = await examDb()
      .from("hr_behavior_events")
      .select("student_id,kind,day")
      .eq("owner_id", ownerId)
      .eq("class_id", classId)
      .gte("day", new Date(now - LATELY).toISOString().slice(0, 10))
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error("Không đọc được số lần phát biểu");
    const rows = (data ?? []) as { student_id: string; kind: string }[];
    for (const e of rows)
      if (e.kind === "phat_bieu" || e.kind === "len_bang")
        spoke[e.student_id] = (spoke[e.student_id] ?? 0) + 1;
    if (rows.length < 1000) break;
  }
  return {
    means: Object.fromEntries([...sums].map(([id, s]) => [id, s.sum / s.n])),
    spoke,
  };
}
