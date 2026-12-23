// The class list and settings behind "Gọi tên", shared by the slide show and its settings window.
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listExamClasses, listClassStudents } from "@/lib/exam/classes.functions";
import { getCallHints } from "@/lib/exam/insights.functions";
import { useRemembered } from "@/lib/remembered";
import {
  DEFAULT_PLAN,
  NO_HINTS,
  readNames,
  writeNames,
  type CallPlan,
  type NameStore,
  type Person,
} from "@/lib/slides/names";

export function useNames() {
  const loadClasses = useServerFn(listExamClasses);
  const loadStudents = useServerFn(listClassStudents);
  const loadHints = useServerFn(getCallHints);
  const [store, setStore] = useState<NameStore>(readNames);
  const change = useCallback((fn: (s: NameStore) => NameStore) => {
    setStore((s) => {
      const next = fn(s);
      writeNames(next);
      return next;
    });
  }, []);
  const classes = useRemembered("names.classes", async () =>
    (await loadClasses()).map((c) => ({ id: c.id, name: c.name })),
  );
  const classId =
    classes.data?.find((c) => c.id === store.classId)?.id ?? classes.data?.[0]?.id ?? "";
  const everyone = useRemembered<Person[]>(classId ? `names.${classId}` : null, async () =>
    (await loadStudents({ data: { classId } })).map((s) => ({ id: s.id, name: s.fullName })),
  );
  const hints = useRemembered(classId ? `names.hints.${classId}` : null, () =>
    loadHints({ data: { classId } }),
  );
  // the previous class's list never stands in for this one's
  const [ready, setReady] = useState("");
  useEffect(() => {
    if (!everyone.busy) setReady(classId);
  }, [everyone.busy, classId]);
  const students = ready === classId ? everyone.data : null;
  const plan: CallPlan = store.plans[classId] ?? DEFAULT_PLAN;
  const away = store.away[classId] ?? [];
  return {
    classes: classes.data,
    classId,
    setClass: (id: string) => change((s) => ({ ...s, classId: id })),
    students,
    /** in class today */
    present: students?.filter((p) => !away.includes(p.id)) ?? null,
    hints: hints.data ?? NO_HINTS,
    plan,
    setPlan: (patch: Partial<CallPlan>) =>
      change((s) => ({
        ...s,
        plans: { ...s.plans, [classId]: { ...DEFAULT_PLAN, ...s.plans[classId], ...patch } },
      })),
    away,
    setAway: (ids: string[]) => change((s) => ({ ...s, away: { ...s.away, [classId]: ids } })),
    called: store.called[classId] ?? [],
    setCalled: (ids: string[]) =>
      change((s) => ({ ...s, called: { ...s.called, [classId]: ids } })),
    error: classes.error || everyone.error,
  };
}
