// "Tự trừ điểm không làm bài" on the server (rules in penalty.ts). The ticks are one file a teacher
// (hw-penalty.json), the list one file a homework (hw-penalty/<id>.json), both in "app-data", so no
// schema change. Points are taken off as "Không làm bài tập" records (hr_behavior_events) of the
// class's personal gradebook, which then works its bonus out again as for a tap in class.
import { examDb } from "@/lib/exam/db.server";
import { vnToday } from "@/lib/homeroom/periods";
import { claim, dropKept, namesKept, readKept, readMany, writeKept } from "@/lib/kept/kept.server";
import {
  PENALTY_RULES,
  penaltyDue,
  penaltyNote,
  penaltyPicksSchema,
  penaltyStateSchema,
  planPenalty,
  type PenaltyState,
} from "./penalty";

const KIND = "khong_lam_bai";
const LOCK_MS = 120_000;
const DAY = 86_400_000;

const picksFile = (o: string) => `${o}/hw-penalty.json`;
const folder = (o: string) => `${o}/hw-penalty`;
const stateFile = (o: string, id: string) => `${folder(o)}/${id}.json`;
const lockFile = (o: string, id: string) => `${o}/hw-penalty-lock/${id}.json`;

interface HwRef {
  id: string;
  class_id: string;
  title: string;
  closes_at: string;
}

async function readPicks(owner: string): Promise<Record<string, boolean>> {
  const v = penaltyPicksSchema.safeParse(await readKept(picksFile(owner)));
  return v.success ? v.data.picked : {};
}

export async function readPenalty(owner: string, id: string): Promise<PenaltyState | null> {
  const v = penaltyStateSchema.safeParse(await readKept(stateFile(owner, id)));
  return v.success ? v.data : null;
}

async function ownedHw(owner: string, id: string): Promise<HwRef> {
  const { data } = await examDb()
    .from("hw_assignments")
    .select("id,class_id,title,closes_at")
    .eq("id", id)
    .eq("owner_id", owner)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy bài tập");
  return data as HwRef;
}

/** Ticks one homework (or takes the tick off). The list made already, and its records, stay. */
export async function setPenaltyPick(owner: string, id: string, on: boolean): Promise<void> {
  await ownedHw(owner, id);
  const had = await readPicks(owner);
  const { [id]: _, ...others } = had;
  await writeKept(picksFile(owner), { picked: on ? { ...others, [id]: true } : others });
}

/** The subject of the class's personal gradebook (the one used last), null when it has none. */
async function bookSubject(owner: string, classId: string): Promise<string | null> {
  const { data } = await examDb()
    .from("gb_books")
    .select("subject,updated_at")
    .eq("owner_id", owner)
    .eq("class_id", classId)
    .order("updated_at", { ascending: false })
    .limit(1);
  return ((data ?? []) as { subject: string }[])[0]?.subject ?? null;
}

/** Works out again every book of that class and subject for these students. */
async function settle(owner: string, classId: string, subject: string, studentIds: string[]) {
  if (!studentIds.length) return;
  const { data } = await examDb()
    .from("gb_books")
    .select("id")
    .eq("owner_id", owner)
    .eq("class_id", classId)
    .eq("subject", subject);
  const { refreshBookById } = await import("@/lib/gradebook/subscores.server");
  for (const b of (data ?? []) as { id: string }[]) await refreshBookById(b.id, studentIds);
}

async function addRecord(
  owner: string,
  hw: HwRef,
  input: { id: string; studentId: string; subject: string; day: string; note: string },
): Promise<boolean> {
  const { error } = await examDb()
    .from("hr_behavior_events")
    .insert({
      id: input.id,
      class_id: hw.class_id,
      student_id: input.studentId,
      owner_id: owner,
      day: input.day,
      kind: KIND,
      subject: input.subject,
      note: input.note.slice(0, 200),
    });
  return !error;
}

