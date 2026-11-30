// Live ranking of an assignment for the teacher's screen (never shown to students).
// Every student is timed from the moment they started their own paper, not from a common start:
// a student who began at 8:02 and finished question 1 at 8:03 (1 minute) is ahead of one who
// began at 8:00 and finished it at 8:02 (2 minutes).
//  - while the class is working: more questions done first, then the shorter own time to reach
//    that question;
//  - once everyone has finished (or the assignment has closed): more correct answers first, then
//    the shorter own working time.
import type { AttemptStatus } from "./assignment";

export interface RaceAttempt {
  studentId: string;
  fullName: string;
  status: AttemptStatus;
  startedAt: string;
  /** furthest question answered for the first time, and when (null: none yet) */
  done: number;
  reachedAt: string | null;
  completedAllAt: string | null;
  finishedAt: string | null;
  total: number;
  correct: number | null;
}

export interface RaceLane {
  studentId: string;
  fullName: string;
  status: AttemptStatus;
  finished: boolean;
  done: number;
  total: number;
  correct: number | null;
  /** own time (ms) to reach `done` questions; null before the first answer */
  pace: number | null;
  /** own working time (ms) from start to handing in; null while working */
  workMs: number | null;
  startedAt: string;
}

export type RaceMode = "live" | "final";

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : NaN);
const FINISHED: AttemptStatus[] = ["submitted", "timeout", "violation"];

export function toLane(a: RaceAttempt): RaceLane {
  const start = ms(a.startedAt);
  const finished = FINISHED.includes(a.status);
  const reached = ms(a.completedAllAt && a.done >= a.total ? a.completedAllAt : a.reachedAt);
  return {
    studentId: a.studentId,
    fullName: a.fullName,
    status: a.status,
    finished,
    done: Math.min(a.done, a.total),
    total: a.total,
    correct: a.correct,
    pace: a.done > 0 && Number.isFinite(reached) ? Math.max(0, reached - start) : null,
    workMs: finished && a.finishedAt ? Math.max(0, ms(a.finishedAt) - start) : null,
    startedAt: a.startedAt,
  };
}

export function compareLive(a: RaceLane, b: RaceLane): number {
  return (
    b.done - a.done ||
    (a.pace ?? Infinity) - (b.pace ?? Infinity) ||
    ms(a.startedAt) - ms(b.startedAt) ||
    a.fullName.localeCompare(b.fullName, "vi")
  );
}

export function compareFinal(a: RaceLane, b: RaceLane): number {
  return (
    (b.correct ?? -1) - (a.correct ?? -1) ||
    (a.workMs ?? Infinity) - (b.workMs ?? Infinity) ||
    compareLive(a, b)
  );
}

/**
 * The final order applies once nobody is still working and either every student of the class
 * has handed in or the assignment has closed.
 */
export function raceMode(lanes: RaceLane[], classSize: number, closed: boolean): RaceMode {
  const working = lanes.some((l) => l.status === "in_progress");
  const handedIn = lanes.filter((l) => l.finished).length;
  return !working && handedIn > 0 && (closed || handedIn >= classSize) ? "final" : "live";
}

export const RACE_TOP = 15;

export function standings(lanes: RaceLane[], mode: RaceMode, top = RACE_TOP): RaceLane[] {
  return [...lanes].sort(mode === "final" ? compareFinal : compareLive).slice(0, top);
}

/** "3:07" or "1:02:05" */
export function clock(msValue: number): string {
  const s = Math.max(0, Math.floor(msValue / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
