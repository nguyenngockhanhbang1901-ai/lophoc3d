// The database hands out at most 1000 rows a time and says nothing about the rest: a list that can
// grow past that (attempts, answers, sub-scores…) is read page by page.
const PAGE = 1000;
interface Paged {
  order(column: string): Paged;
  range(from: number, to: number): PromiseLike<{ data: unknown; error: unknown }>;
}
/** Every row of a query, ordered by columns that tell rows apart; null when it could not be read. */
export async function everyRow<T>(make: () => unknown, ...by: string[]): Promise<T[] | null> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const query = by.reduce((q, c) => q.order(c), make() as Paged);
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) return null;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}
