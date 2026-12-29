// Assignments and attempts: settings the teacher chooses, the open/close window on the server
// clock, what a student may see of a question, answer shapes, and scoring a finished attempt.
import { z } from "zod";
import { TF_SHARES_THPT, scoreShare, statementShare, type StudentAnswer } from "./grading";
import type { DrawnItem } from "./matrix";
import type { QuestionBody, QuestionKind, QuestionMedia } from "./questions";
import { optionMediaOf } from "./questions";
import { stationSettingsSchema } from "./station";

/**
 * One range of "điểm cộng / trừ": counted scores from `from` up to `to` (that score included) or
 * below `under`, or without an end, earn `points` (below 0: taken off). Scores in no range change
 * nothing. Ranges saved before `to`/`under` existed have only `from`: the highest one reached counts.
 */
export const bonusTierSchema = z
  .object({
    from: z.number().min(0).max(100),
    to: z.number().min(0).max(100).optional(),
    under: z.number().min(0).max(100).optional(),
    points: z.number().min(-10).max(10),
  })
  .refine(
    (t) => (t.to === undefined || t.to >= t.from) && (t.under === undefined || t.under > t.from),
    {
      message: "Khoảng điểm phải từ nhỏ đến lớn",
    },
  );
export type BonusTier = z.infer<typeof bonusTierSchema>;
export const bonusTiersSchema = z
  .array(bonusTierSchema)
  .min(1)
  .max(10)
  .refine((t) => new Set(t.map((x) => x.from)).size === t.length, {
    message: "Hai mức điểm không được trùng nhau",
  });

export const assignmentSettingsSchema = z.object({
  /** violations (leaving full screen, switching tab) before the paper is collected */
  maxWarnings: z.number().int().min(1).max(50).default(3),
  /**
   * Thi trên giấy: each student gets a printed exam (exam_paper_sheets) and the teacher scans the
   * answer cards; the assignment never opens online and students see a paper only once scanned.
   */
  paper: z.boolean().default(false),
  /**
   * A paper exam with a written part (essay.ts): `points` of the scale are its own, the rest is
   * the answer card's. Marked from photos, counted once the teacher approved it.
   */
  essay: z
    .object({ points: z.number().min(0.25).max(99) })
    .nullable()
    .default(null),
  /**
   * "Kiểm tra không cần mạng": the whole paper is on the student's device (locked until it opens),
   * runs there with the same rules, and answers are sent whenever there is a connection. Shown to
   * the teacher only: studentSettings() takes it out of everything a student's screen receives.
   */
  offline: z.boolean().default(false),
  devices: z.enum(["any", "computer", "phone"]).default("any"),
  /** paper_then_key: the paper at once, the key once the assignment is closed.
   * paper: the student sees their own paper again, never the key or which answers were right */
  review: z.enum(["none", "paper", "paper_then_key", "after_close", "immediate"]).default("none"),
  /** Thi trên giấy: what a student sees once the paper is marked (paperResult); not `review` */
  result: z.enum(["off", "marks", "key"]).optional(),
  scale: z.number().min(1).max(100).default(10),
  scoreRule: z.enum(["latest", "highest", "first"]).default("latest"),
  antiCopy: z.enum(["normal", "high"]).default("normal"),
  autoRetakes: z.number().int().min(0).max(10).default(2),
  /** "Chạy trạm": a fixed time for each question / đúng-sai statement, moving on by itself */
  station: stationSettingsSchema.default({}),
  /**
   * Papers cancelled because the connection was lost are still graded on the answers saved.
   * keep: their score may count (the student gets the higher of it and their other papers);
   * drop: they never count. picks: the teacher's choice for single papers (attempt id → count?).
   */
  cancelledScore: z
    .object({
      mode: z.enum(["keep", "drop"]).default("keep"),
      picks: z.record(z.string(), z.boolean()).default({}),
    })
    .default({}),
  network: z
    .object({
      shortMinutes: z.number().min(0.25).max(60).default(3),
      longMinutes: z.number().min(0.25).max(120).default(5),
      freeDrops: z.number().int().min(0).max(50).default(3),
      uncountedDrops: z.number().int().min(0).max(50).default(5),
    })
    .default({}),
  editRule: z
    .object({
      enabled: z.boolean().default(true),
      fastShare: z.number().min(0).max(1).default(0.2),
      fastLimit: z.number().min(0).max(1).default(0.5),
      slowLimit: z.number().min(0).max(1).default(0.6),
    })
    .default({}),
  /**
   * Only these students of the class get the exam (online: only they see it; paper: only they
   * get a printed exam); null = the whole class. A teacher's pick across several classes is
   * saved as one assignment per class, each with its own students and its own "Lấy điểm".
   */
  students: z.array(z.string().uuid()).min(1).max(200).nullable().default(null),
  /** "Lấy điểm": counted scores are copied to this column of the teacher's own gradebook */
  gradebook: z
    .object({
      bookId: z.string().uuid(),
      column: z.string().regex(/^[a-z0-9_]{1,20}$/),
      /** a cell that already had a mark: replace it, keep the higher, or average the two */
      mode: z.enum(["replace", "max", "avg"]).default("replace"),
      /** a TX column with sub-scores: the sub-score slot (1.1 = 0) this exam writes to; the
       * online table of a split column ("Điểm kiểm tra online", O1, O2…) is slots 30–59 */
      slot: z.number().int().min(0).max(59).nullable().default(null),
      /** the column's marks when "Lấy điểm" was turned on (student id → mark), for max/avg */
      base: z.record(z.string(), z.number().min(0).max(10)).default({}),
    })
    .nullable()
    .default(null),
  /** instead of a mark: the counted score adds to or takes off the gradebook's bonus */
  bonus: z.object({ bookId: z.string().uuid(), tiers: bonusTiersSchema }).nullable().default(null),
});
export type AssignmentSettings = z.infer<typeof assignmentSettingsSchema>;
export const DEFAULT_SETTINGS: AssignmentSettings = assignmentSettingsSchema.parse({});

