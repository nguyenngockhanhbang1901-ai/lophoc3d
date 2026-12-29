// The history of calls of one class: shown at once, saved behind it one after another.
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { addCall, dropCalls, readCalls } from "@/lib/slides/call-log.functions";
import { withCall, type Call } from "@/lib/slides/call-log";

export function useCallLog(classId: string, wanted: boolean) {
  const load = useServerFn(readCalls);
  const save = useServerFn(addCall);
  const drop = useServerFn(dropCalls);
  /** what is known of each class; null: not read yet */
  const [logs, setLogs] = useState<Record<string, Call[] | null>>({});
  const [error, setError] = useState("");
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const loaded = useRef(new Set<string>());
  const later = useCallback((work: () => Promise<unknown>) => {
    queue.current = queue.current.then(work).then(
      () => setError(""),
      () => setError("Chưa lưu được lịch sử, kiểm tra mạng"),
    );
  }, []);
  useEffect(() => {
    if (!classId || !wanted || loaded.current.has(classId)) return;
    loaded.current.add(classId);
    // after what is still being saved, so that it is in there
    queue.current = queue.current.then(async () => {
      try {
        const got = await load({ data: { classId } });
        setLogs((l) => ({
          ...l,
          [classId]: (l[classId] ?? []).reduceRight((log, c) => withCall(log, c), got),
        }));
        setError("");
      } catch {
        loaded.current.delete(classId);
        setError("Chưa tải được lịch sử, kiểm tra mạng");
      }
    });
  }, [classId, wanted, load]);
  return {
    log: logs[classId] ?? null,
    error,
    add: (call: Call) => {
      setLogs((l) => ({ ...l, [classId]: withCall(l[classId] ?? [], call) }));
      later(() => save({ data: { classId, call } }));
    },
    remove: (id: string | null) => {
      setLogs((l) => ({
        ...l,
        [classId]: id === null ? [] : (l[classId] ?? []).filter((c) => c.id !== id),
      }));
      later(() => drop({ data: { classId, id } }));
    },
  };
}
export type CallLog = ReturnType<typeof useCallLog>;
