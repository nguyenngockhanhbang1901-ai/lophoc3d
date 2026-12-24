// When the student had each question in front of them, and which were left without an answer, so
// nobody has to rely on memory afterwards. "Chạy trạm": worked out from the times kept in the
// paper (also for papers taken before this existed). Otherwise from the "open" marks the exam
// screen sends, kept beside the answers in exam_answer_events.
import type { StudentAnswer } from "./grading";
import { STATEMENT_LETTERS } from "./questions";
import { isStationAttempt, stationSteps, stepAnswered, type StationItem } from "./station";

/** Stored in the answer log's jsonb when a question is first shown; never read as an answer. */
export const OPEN_MARK = { kind: "open" } as const;
export const isOpenMark = (answer: unknown): boolean =>
  (answer as { kind?: unknown } | null)?.kind === OPEN_MARK.kind;

export interface Opening {
  index: number;
  /** đúng/sai in "chạy trạm": the statement (a–d); null for the whole question */
  statement: number | null;
  at: string;
  /** "chạy trạm": when the step was over, and whether the student ended it with "Sang câu tiếp" */
  until: string | null;
}

export interface Blank {
  index: number;
  /** đúng/sai statements left out; empty when the question has none or all were left */
  statements: number[];
  /** when it was in front of the student; null: not known, or never reached */
  openedAt: string | null;
  /** when the chance to answer was over */
  closedAt: string | null;
  why: "time" | "end" | "unseen" | "unknown";
}

const iso = (ms: number) => new Date(ms).toISOString();

export function openings(input: {
  items: readonly StationItem[];
  startedAt: string;
  /** when the paper was closed; now for one still being taken */
  endedAt: string;
  marks: { index: number; at: string }[];
}): Opening[] {
  const start = new Date(input.startedAt).getTime();
  const end = new Date(input.endedAt).getTime();
  if (isStationAttempt(input.items))
    return stationSteps(input.items)
      .filter((s) => start + s.startMs < end && s.endMs > s.startMs)
      .map((s) => ({
        index: s.index,
        statement: s.statement,
        at: iso(start + s.startMs),
        until: iso(start + s.endMs),
      }));
  const first = new Map<number, string>();
  for (const m of input.marks) {
    const had = first.get(m.index);
    if (!had || m.at < had) first.set(m.index, m.at);
  }
  return [...first].map(([index, at]) => ({ index, statement: null, at, until: null }));
}

/** Questions (and đúng/sai statements) without an answer once their time, or the paper, is over. */
export function blanks(input: {
  items: readonly StationItem[];
  answers: (StudentAnswer | null)[];
  opened: Opening[];
  /** questions reached (used when nothing was recorded about opening them) */
  reached: number;
  endedAt: string;
  /** still being taken: only steps already over count */
  running: boolean;
}): Blank[] {
  const station = isStationAttempt(input.items);
  const out: Blank[] = [];
  input.items.forEach((item, index) => {
    const answer = input.answers[index] ?? null;
    const missing =
      item.kind === "tf"
        ? [0, 1, 2, 3].filter((s) => !stepAnswered(answer, s))
        : stepAnswered(answer, null)
          ? []
          : [0];
    if (!missing.length) return;
    const whole = item.kind !== "tf" || missing.length === 4;
    const mine = input.opened.filter((o) => o.index === index);
    if (!station) {
      if (input.running) return;
      const openedAt = mine[0]?.at ?? null;
      const why = openedAt ? "end" : index > input.reached ? "unseen" : "unknown";
      out.push({
        index,
        statements: whole ? [] : missing,
        openedAt,
        closedAt: openedAt ? input.endedAt : null,
        why,
      });
      return;
    }
    if (!mine.length) {
      if (!input.running)
        out.push({ index, statements: [], openedAt: null, closedAt: null, why: "unseen" });
      return;
    }
    // each statement has its own time, so each one left out is its own line
    for (const o of mine) {
      if (o.statement !== null && !missing.includes(o.statement)) continue;
      // handed in by the clock at the very end of the last step still counts as its end
      const over = Date.parse(o.until!) <= Date.parse(input.endedAt) + 1_500;
      if (!over && input.running) continue;
      out.push({
        index,
        statements: o.statement === null ? [] : [o.statement],
        openedAt: o.at,
        closedAt: o.until! < input.endedAt ? o.until : input.endedAt,
        why: over ? "time" : "end",
      });
    }
  });
  return out;
}

export function partText(statements: number[]): string {
  return statements.length ? `, ý ${statements.map((s) => STATEMENT_LETTERS[s]).join(", ")}` : "";
}
