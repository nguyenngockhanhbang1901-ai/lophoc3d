// The fee book on the page. An operation is applied here at once and sent behind the scenes, one
// batch at a time; until the server has it, it is also kept in this browser, so closing the page
// or losing the network loses no tick.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { changeFees, getFees, type CareStudent } from "@/lib/homeroom/care.functions";
import { apply, opSchema, type FeeBook, type Op } from "@/lib/homeroom/fees";
import { errorText } from "./HomeroomFrame";

const keyOf = (classId: string) => `hr-fees.cho-luu.${classId}`;
function readWaiting(classId: string): Op[] {
  try {
    const r = opSchema.array().safeParse(JSON.parse(localStorage.getItem(keyOf(classId)) ?? "[]"));
    return r.success ? r.data : [];
  } catch {
    return [];
  }
}
function keepWaiting(classId: string, ops: Op[]) {
  try {
    if (ops.length) localStorage.setItem(keyOf(classId), JSON.stringify(ops));
    else localStorage.removeItem(keyOf(classId));
  } catch {
    /* private mode: kept on the page only */
  }
}

export function useFeeBook(classId: string) {
  const load = useServerFn(getFees);
  const send = useServerFn(changeFees);
  const [students, setStudents] = useState<CareStudent[] | null>(null);
  const [server, setServer] = useState<FeeBook | null>(null);
  const [waiting, setWaiting] = useState<Op[]>([]);
  const [error, setError] = useState("");
  const queue = useRef<Op[]>([]);
  const known = useRef<FeeBook | null>(null);
  const sending = useRef(false);
  const failed = useRef(0);
  const timer = useRef(0);
  const alive = useRef(true);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (sending.current || !queue.current.length || !known.current) return;
    sending.current = true;
    const batch = queue.current.slice(0, 200);
    try {
      const book = await send({ data: { classId, ops: batch, seen: known.current.rev } });
      failed.current = 0;
      known.current = book;
      queue.current = queue.current.slice(batch.length);
      keepWaiting(classId, queue.current);
      if (alive.current) {
        setServer(book);
        setWaiting(queue.current);
        setError("");
      }
    } catch (e) {
      failed.current++;
      if (alive.current) setError(errorText(e));
    } finally {
      sending.current = false;
      if (queue.current.length && alive.current)
        timer.current = window.setTimeout(
          () => void flush(),
          failed.current ? Math.min(30_000, 2000 * 2 ** (failed.current - 1)) : 0,
        );
    }
  }, [send, classId]);

  const reload = useCallback(async () => {
    try {
      const r = await load({ data: { classId } });
      if (!alive.current) return;
      if (!known.current || r.book.rev >= known.current.rev) {
        known.current = r.book;
        setServer(r.book);
      }
      setStudents(r.students);
      setError("");
      void flush();
    } catch (e) {
      if (alive.current) setError(errorText(e));
    }
  }, [load, classId, flush]);

  useEffect(() => {
    alive.current = true;
    queue.current = readWaiting(classId);
    setWaiting(queue.current);
    void reload();
    const again = () => void flush();
    const leave = (e: BeforeUnloadEvent) => {
      if (queue.current.length) e.preventDefault();
    };
    window.addEventListener("online", again);
    window.addEventListener("beforeunload", leave);
    return () => {
      alive.current = false;
      window.clearTimeout(timer.current);
      window.removeEventListener("online", again);
      window.removeEventListener("beforeunload", leave);
    };
  }, [classId, reload, flush]);

  const change = useCallback(
    (...ops: Op[]) => {
      queue.current = [...queue.current, ...ops];
      keepWaiting(classId, queue.current);
      setWaiting(queue.current);
      // ticks one right after another go together
      window.clearTimeout(timer.current);
      if (!sending.current) timer.current = window.setTimeout(() => void flush(), 250);
    },
    [classId, flush],
  );
  const book = useMemo(() => (server ? waiting.reduce(apply, server) : null), [server, waiting]);
  return { book, students, change, waiting: waiting.length, error, reload, flush };
}
