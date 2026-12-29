// Who was called on, day by day (pure). Kept per class in the private bucket, so what was called
// on the classroom's computer is seen at home too.
import { z } from "zod";
import { CALL_KINDS } from "./names";

export const callSchema = z.object({
  id: z.string().min(1).max(40),
  /** ms */
  at: z.number().int().positive(),
  who: z.array(z.object({ id: z.string().max(60), name: z.string().max(120) })).max(100),
  kind: z.enum(CALL_KINDS),
});
export type Call = z.infer<typeof callSchema>;
export const callLogSchema = z.array(callSchema);
/** The latest are kept: a school year of lessons for one class. */
export const MAX_CALLS = 800;

export const withCall = (log: readonly Call[], c: Call): Call[] =>
  [c, ...log.filter((x) => x.id !== c.id)].sort((a, b) => b.at - a.at).slice(0, MAX_CALLS);

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
export const dayOf = (at: number) => DAY.format(new Date(at));
export function byDay(log: readonly Call[]): { day: string; calls: Call[] }[] {
  const out = new Map<string, Call[]>();
  for (const c of log) out.set(dayOf(c.at), [...(out.get(dayOf(c.at)) ?? []), c]);
  return [...out].map(([day, calls]) => ({ day, calls }));
}
/** How often each was called, the least called first. */
export function timesCalled(
  log: readonly Call[],
  students: readonly { id: string; name: string }[],
): { id: string; name: string; times: number; last: number | null }[] {
  return students
    .map((p) => {
      const mine = log.filter((c) => c.who.some((w) => w.id === p.id));
      return {
        ...p,
        times: mine.length,
        last: mine.length ? Math.max(...mine.map((c) => c.at)) : null,
      };
    })
    .sort((a, b) => a.times - b.times || (a.last ?? 0) - (b.last ?? 0));
}
