// Marking on the web itself, with the teacher's phone put away (pure): which homework is due, and
// what is told about it. The work is done by ai-job.server.ts whenever the clock calls.
import { z } from "zod";
import { FREE_MODELS, type FreeModel } from "@/lib/ai/gemini-free";

const iso = z.string().max(40);
export const jobSchema = z.object({
  state: z.enum(["running", "waiting", "error", "done"]),
  /** the closing time this was for: open again and closed again = marked again */
  end: iso,
  /** last sign of life */
  at: iso,
  text: z.string().max(400),
  /** photo questions judged, of all sent */
  done: z.number(),
  total: z.number(),
  /** waiting for the teacher when it ended */
  review: z.number(),
  /** when it last came to its end */
  finished: iso.nullable(),
  /** not before then: the free requests of the day are used up, or something is wrong */
  hold: iso.nullable(),
  /** passes in a row that ended with questions the AI could not judge and none judged more */
  stuck: z.number().int().min(0).optional(),
});
export type Job = z.infer<typeof jobSchema>;
/** After this many passes that judge nothing more, the rest is left to the teacher. */
export const STUCK_MAX = 3;
export const jobsSchema = z.record(z.string().uuid(), jobSchema);
export const asksSchema = z.object({
  /** "Chấm trên web ngay" and "Dừng", by homework */
  now: z.record(z.string().uuid(), iso),
  stop: z.record(z.string().uuid(), iso),
  /** wrong questions may be sent again until then */
  redo: z.record(z.string().uuid(), iso),
  /** the model chosen with "Chấm trên web ngay"; none = the best there is */
  model: z.record(z.string().uuid(), z.enum(FREE_MODELS as [FreeModel, ...FreeModel[]])).optional(),
});
export type Asks = z.infer<typeof asksSchema>;
export const NO_ASKS: Asks = { now: {}, stop: {}, redo: {} };

/** When a homework is worked on by itself: only those the teacher ticked. */
export type AutoOf = (id: string) => { on: boolean; since: string };

/** What the teacher's screen gets. */
export interface AutoState {
  /** this homework is ticked: marked by itself when it closes */
  auto: boolean;
  /** a key is kept on the web */
  key: boolean;
  /** the clock has called lately */
  alive: boolean;
  job: Job | null;
  /** what the web has sent to Gemini today, as gemini-free keeps it (no keys in it) */
  counted: string | null;
  /** asked for and not begun yet */
  asked: boolean;
  /** another homework the web is marking right now (this one waits its turn) */
  busy: { title: string; className: string; done: number; total: number } | null;
}

const ms = (s: string | undefined | null) => (s ? new Date(s).getTime() : 0);
export const endOf = (closesAt: string, redo: string | undefined) =>
  ms(redo) > ms(closesAt) ? redo! : closesAt;

/** The teacher asked for this one, and it has not been finished or stopped since. */
export function asked(id: string, job: Job | undefined, a: Asks): boolean {
  const at = ms(a.now[id]);
  return at > 0 && at > ms(job?.finished) && at > ms(a.stop[id]);
}
/** Is this homework to be worked on now? */
export function isDue(
  hw: { id: string; closesAt: string },
  job: Job | undefined,
  a: Asks,
  auto: { on: boolean; since: string },
  now: number,
): boolean {
  const mine = asked(hw.id, job, a);
  // pressing the button again tries at once
  if (job && ms(job.hold) > now && ms(a.now[hw.id]) <= ms(job.at)) return false;
  if (mine) return true;
  // ended with questions left that the AI did not judge: tried again a few times
  if (
    job?.state === "done" &&
    job.done < job.total &&
    (job.stuck ?? 0) < STUCK_MAX &&
    (ms(a.now[hw.id]) > 0 || auto.on) &&
    ms(a.stop[hw.id]) < ms(job.finished) &&
    ms(job.hold) <= now
  )
    return true;
  const end = endOf(hw.closesAt, a.redo[hw.id]);
  return (
    auto.on &&
    ms(end) <= now &&
    ms(end) >= ms(auto.since) &&
    ms(a.stop[hw.id]) < ms(end) &&
    !(job?.finished && ms(job.end) >= ms(end) && ms(job.finished) >= ms(end))
  );
}
/**
 * Those asked for first; then the one worked on least lately, so that two homework waiting
 * together both go on instead of one waiting for the other to end; then those closed first.
 */
export function nextDue<T extends { id: string; closesAt: string }>(
  list: readonly T[],
  jobs: Readonly<Record<string, Job>>,
  a: Asks,
  auto: AutoOf,
  now: number,
): T | null {
  return (
    list
      .filter((h) => isDue(h, jobs[h.id], a, auto(h.id), now))
      .sort(
        (x, y) =>
          Number(asked(y.id, jobs[y.id], a)) - Number(asked(x.id, jobs[x.id], a)) ||
          ms(jobs[x.id]?.at) - ms(jobs[y.id]?.at) ||
          ms(x.closesAt) - ms(y.closesAt),
      )[0] ?? null
  );
}