async function removeRecord(owner: string, eventId: string): Promise<void> {
  await examDb().from("hr_behavior_events").delete().eq("id", eventId).eq("owner_id", owner);
}

/**
 * The list of a closed homework: made once for each closing time (again when it was opened and
 * closed later). Everyone under half waits for the teacher; records made before for students who
 * now did enough go again.
 */
export async function workOutPenalty(
  owner: string,
  id: string,
  now = Date.now(),
  known?: HwRef,
): Promise<PenaltyState | null> {
  const hw = known ?? (await ownedHw(owner, id));
  const first = await readPenalty(owner, id);
  if (!penaltyDue(hw.closes_at, first, now)) return first;
  if (!(await claim(lockFile(owner, id), now + LOCK_MS, now))) return first;
  try {
    // another call may have made it a moment ago
    const before = await readPenalty(owner, id);
    if (!penaltyDue(hw.closes_at, before, now)) return before;
    const { homeworkResults } = await import("./homework.server");
    const { rows: work } = await homeworkResults(owner, id);
    const subject = await bookSubject(owner, hw.class_id);
    const plan = planPenalty(work, before?.rows ?? {});
    const day = vnToday(new Date(hw.closes_at));
    for (const sid of plan.add)
      plan.rows[sid] = { ...plan.rows[sid]!, eventId: crypto.randomUUID() };
    const state: PenaltyState = {
      v: PENALTY_RULES,
      closesAt: hw.closes_at,
      checkedAt: new Date(now).toISOString(),
      day,
      subject,
      rows: plan.rows,
    };
    // written before the records: a call cut off half way never takes the points off twice
    await writeKept(stateFile(owner, id), state);
    for (const r of plan.remove) await removeRecord(owner, r.eventId);
    let failed = false;
    for (const sid of plan.add) {
      const row = plan.rows[sid]!;
      const ok = await addRecord(owner, hw, {
        id: row.eventId!,
        studentId: sid,
        subject: subject!,
        day,
        note: penaltyNote(hw.title, row),
      });
      if (!ok) {
        plan.rows[sid] = { ...row, status: "ask", eventId: null, auto: false };
        failed = true;
      }
    }
    if (failed) await writeKept(stateFile(owner, id), state);
    if (subject) await settle(owner, hw.class_id, subject, plan.add);
    const gone = plan.remove.map((r) => r.studentId);
    const goneSubject = before?.subject ?? subject;
    if (goneSubject && gone.length) await settle(owner, hw.class_id, goneSubject, gone);
    return state;
  } finally {
    await dropKept([lockFile(owner, id)]).catch(() => undefined);
  }
}

/** The teacher's word on some students of the list: take the points off, or not (given back). */
export async function decidePenalty(
  owner: string,
  id: string,
  studentIds: string[],
  take: boolean,
  now = Date.now(),
): Promise<PenaltyState> {
  const hw = await ownedHw(owner, id);
  if (!(await claim(lockFile(owner, id), now + LOCK_MS, now)))
    throw new Error("Danh sách đang được cập nhật, hãy thử lại sau ít giây");
  try {
    const state = await readPenalty(owner, id);
    if (!state) throw new Error("Bài này chưa có danh sách trừ điểm");
    const subject = state.subject ?? (await bookSubject(owner, hw.class_id));
    if (take && !subject)
      throw new Error(
        "Lớp này chưa có sổ điểm cá nhân nên chưa trừ được. Hãy tạo sổ điểm cho lớp trước.",
      );
    const touched: string[] = [];
    const given: string[] = [];
    for (const sid of studentIds) {
      const row = state.rows[sid];
      if (!row) continue;
      if (take && row.status !== "done") {
        const eventId = crypto.randomUUID();
        const ok = await addRecord(owner, hw, {
          id: eventId,
          studentId: sid,
          subject: subject!,
          day: state.day,
          note: penaltyNote(hw.title, row),
        });
        if (!ok) throw new Error("Không ghi được vào sổ điểm, hãy thử lại");
        state.rows[sid] = { ...row, status: "done", eventId, auto: false };
        touched.push(sid);
      } else if (!take && row.status === "done") {
        if (row.eventId) await removeRecord(owner, row.eventId);
        state.rows[sid] = { ...row, status: "no", eventId: null, auto: false };
        given.push(sid);
      } else if (!take && row.status === "ask") {
        state.rows[sid] = { ...row, status: "no" };
      }
    }
    const before = state.subject;
    state.subject = subject;
    await writeKept(stateFile(owner, id), state);
    if (subject) await settle(owner, hw.class_id, subject, touched);
    const givenSubject = before ?? subject;
    if (givenSubject) await settle(owner, hw.class_id, givenSubject, given);
    return state;
  } finally {
    await dropKept([lockFile(owner, id)]).catch(() => undefined);
  }
}