/** The settings a student's screen may know. */
export function studentSettings(settings: AssignmentSettings): AssignmentSettings {
  return { ...settings, offline: false };
}

export function readSettings(value: unknown): AssignmentSettings {
  const parsed = assignmentSettingsSchema.safeParse(value ?? {});
  if (parsed.success) return parsed.data;
  // one unreadable setting must never wipe the others (a "Lấy điểm" link once did: anti-copy,
  // review, score rule… all fell back to the defaults): keep every field that still reads
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(assignmentSettingsSchema.shape)) {
    const one = (field as z.ZodTypeAny).safeParse(raw[key]);
    out[key] = one.success ? one.data : DEFAULT_SETTINGS[key as keyof AssignmentSettings];
  }
  return out as AssignmentSettings;
}

/** Whether a student of the assignment's class is given this assignment. */
export function assignedTo(settings: AssignmentSettings, studentId: string): boolean {
  return !settings.students || settings.students.includes(studentId);
}

/** The students of the class given this assignment (all of them without a pick). */
export function assignedStudents<T extends { id: string }>(
  settings: AssignmentSettings,
  students: readonly T[],
): T[] {
  return settings.students
    ? students.filter((s) => settings.students!.includes(s.id))
    : [...students];
}

export type WindowState = "scheduled" | "open" | "closed";

export function windowState(opensAt: string, closesAt: string, now: number): WindowState {
  if (now < new Date(opensAt).getTime()) return "scheduled";
  if (now >= new Date(closesAt).getTime()) return "closed";
  return "open";
}

export const WINDOW_LABEL: Record<WindowState, string> = {
  scheduled: "Đã hẹn",
  open: "Đang mở",
  closed: "Đã đóng",
};

export type AttemptStatus =
  "in_progress" | "submitted" | "timeout" | "violation" | "cancelled_network" | "cancelled_edit";
export const ATTEMPT_LABEL: Record<AttemptStatus, string> = {
  in_progress: "Đang làm",
  submitted: "Đã nộp bài",
  timeout: "Hết giờ, máy tự nộp",
  violation: "Thu bài do vi phạm",
  cancelled_network: "Hủy do mất mạng",
  cancelled_edit: "Hủy do sửa đáp án",
};

// ---------- what the student sees ----------

export type StudentQuestion =
  | {
      kind: "mcq";
      stem: string;
      media: QuestionMedia | null;
      options: string[];
      /** picture of each option, in the student's order */
      optionMedia?: (QuestionMedia | null)[];
    }
  | {
      kind: "tf";
      stem: string;
      media: QuestionMedia | null;
      statements: string[];
      optionMedia?: (QuestionMedia | null)[];
    }
  | { kind: "short"; stem: string; media: QuestionMedia | null };

