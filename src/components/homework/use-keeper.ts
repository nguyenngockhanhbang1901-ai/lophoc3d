// Results are worth many minutes of waiting: each is sent at once, one after another, tried again
// when the network fails, and only given up on when the teacher is told.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const WAITS = [1000, 3000, 8000, 15_000];

export function useKeeper() {
  const queue = useRef<(() => Promise<unknown>)[]>([]);
  const working = useRef<Promise<boolean> | null>(null);
  const [left, setLeft] = useState(0);
  const [failed, setFailed] = useState(false);

  /** Everything sent? */
  const flush = useCallback((): Promise<boolean> => {
    working.current ??= (async () => {
      setFailed(false);
      let turn = 0;
      while (queue.current.length) {
        try {
          await queue.current[0]!();
          queue.current.shift();
          turn = 0;
          setLeft(queue.current.length);
        } catch {
          const wait = WAITS[turn++];
          if (wait === undefined) {
            setFailed(true);
            return false;
          }
          await new Promise((r) => setTimeout(r, wait));
        }
      }
      return true;
    })().finally(() => {
      working.current = null;
    });
    return working.current;
  }, []);
  const keep = useCallback(
    (send: () => Promise<unknown>) => {
      queue.current.push(send);
      setLeft(queue.current.length);
      return flush();
    },
    [flush],
  );
  // leaving with something unsent: the browser asks first; the network is back: go on
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (queue.current.length) e.preventDefault();
    };
    const back = () => void (queue.current.length && flush());
    window.addEventListener("beforeunload", leave);
    window.addEventListener("online", back);
    return () => {
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("online", back);
    };
  }, [flush]);
  return useMemo(() => ({ keep, flush, left, failed }), [keep, flush, left, failed]);
}
