// Answers of slow reads kept while the site stays open: coming back to a page shows what it
// showed last time at once, and the fresh answer replaces it when it arrives.
import { useCallback, useEffect, useRef, useState } from "react";

const kept = new Map<string, unknown>();
const MAX = 40;

export function forgetAll() {
  kept.clear();
}
function keep(key: string, value: unknown) {
  kept.delete(key);
  kept.set(key, value);
  if (kept.size > MAX) kept.delete(kept.keys().next().value!);
}

export interface Remembered<T> {
  data: T | null;
  error: string;
  /** a fresh answer is on its way */
  busy: boolean;
  reload: () => Promise<void>;
}

/** `key` names the question (with its choices); a new key asks again. null = nothing to ask yet. */
export function useRemembered<T>(key: string | null, load: () => Promise<T>): Remembered<T> {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string }>(() => ({
    key,
    data: key === null ? null : ((kept.get(key) as T | undefined) ?? null),
    error: "",
  }));
  const [busy, setBusy] = useState(key !== null);
  const loader = useRef(load);
  loader.current = load;
  const turn = useRef(0);
  const reload = useCallback(async () => {
    if (key === null) return;
    const mine = ++turn.current;
    setBusy(true);
    try {
      const data = await loader.current();
      keep(key, data);
      if (mine === turn.current) setState({ key, data, error: "" });
    } catch (e) {
      const error = e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
      if (mine === turn.current) setState((s) => ({ ...s, key, error }));
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  }, [key]);
  useEffect(() => {
    if (key !== null && kept.has(key)) setState({ key, data: kept.get(key) as T, error: "" });
    void reload();
    return () => {
      turn.current++;
    };
  }, [key, reload]);
  return { data: state.data, error: state.error, busy, reload };
}