/** The question without anything that reveals the answer; options in this student's order. */
export function studentQuestion(
  body: QuestionBody,
  item: Pick<DrawnItem, "optionOrder" | "statementOrder">,
): StudentQuestion {
  const d = body.data;
  if (d.kind === "mcq") {
    const order = item.optionOrder ?? [0, 1, 2, 3];
    return {
      kind: "mcq",
      stem: body.stem,
      media: body.media,
      options: order.map((i) => d.options[i] ?? ""),
      ...(body.optionMedia ? { optionMedia: optionMediaOf(body, order) } : {}),
    };
  }
  if (d.kind === "tf") {
    const order = item.statementOrder ?? [0, 1, 2, 3];
    return {
      kind: "tf",
      stem: body.stem,
      media: body.media,
      statements: order.map((i) => d.statements[i] ?? ""),
      ...(body.optionMedia ? { optionMedia: optionMediaOf(body, order) } : {}),
    };
  }
  return { kind: "short", stem: body.stem, media: body.media };
}

export const studentAnswerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("mcq"), choice: z.number().int().min(0).max(3).nullable() }),
  z.object({ kind: z.literal("tf"), choices: z.array(z.boolean().nullable()).length(4) }),
  z.object({ kind: z.literal("short"), text: z.string().max(50) }),
]);

/** "Done" for moving on: a choice, all four Đúng/Sai, or a confirmed short answer. */
/**
 * How many questions past the one the student has reached the exam screen may fetch ahead
 * (shown locked until the student gets there), so the next question appears at once.
 */
export const PREFETCH_AHEAD = 1;

/** May the exam screen fetch question index, with reachedIndex questions opened so far? */
export function questionFetchable(index: number, reachedIndex: number, total: number): boolean {
  return index >= 0 && index < total && index <= reachedIndex + PREFETCH_AHEAD;
}

export function answerComplete(a: StudentAnswer | null | undefined): boolean {
  if (!a) return false;
  if (a.kind === "mcq") return a.choice !== null;
  if (a.kind === "tf") return a.choices.length === 4 && a.choices.every((c) => c !== null);
  return a.text.trim().length > 0;
}

export function sameAnswer(
  a: StudentAnswer | null | undefined,
  b: StudentAnswer | null | undefined,
): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

// ---------- scoring ----------

export interface ItemResult {
  share: number;
  points: number;
  earned: number;
}

export interface AttemptScore {
  /** on the assignment's scale, rounded to 2 decimals */
  score: number;
  /** questions fully right */
  correctCount: number;
  results: ItemResult[];
}

/**
 * The student's answer in the stored question's own order: shuffled options and statements
 * are put back where the question has them.
 */
export function toOriginalAnswer(
  item: Pick<DrawnItem, "optionOrder" | "statementOrder">,
  answer: StudentAnswer | null,
): StudentAnswer | null {
  if (answer?.kind === "mcq" && answer.choice !== null && item.optionOrder)
    return { kind: "mcq", choice: item.optionOrder[answer.choice] ?? null };
  if (answer?.kind === "tf" && item.statementOrder) {
    // the student answered statements in their shown order: put each back in its place
    const choices: (boolean | null)[] = [null, null, null, null];
    item.statementOrder.forEach((original, shown) => {
      choices[original] = answer.choices[shown] ?? null;
    });
    return { kind: "tf", choices };
  }
  return answer;
}

/**
 * Score of an attempt. Questions are graded against the stored question with the student's
 * option order undone; points are scaled so the full matrix equals the assignment scale.
 */
export function scoreAttempt(
  items: Pick<DrawnItem, "points" | "optionOrder" | "statementOrder" | "statementPoints">[],
  bodies: (QuestionBody | null)[],
  answers: (StudentAnswer | null)[],
  scale: number,
): AttemptScore {
  const results = items.map((item, i) => {
    const body = bodies[i];
    const answer = toOriginalAnswer(item, answers[i] ?? null);
    const share = !body
      ? 0
      : body.data.kind === "tf" && item.statementPoints
        ? statementShare(body.data, answer, item.statementPoints)
        : scoreShare(body.data, answer, TF_SHARES_THPT);
    return { share, points: item.points, earned: share * item.points };
  });
  const total = items.reduce((s, it) => s + it.points, 0);
  const earned = results.reduce((s, r) => s + r.earned, 0);
  // Every right answer is worth its share of the scale; rounded to hundredths at the end only
  // (the tiny nudge keeps 9,125 from showing as 9,12 because of floating point).
  const raw = total > 0 ? (earned / total) * scale : 0;
  const score = Math.round((raw + 1e-9) * 100) / 100;
  return { score, correctCount: results.filter((r) => r.share >= 1).length, results };
}

