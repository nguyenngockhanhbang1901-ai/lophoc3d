// Which earlier copies of a lesson are kept. Pure.
/** A copy at most this often while working on a lesson. */
export const COPY_EVERY_MS = 15 * 60_000;
export const KEEP_RECENT = 12;
export const KEEP_DAYS = 20;

const dayOf = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(ms));

/** The newest dozen, then the last one of each earlier day; the rest may go. */
export function versionsToDrop(times: number[]): number[] {
  const sorted = [...times].sort((a, b) => b - a);
  const keep = new Set(sorted.slice(0, KEEP_RECENT));
  const days = new Set([...keep].map(dayOf));
  let extra = 0;
  for (const t of sorted.slice(KEEP_RECENT)) {
    const d = dayOf(t);
    if (days.has(d) || extra >= KEEP_DAYS) continue;
    days.add(d);
    keep.add(t);
    extra++;
  }
  return sorted.filter((t) => !keep.has(t));
}

export interface Version {
  /** ms: also the copy's name */
  at: number;
  bytes: number;
}
