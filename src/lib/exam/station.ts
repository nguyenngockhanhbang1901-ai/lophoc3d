// "Chạy trạm": every question (đúng/sai: every statement) has its own time. The clock runs from
// the moment the attempt starts; when a step's time is up the next step opens by itself and the
// earlier one can no longer be changed. Pure functions shared by the server (which decides) and
// the exam screen (which shows the clock), so both always agree on which step is open.
import { z } from "zod";
import type { StudentAnswer } from "./grading";
import type { QuestionKind } from "./questions";

export const STATION_MIN_SECONDS = 3;
export const STATION_MAX_SECONDS = 1200;
/** Answers sent just before a step closed may arrive this much later and still count. */
export const STATION_GRACE_MS = 1_500;

const seconds = z.number().int().min(STATION_MIN_SECONDS).max(STATION_MAX_SECONDS);

export const stationSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  /** default seconds for each 4-option question */
  mcq: seconds.default(30),
  /** default seconds for each statement a–d of a đúng/sai question */
  tf: seconds.default(30),
  /** default seconds for each short-answer question */
  short: seconds.default(60),
  /**
   * Times set question by question (key = the slot's position in the exam, "0", "1"…): one
   * number for a 4-option or short-answer question, four numbers (statements a–d in the
   * question's own order) for a đúng/sai question. A slot not listed takes the default.
   */
  perSlot: z.record(z.string(), z.union([seconds, z.array(seconds).length(4)])).default({}),
});
export type StationSettings = z.infer<typeof stationSettingsSchema>;

/** Seconds of each step of a slot: one for mcq/short, four (a–d, question's own order) for tf. */
export function slotSeconds(station: StationSettings, slot: number, kind: QuestionKind): number[] {
  const own = station.perSlot[String(slot)];
  if (kind === "tf") {
    if (Array.isArray(own)) return [...own];
    if (typeof own === "number") return [own, own, own, own];
    return [station.tf, station.tf, station.tf, station.tf];
  }
  if (typeof own === "number") return [own];
  if (Array.isArray(own)) return [own[0] ?? station[kind]];
  return [station[kind]];
}

/**
 * The seconds a drawn question keeps: đúng/sai statements in the order the student sees them
 * (statementOrder maps shown position → the question's own statement), so a teacher's time for
 * statement d follows statement d wherever the shuffle puts it.
 */
export function itemStationSeconds(
  station: StationSettings,
  item: { slot: number; kind: QuestionKind; statementOrder?: number[] | null },
): number[] {
  const own = slotSeconds(station, item.slot, item.kind);
  if (item.kind !== "tf" || !item.statementOrder) return own;
  return item.statementOrder.map((original) => own[original] ?? station.tf);
}

/** Exam total in seconds for slots (same for every student: a draw only reorders slots). */
export function stationTotalSeconds(
  station: StationSettings,
  slots: { kind: QuestionKind }[],
): number {
  return slots.reduce(
    (t, s, i) => t + slotSeconds(station, i, s.kind).reduce((a, b) => a + b, 0),
    0,
  );
}

export interface StationStep {
  /** question index in the student's order */
  index: number;
  /** đúng/sai statement shown at this position (0–3), or null for the whole question */
  statement: number | null;
  /** when the step opens / closes, in ms after the attempt started */
  startMs: number;
  endMs: number;
}

export interface StationItem {
  kind: QuestionKind;
  stationSeconds?: number[] | null;
  /** steps the student ended early ("Sang câu tiếp"): no grace after them */
  stationSkipped?: boolean[] | null;
}

/** Whether the attempt runs in station mode (its questions carry their own times). */
export function isStationAttempt(items: readonly StationItem[]): boolean {
  return items.length > 0 && items.every((i) => Array.isArray(i.stationSeconds));
}

/** Whole milliseconds: 57.325 * 1000 is a little over 57325, which held a skipped step open. */
const wholeMs = (seconds: number | undefined) => Math.round((seconds ?? 0) * 1000);

export function stationSteps(items: readonly StationItem[]): StationStep[] {
  const steps: StationStep[] = [];
  let t = 0;
  items.forEach((item, index) => {
    const secs = item.stationSeconds ?? [];
    if (item.kind === "tf")
      for (let s = 0; s < 4; s++) {
        const d = wholeMs(secs[s] ?? secs[0]);
        steps.push({ index, statement: s, startMs: t, endMs: t + d });
        t += d;
      }
    else {
      const d = wholeMs(secs[0]);
      steps.push({ index, statement: null, startMs: t, endMs: t + d });
      t += d;
    }
  });
  return steps;
}