/** Which attempt's score goes into the class table. */
export function chosenScore<
  T extends { score: number | null; attempt_no: number; counts: boolean },
>(attempts: T[], rule: AssignmentSettings["scoreRule"]): T | null {
  const graded = attempts.filter((a) => a.score !== null && a.counts);
  if (!graded.length) return null;
  if (rule === "highest") return graded.reduce((a, b) => ((b.score ?? 0) > (a.score ?? 0) ? b : a));
  if (rule === "first") return graded.reduce((a, b) => (b.attempt_no < a.attempt_no ? b : a));
  return graded.reduce((a, b) => (b.attempt_no > a.attempt_no ? b : a));
}

/** Whether a paper cancelled for a lost connection may count (the teacher's pick, else the rule). */
export function cancelledCounts(
  settings: Pick<AssignmentSettings, "cancelledScore">,
  attemptId: string,
): boolean {
  const pick = settings.cancelledScore.picks[attemptId];
  return pick ?? settings.cancelledScore.mode === "keep";
}

/**
 * How many of the students given an exam have handed it in, how many have opened it. A paper that
 * was cancelled is handed in only when its score counts. Who has left the class is not counted.
 */
export function examCounts(
  settings: AssignmentSettings,
  students: readonly string[],
  attempts: readonly { id: string; student_id: string; status: AttemptStatus }[],
) {
  const own = new Set(students);
  const mine = attempts.filter((a) => own.has(a.student_id));
  const handed = mine.filter(
    (a) =>
      ["submitted", "timeout", "violation"].includes(a.status) ||
      (a.status === "cancelled_network" && cancelledCounts(settings, a.id)),
  );
  const people = (list: typeof mine) => new Set(list.map((a) => a.student_id)).size;
  return {
    studentCount: own.size,
    startedCount: people(mine),
    finishedCount: people(handed),
    /** taking it right now */
    workingCount: people(mine.filter((a) => a.status === "in_progress")),
  };
}

/**
 * The paper whose score counts for a student. The score rule picks among papers handed in or
 * collected (submitted, timeout, violation); a paper cancelled because the connection was lost
 * keeps the score of the answers it saved, and when the teacher lets it count the student gets
 * the higher of the two (a lost connection must never cost the student marks). Papers cancelled
 * for changing answers never count.
 */
export function countedAttempt<
  T extends {
    id: string;
    status: AttemptStatus;
    score: number | null;
    attempt_no: number;
    counts: boolean;
  },
>(attempts: T[], settings: Pick<AssignmentSettings, "scoreRule" | "cancelledScore">): T | null {
  const normal = attempts.filter(
    (a) => a.status === "submitted" || a.status === "timeout" || a.status === "violation",
  );
  let best = chosenScore(normal, settings.scoreRule);
  for (const a of attempts) {
    if (a.status !== "cancelled_network" || a.score === null || !cancelledCounts(settings, a.id))
      continue;
    if (!best || best.score === null || a.score > best.score) best = a;
  }
  return best;
}

export function kindNumbering(kinds: QuestionKind[]): number[] {
  // "Câu 1, 2, … " restarts for each part, like the national exam paper
  const seen: Record<string, number> = {};
  return kinds.map((k) => (seen[k] = (seen[k] ?? 0) + 1));
}

/**
 * Items with the points the assignment gives them now: the teacher may change a question's
 * points (or a đúng/sai question's per-statement points) after papers were handed in.
 */
export function withSlotPoints<T extends Pick<DrawnItem, "slot" | "points" | "statementPoints">>(
  items: T[],
  slots: unknown,
): T[] {
  if (!Array.isArray(slots)) return items;
  return items.map((it) => {
    const slot = slots[it.slot] as
      { points?: unknown; statementPoints?: unknown; kind?: unknown } | undefined;
    if (!slot || typeof slot.points !== "number") return it;
    const { statementPoints: _old, ...rest } = it;
    const sp =
      Array.isArray(slot.statementPoints) && slot.statementPoints.length === 4
        ? (slot.statementPoints as number[])
        : null;
    return { ...rest, points: slot.points, ...(sp ? { statementPoints: sp } : {}) } as T;
  });
}

/**
 * Where a range ends (not included). "Đến 4,9" is meant in tenths: 4,93 is still in it and only
 * 5 is out, so no score falls between "đến 4,9" and "từ 5".
 */