/** One homework for the teacher: ticked or not, and its list (made now if due). */
export async function penaltyOf(
  owner: string,
  id: string,
): Promise<{ picked: boolean; state: PenaltyState | null }> {
  const picked = !!(await readPicks(owner))[id];
  const state = picked ? await workOutPenalty(owner, id) : await readPenalty(owner, id);
  return { picked, state };
}

/** For the lists: the ticked homework and how many students each list holds, by what it says. */
export async function penaltyOverview(
  owner: string,
  now = Date.now(),
): Promise<{ picked: string[]; lists: Record<string, PenaltyState> }> {
  const picks = await readPicks(owner);
  const picked = Object.entries(picks).flatMap(([id, on]) => (on ? [id] : []));
  if (picked.length) {
    const { data } = await examDb()
      .from("hw_assignments")
      .select("id,class_id,title,closes_at")
      .eq("owner_id", owner)
      .in("id", picked)
      .lte("closes_at", new Date(now).toISOString());
    // a few at a time: the rest on the next look or the clock
    let left = 4;
    for (const hw of (data ?? []) as HwRef[]) {
      if (left <= 0) break;
      const had = await readPenalty(owner, hw.id).catch(() => null);
      if (!penaltyDue(hw.closes_at, had, now)) continue;
      left -= 1;
      await workOutPenalty(owner, hw.id, now, hw).catch((e: unknown) =>
        console.error("tru-diem", e),
      );
    }
  }
  const names = await namesKept(folder(owner));
  const ids = names.filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5));
  const read = await readMany(folder(owner), ids);
  const lists: Record<string, PenaltyState> = {};
  for (const [id, v] of read) {
    const s = penaltyStateSchema.safeParse(v);
    if (s.success) lists[id] = s.data;
  }
  return { picked, lists };
}

/** The clock's part (every two minutes): ticked homework closed in the last two weeks. */
export async function penaltyTick(now = Date.now()): Promise<number> {
  const { data } = await examDb()
    .from("hw_assignments")
    .select("id,owner_id,class_id,title,closes_at")
    .lte("closes_at", new Date(now).toISOString())
    .gte("closes_at", new Date(now - 14 * DAY).toISOString());
  const rows = (data ?? []) as (HwRef & { owner_id: string })[];
  let made = 0;
  const picksOf = new Map<string, Record<string, boolean>>();
  for (const hw of rows) {
    if (!picksOf.has(hw.owner_id))
      picksOf.set(hw.owner_id, await readPicks(hw.owner_id).catch(() => ({})));
    if (!picksOf.get(hw.owner_id)![hw.id]) continue;
    const had = await readPenalty(hw.owner_id, hw.id).catch(() => null);
    if (!penaltyDue(hw.closes_at, had, now)) continue;
    await workOutPenalty(hw.owner_id, hw.id, now, hw)
      .then(() => (made += 1))
      .catch((e: unknown) => console.error("tru-diem", e));
  }
  return made;
}