export function stationTotalMs(items: readonly StationItem[]): number {
  const steps = stationSteps(items);
  return steps.length ? steps[steps.length - 1]!.endMs : 0;
}

export interface StationPosition {
  /** the step open now, or null once every step is over */
  step: StationStep | null;
  /** its number in the step list (steps.length when over) */
  stepNo: number;
  /** questions the student has reached: the open question counts as reached */
  reachedIndex: number;
  /** ms until the open step closes (0 when over) */
  leftMs: number;
  done: boolean;
}

export function stationPosition(
  items: readonly StationItem[],
  startedAt: number,
  now: number,
): StationPosition {
  const steps = stationSteps(items);
  const elapsed = Math.max(0, now - startedAt);
  const stepNo = steps.findIndex((s) => elapsed < s.endMs);
  if (stepNo < 0)
    return { step: null, stepNo: steps.length, reachedIndex: items.length, leftMs: 0, done: true };
  const step = steps[stepNo]!;
  return { step, stepNo, reachedIndex: step.index, leftMs: step.endMs - elapsed, done: false };
}

/**
 * The steps of question index that accept an answer now: the open one, and the one just
 * closed while its grace lasts (an answer tapped in the last moment is still on its way).
 */
export function openStatements(
  items: readonly StationItem[],
  startedAt: number,
  now: number,
  index: number,
): { question: boolean; statements: boolean[] } {
  const elapsed = now - startedAt;
  const statements = [false, false, false, false];
  let question = false;
  const skipped = items[index]?.stationSkipped ?? [];
  for (const s of stationSteps(items)) {
    if (s.index !== index) continue;
    const grace = skipped[s.statement ?? 0] ? 0 : STATION_GRACE_MS;
    if (elapsed >= s.startMs && elapsed < s.endMs + grace) {
      question = true;
      if (s.statement !== null) statements[s.statement] = true;
    }
  }
  return { question, statements };
}

/**
 * The answer kept for a station question: a 4-option or short answer only while its step is
 * open; a đúng/sai answer takes only the statements open now and keeps the stored choice of
 * every other statement (earlier ones are locked, later ones not open yet). Null = refused.
 */
export function stationAnswer(
  items: readonly StationItem[],
  startedAt: number,
  now: number,
  index: number,
  incoming: StudentAnswer,
  stored: StudentAnswer | null,
): StudentAnswer | null {
  const open = openStatements(items, startedAt, now, index);
  if (!open.question) return null;
  if (incoming.kind !== "tf") return incoming;
  const before = stored?.kind === "tf" ? stored.choices : [null, null, null, null];
  return {
    kind: "tf",
    choices: [0, 1, 2, 3].map((s) =>
      open.statements[s] ? (incoming.choices[s] ?? null) : (before[s] ?? null),
    ),
  };
}

export function formatSeconds(s: number): string {
  if (s < 60) return `${s} giây`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} phút ${r} giây` : `${m} phút`;
}

/**
 * "Sang câu tiếp": the open step ends now. Its time is cut to what was used, so every later
 * step starts at once with its full time and the closed step can no longer be changed.
 * Returns the new seconds of every question, or null when no step is open.
 */
export function skipStationStep(
  items: readonly StationItem[],
  startedAt: number,
  now: number,
): number[][] | null {
  const pos = stationPosition(items, startedAt, now);
  if (!pos.step) return null;
  const { index, statement } = pos.step;
  const used = Math.max(0, now - startedAt - pos.step.startMs) / 1000;
  return items.map((item, i) => {
    const secs = [...(item.stationSeconds ?? [])];
    if (i === index) secs[statement ?? 0] = Math.round(used * 1000) / 1000;
    return secs;
  });
}

/** Has the open step of a station question been answered (so the student may move on)? */
export function stepAnswered(
  answer: StudentAnswer | null | undefined,
  statement: number | null,
): boolean {
  if (!answer) return false;
  if (answer.kind === "tf") return statement !== null && answer.choices[statement] != null;
  if (answer.kind === "mcq") return answer.choice !== null;
  return answer.text.trim().length > 0;
}