export function tierEnd(t: BonusTier): number {
  if (t.under !== undefined) return t.under;
  if (t.to === undefined) return Infinity;
  const tenths = Math.abs(t.to * 10 - Math.round(t.to * 10)) < 1e-6;
  return Math.round((t.to + (tenths ? 0.1 : 0.01)) * 100) / 100;
}

/** The points a score earns: those of its range (the highest one if several hold it), else 0. */
export function tierPoints(score: number, tiers: BonusTier[]): number {
  let best: BonusTier | null = null;
  for (const t of tiers)
    if (score + 1e-9 >= t.from && score < tierEnd(t) - 1e-9 && (!best || t.from > best.from))
      best = t;
  return best?.points ?? 0;
}

/**
 * Ranges saved as steps ("từ 5: +1, từ 0: −1") as ranges with an end, highest first; those that
 * change nothing are left out.
 */
export function closedTiers(tiers: BonusTier[]): BonusTier[] {
  const sorted = [...tiers].sort((a, b) => b.from - a.from);
  return sorted
    .map((t, i) => {
      const above = sorted[i - 1];
      return above && t.to === undefined && t.under === undefined ? { ...t, under: above.from } : t;
    })
    .filter((t) => t.points !== 0);
}

const comma = (x: number) => String(x).replace(".", ",");
function rangeText(t: BonusTier): string {
  if (t.under !== undefined)
    return t.from === 0
      ? `dưới ${comma(t.under)}`
      : `từ ${comma(t.from)} đến dưới ${comma(t.under)}`;
  return t.to !== undefined
    ? `từ ${comma(t.from)} đến ${comma(t.to)}`
    : `từ ${comma(t.from)} trở lên`;
}
const tierText = (t: BonusTier) =>
  `${rangeText(t)}: ${t.points > 0 ? "+" : "−"}${comma(Math.abs(t.points))}`;

/** The range a score falls in, in words ("" when in none). */
export function tierRange(score: number, tiers: BonusTier[]): string {
  const t = closedTiers(tiers).find((x) => score + 1e-9 >= x.from && score < tierEnd(x) - 1e-9);
  return t ? rangeText(t) : "";
}

/**
 * Ranges that look like a slip: a higher score that loses points where a lower one does not lose
 * as many ("từ 6 đến 6,9: −1,5" above "từ 5 đến 5,9: +1"). In words, or null.
 */
export function oddTiers(tiers: BonusTier[]): string | null {
  const list = closedTiers(tiers);
  for (const [i, high] of list.entries()) {
    if (high.points >= 0) continue;
    const low = list.slice(i + 1).find((t) => t.points > high.points);
    if (low) return `“${tierText(high)}” trong khi điểm thấp hơn “${tierText(low)}”`;
  }
  return null;
}

/** In words, highest first: "từ 9 đến 10: +2 · dưới 3,5: −2 · còn lại: giữ nguyên". */
export function tiersText(tiers: BonusTier[], scale = 10): string {
  const list = closedTiers(tiers);
  const parts = list.map(tierText);
  let covered = 0;
  for (const t of [...list].reverse()) if (t.from <= covered + 1e-9) covered = tierEnd(t);
  return [...parts, ...(covered > scale ? [] : ["còn lại: giữ nguyên"])].join(" · ");
}

/** A score on the assignment's scale as a gradebook mark out of 10, to hundredths. */
/**
 * The mark an exam writes to the gradebook. An exam out of 10 or less keeps its own score (an
 * exam out of 7 gives at most 7: the rest of the column comes from elsewhere, e.g. marks in
 * class); only an exam out of more than 10 (out of 20, 100…) is brought to 10.
 */
export function gradebookValue(score: number, scale: number): number {
  if (!(scale > 0)) return 0;
  const mark = scale > 10 ? (score / scale) * 10 : score;
  return Math.min(10, Math.max(0, Math.round((mark + 1e-9) * 100) / 100));
}

export type GradebookMode = "replace" | "max" | "avg";

/**
 * The mark written to the gradebook: the exam's mark, or combined with the mark the cell held
 * when "Lấy điểm" was turned on (never with a mark this assignment wrote itself, so repeated
 * hand-ins and regrades don't compound).
 */
export function mergeGradebook(
  mode: GradebookMode,
  before: number | undefined,
  exam: number,
): number {
  if (before === undefined || mode === "replace") return exam;
  if (mode === "max") return Math.max(before, exam);
  return Math.round(((before + exam) / 2 + 1e-9) * 100) / 100;
}
