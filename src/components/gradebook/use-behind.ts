import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Work done behind what is already on the screen: in order for one student, side by side for
 * several. `settled` runs once, a moment after the last of it is done.
 */
export function useBehind(settled?: () => void) {
  const [waiting, setWaiting] = useState(0);
  const chains = useRef(new Map<string, Promise<void>>());
  const count = useRef(0);
  const timer = useRef(0);
  const done = useRef(settled);
  done.current = settled;
  const later = useCallback((key: string, job: () => Promise<void>) => {
    window.clearTimeout(timer.current);
    setWaiting(++count.current);
    const next = (chains.current.get(key) ?? Promise.resolve()).then(job).finally(() => {
      setWaiting(--count.current);
      if (!count.current) {
        chains.current.clear();
        timer.current = window.setTimeout(() => done.current?.(), 800);
      }
    });
    chains.current.set(key, next);
  }, []);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (count.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, []);
  return { waiting, later };
}
