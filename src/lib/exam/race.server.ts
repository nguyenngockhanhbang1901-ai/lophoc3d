// The teacher's live ranking of one assignment, and handing an assignment out early.
import type { AttemptStatus } from "./assignment";
import { assignedStudents, readSettings, windowState } from "./assignment";
import { GRACE_MS, finishIfExpired } from "./attempt.server";
import { examDb } from "./db.server";
import { RACE_TOP, raceMode, standings, toLane, type RaceLane, type RaceMode } from "./exam-race";

export interface RaceBoard {
  mode: RaceMode;
  lanes: RaceLane[];
  classSize: number;
  working: number;
  finished: number;
  notStarted: number;
  state: "scheduled" | "open" | "closed";
  opensAt: string;
  closesAt: string;
  serverNow: string;
}

interface Row {
  id: string;
  student_id: string;
  attempt_no: number;
  status: AttemptStatus;
  started_at: string;
  deadline_at: string;
  reached_index: number;
  reached_at: string | null;
  completed_all_at: string | null;
  finished_at: string | null;
  correct_count: number | null;
}

/** How many questions a paper has: read once, not with every look (a paper is a large document). */
const lengths = new Map<string, number>();
async function lengthsOf(ids: string[]): Promise<void> {
  const unknown = ids.filter((id) => !lengths.has(id));
  if (!unknown.length) return;
  if (lengths.size > 5000) lengths.clear();
  const { data } = await examDb().from("exam_attempts").select("id,items").in("id", unknown);
  for (const r of (data ?? []) as { id: string; items: unknown[] }[])
    lengths.set(r.id, r.items.length);
}

const CANCELLED: AttemptStatus[] = ["cancelled_network", "cancelled_edit"];

export async function teacherRace(
  ownerId: string,
  assignmentId: string,
  now = Date.now(),
): Promise<RaceBoard> {
  const db = examDb();
  const { data: a } = await db
    .from("exam_assignments")
    .select("id,class_id,opens_at,closes_at,settings")
    .eq("id", assignmentId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!a) throw new Error("Không tìm thấy bài giao");
  const assignment = a as {
    id: string;
    class_id: string;
    opens_at: string;
    closes_at: string;
    settings: unknown;
  };
  const [{ data: students }, { data: rows }] = await Promise.all([
    db.from("exam_students").select("id,full_name").eq("class_id", assignment.class_id),
    db
      .from("exam_attempts")
      .select(
        "id,student_id,attempt_no,status,started_at,deadline_at,reached_index,reached_at,completed_all_at,finished_at,correct_count",
      )
      .eq("assignment_id", assignment.id),
  ]);
  const names = new Map(
    assignedStudents(
      readSettings(assignment.settings),
      (students ?? []) as { id: string; full_name: string }[],
    ).map((s) => [s.id, s.full_name]),
  );
  let attempts = (rows ?? []) as Row[];
  // papers past their time are collected here too, so the board never waits on them
  const expired = attempts.filter(
    (r) => r.status === "in_progress" && now > new Date(r.deadline_at).getTime() + GRACE_MS,
  );
  if (expired.length) {
    const done = await Promise.all(expired.map((r) => finishIfExpired(r.id)));
    const byId = new Map(done.filter(Boolean).map((r) => [r!.id, r as unknown as Row]));
    attempts = attempts.map((r) => byId.get(r.id) ?? r);
  }
  await lengthsOf(attempts.map((r) => r.id));
  // one lane per student: the paper being taken, else the latest one handed in
  const current = new Map<string, Row>();
  for (const r of attempts) {
    if (CANCELLED.includes(r.status) || !names.has(r.student_id)) continue;
    const had = current.get(r.student_id);
    if (
      !had ||
      (r.status === "in_progress" && had.status !== "in_progress") ||
      (had.status !== "in_progress" && r.attempt_no > had.attempt_no)
    )
      current.set(r.student_id, r);
  }
  const lanes = [...current.values()].map((r) =>
    toLane({
      studentId: r.student_id,
      fullName: names.get(r.student_id) ?? "",
      status: r.status,
      startedAt: r.started_at,
      done: r.reached_index,
      reachedAt: r.reached_at ?? null,
      completedAllAt: r.completed_all_at,
      finishedAt: r.finished_at,
      total: lengths.get(r.id) ?? 0,
      correct: r.correct_count,
    }),
  );
  const state = windowState(assignment.opens_at, assignment.closes_at, now);
  const classSize = names.size;
  const mode = raceMode(lanes, classSize, state === "closed");
  const working = lanes.filter((l) => l.status === "in_progress").length;
  const finished = lanes.filter((l) => l.finished).length;
  return {
    mode,
    lanes: standings(lanes, mode, RACE_TOP),
    classSize,
    working,
    finished,
    notStarted: Math.max(0, classSize - lanes.length),
    state,
    opensAt: assignment.opens_at,
    closesAt: assignment.closes_at,
    serverNow: new Date(now).toISOString(),
  };
}

/**
 * "Giao bài ngay": a scheduled assignment opens now for everyone instead of at its set time.
 * The closing time does not change.
 */
export async function openAssignmentNow(ownerId: string, assignmentId: string, now = Date.now()) {
  const db = examDb();
  const { data: a } = await db
    .from("exam_assignments")
    .select("id,opens_at,closes_at")
    .eq("id", assignmentId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!a) throw new Error("Không tìm thấy bài giao");
  const row = a as { id: string; opens_at: string; closes_at: string };
  if (new Date(row.closes_at).getTime() <= now) throw new Error("Bài đã quá giờ đóng");
  if (new Date(row.opens_at).getTime() <= now) return { opensAt: row.opens_at, changed: false };
  const at = new Date(now).toISOString();
  const { error } = await db
    .from("exam_assignments")
    .update({ opens_at: at, updated_at: at })
    .eq("id", row.id)
    .gt("opens_at", at);
  if (error) throw new Error("Không mở được bài");
  return { opensAt: at, changed: true };
}
