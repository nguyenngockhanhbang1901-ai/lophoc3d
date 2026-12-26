// One "Sổ chủ nhiệm" open for writing: changes show at once and are saved a moment after the last
// one. What could not be sent is kept in this browser until it can.
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { bookSchema, type HomeBook } from "@/lib/homeroom/book";
import { getBook, saveBook } from "@/lib/homeroom/book.functions";
import { errorText } from "./HomeroomFrame";

const keyOf = (id: string) => `hr-so.cho-luu.${id}`;
function kept(id: string): HomeBook | null {
  try {
    const r = bookSchema.safeParse(JSON.parse(localStorage.getItem(keyOf(id)) ?? "null"));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
function keep(id: string, b: HomeBook | null) {
  try {
    if (b) localStorage.setItem(keyOf(id), JSON.stringify(b));
    else localStorage.removeItem(keyOf(id));
  } catch {
    /* private mode or full: on the page only */
  }
}

export type SaveState = "saved" | "waiting" | "error" | "conflict";
export function useBook(id: string) {
  const load = useServerFn(getBook);
  const save = useServerFn(saveBook);
  const [book, setBook] = useState<HomeBook | null>(null);
  const [state, setState] = useState<SaveState>("saved");
  const [error, setError] = useState("");
  const now = useRef<HomeBook | null>(null);
  const dirty = useRef(false);
  const sending = useRef(false);
  const stuck = useRef(false);
  const timer = useRef(0);
  const alive = useRef(true);

  const flush = useCallback(
    async (force = false): Promise<boolean> => {
      window.clearTimeout(timer.current);
      if (!now.current || !dirty.current || (stuck.current && !force)) return !dirty.current;
      if (sending.current) return false;
      sending.current = true;
      const sent = now.current;
      let ok = false;
      try {
        const r = await save({ data: { book: sent, force } });
        if ("conflict" in r) {
          stuck.current = true;
          if (alive.current) setState("conflict");
        } else {
          ok = true;
          stuck.current = false;
          const latest = now.current;
          dirty.current = latest !== sent;
          now.current = { ...latest, rev: r.rev, updatedAt: r.updatedAt };
          keep(id, dirty.current ? now.current : null);
          if (alive.current) {
            setBook(now.current);
            setError("");
            setState(dirty.current ? "waiting" : "saved");
          }
        }
      } catch (e) {
        if (alive.current) {
          setState("error");
          setError(errorText(e));
        }
      } finally {
        sending.current = false;
        if (dirty.current && !stuck.current && alive.current)
          timer.current = window.setTimeout(() => void flush(), ok ? 300 : 5000);
      }
      return !dirty.current;
    },
    [save, id],
  );

  const reload = useCallback(
    async (drop = false) => {
      try {
        const b = await load({ data: { id } });
        if (!alive.current) return;
        const mine = drop ? null : kept(id);
        const use = mine && mine.rev >= b.rev ? mine : b;
        // an older draft would write over newer work: it is asked about instead
        dirty.current = !!mine;
        stuck.current = !!mine && mine.rev < b.rev;
        now.current = stuck.current ? mine! : use;
        if (drop) keep(id, null);
        setBook(now.current);
        setState(stuck.current ? "conflict" : dirty.current ? "waiting" : "saved");
        setError("");
        if (dirty.current && !stuck.current) void flush();
      } catch (e) {
        if (alive.current) setError(errorText(e));
      }
    },
    [load, id, flush],
  );

  useEffect(() => {
    alive.current = true;
    void reload();
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    const again = () => void flush();
    window.addEventListener("beforeunload", leave);
    window.addEventListener("online", again);
    return () => {
      // leaving the page by a link: send what is left
      if (dirty.current) keep(id, now.current);
      void flush();
      alive.current = false;
      window.clearTimeout(timer.current);
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("online", again);
    };
  }, [reload, flush, id]);

  const change = useCallback(
    (fn: (b: HomeBook) => HomeBook) => {
      if (!now.current) return;
      now.current = fn(now.current);
      dirty.current = true;
      setBook(now.current);
      if (!stuck.current) setState("waiting");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        keep(id, now.current);
        void flush();
      }, 1200);
    },
    [flush, id],
  );
  return { book, change, state, error, flush, reload };
}
