// A whole class playing asks the same thing every few seconds. Within one server instance the
// answer is kept for a moment, so the database is asked about once a second for the class, not once
// a second for every phone. Only polls use it: whatever is saved is read fresh.
// Values are shared, never promises: on Cloudflare one request must not wait for another's fetch.
type Entry = { at: number; value: unknown; loading: number };
const stores = new WeakMap<object, Map<string, Entry>>();
/** While one request fetches the next value, the others go on with one at most this old. */
const STALE_MS = 1000;

/** `ttl` ms old at most (a little more while it is being fetched). Failures are never kept. */
export async function shared<T>(
  db: object,
  key: string,
  ttl: number,
  load: () => Promise<T>,
): Promise<T> {
  let store = stores.get(db);
  if (!store) stores.set(db, (store = new Map()));
  const now = Date.now();
  const had = store.get(key);
  if (had) {
    const age = now - had.at;
    if (age < ttl || (now - had.loading < 1500 && age < ttl + STALE_MS)) return had.value as T;
    had.loading = now;
  }
  const value = await load();
  if (store.size > 400) store.clear();
  // as old as the question, not as the answer
  const newer = store.get(key);
  if (!newer || newer.at <= now) store.set(key, { at: now, value, loading: 0 });
  return value;
}
/** Something of this kind was just saved here: the next one who asks fetches it. */
export function forget(db: object, key: string) {
  const had = stores.get(db)?.get(key);
  if (had) had.at = Math.min(had.at, Date.now() - 1000);
}
