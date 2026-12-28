// "Tự trừ điểm không làm bài": once a ticked homework (or an exam's "Sửa bài tập") closes, every
// student who did under half of it (nothing at all included) is listed. Nothing is taken off by
// itself: the teacher says for each one whether to (Tâm, 28/12/2026), and a yes writes one
// "Không làm bài tập" record in the personal gradebook (the book's own points for that item, −1
// unless the teacher changed it).
// Pure rules here; penalty.server.ts reads, writes and keeps the list (JSON in "app-data").
import { z } from "zod";

/** "low": did something, but under half; "none": nothing at all. */
export type PenaltyWhy = "low" | "none";
/** "done": taken off (a record exists); "ask": waits for the teacher; "no": the teacher said no. */
export type PenaltyStatus = "done" | "ask" | "no";

export const penaltyRowSchema = z.object({
  name: z.string(),
  done: z.number().int().min(0),
  total: z.number().int().min(0),
  why: z.enum(["low", "none"]),
  status: z.enum(["done", "ask", "no"]),
  /** the gradebook record made for it */
  eventId: z.string().uuid().nullable(),
  /** taken off without asking (the first version did so for under half); now always false */
  auto: z.boolean().default(false),
});
export type PenaltyRow = z.infer<typeof penaltyRowSchema>;

/**
 * The rules a list was made with. A list made with older rules is made again (the teacher's choices
 * kept). 2: in "Sửa bài", a student with no exam paper has no work either and is listed (28/12/2026).
 */
export const PENALTY_RULES = 2;

export const penaltyStateSchema = z.object({
  /** PENALTY_RULES when it was made; missing = 1 */
  v: z.number().int().optional(),
  /** the closing time it was worked out for: a later one (opened again and closed) means anew */
  closesAt: z.string(),
  checkedAt: z.string(),
  /** the gradebook day the records are written on (Việt Nam date the homework closed) */
  day: z.string(),
  /** the gradebook subject, null when the class has no personal gradebook yet */
  subject: z.string().nullable(),
  rows: z.record(z.string().uuid(), penaltyRowSchema),
});
export type PenaltyState = z.infer<typeof penaltyStateSchema>;

export const penaltyPicksSchema = z.object({
  picked: z.record(z.string().uuid(), z.boolean()).default({}),
});

/**
 * Why a student would lose points, or null when they did at least half or had nothing to do
 * ("Sửa bài" with every answer right). No exam paper (so nothing to correct) counts as no work.
 */
export function penaltyWhy(r: {
  done: number;
  total: number;
  nothing?: string | undefined;
}): PenaltyWhy | null {
  if (r.nothing === "no_exam") return "none";
  if (r.nothing || r.total <= 0) return null;
  if (r.done <= 0) return "none";
  if (r.done * 2 < r.total) return "low";
  return null;
}

export interface PenaltyInput {
  studentId: string;
  fullName: string;
  done: number;
  total: number;
  nothing?: string | undefined;
}

/** What has to happen to the gradebook: records to add, records to take away. */
export interface PenaltyPlan {
  rows: Record<string, PenaltyRow>;
  add: string[];
  remove: { studentId: string; eventId: string }[];
}

/**
 * The list for this closing, from the students' work and the list made before (if any). Everyone
 * under half waits for the teacher (unless taken off before). A record made before goes again when
 * the student now did at least half (the homework was opened again); the teacher's "no" stays.
 * `add` stays empty: points are taken off only on the teacher's word (decidePenalty).
 */
export function planPenalty(
  students: readonly PenaltyInput[],
  before: Readonly<Record<string, PenaltyRow>> = {},
): PenaltyPlan {
  const rows: Record<string, PenaltyRow> = {};
  const add: string[] = [];
  const remove: PenaltyPlan["remove"] = [];
  const seen = new Set<string>();
  for (const s of students) {
    seen.add(s.studentId);
    const had = before[s.studentId];
    const why = penaltyWhy(s);
    if (!why) {
      if (had?.status === "done" && had.eventId)
        remove.push({ studentId: s.studentId, eventId: had.eventId });
      continue;
    }
    const base = { name: s.fullName, done: s.done, total: s.total, why };
    if (had?.status === "done") rows[s.studentId] = { ...had, ...base };
    else if (had?.status === "no") rows[s.studentId] = { ...had, ...base };
    else rows[s.studentId] = { ...base, status: "ask", eventId: null, auto: false };
  }
  // students no longer on the list (left the class, taken off the homework): their records go too
  for (const [id, had] of Object.entries(before))
    if (!seen.has(id) && had.status === "done" && had.eventId)
      remove.push({ studentId: id, eventId: had.eventId });
  return { rows, add, remove };
}

/** Is the list due: closed, and never worked out for this closing time with these rules? */
export function penaltyDue(
  closesAt: string,
  state: Pick<PenaltyState, "closesAt" | "v"> | null,
  now = Date.now(),
): boolean {
  const closes = new Date(closesAt).getTime();
  if (!(closes <= now)) return false;
  return !state || new Date(state.closesAt).getTime() < closes || (state.v ?? 1) < PENALTY_RULES;
}

/** The record's note in the gradebook history. */
export function penaltyNote(title: string, row: Pick<PenaltyRow, "done" | "total">): string {
  const t = title.length > 120 ? `${title.slice(0, 119)}…` : title;
  return row.total
    ? `BTVN “${t}”: làm ${row.done}/${row.total} câu`
    : `BTVN “${t}”: không có bài làm`;
}

export function penaltyCounts(state: PenaltyState | null): {
  done: number;
  ask: number;
  no: number;
} {
  const c = { done: 0, ask: 0, no: 0 };
  for (const r of Object.values(state?.rows ?? {})) c[r.status] += 1;
  return c;
}
