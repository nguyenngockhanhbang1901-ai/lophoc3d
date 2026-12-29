// Điểm cộng / trừ on their way to the server. A tap is written down in this browser first and
// leaves that list only when the server has it: no network, a busy server or a closed page can
// delay a point, never lose it. Every entry can be sent twice without counting twice.
import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  recordBehavior,
  setBehaviorCount,
  undoBehavior,
  type BehaviorEvent,
} from "./gradebook.functions";
import type { BehaviorKind } from "./scores";

export interface RecordOf {
  classId: string;
  studentId: string;
  kind: BehaviorKind;
  subject: string;
  day: string;
}
export type Entry = { id: string; at: number; owner: string; tries: number } & (
  | { op: "add"; data: RecordOf }
  | { op: "count"; data: RecordOf & { count: number } }
  | { op: "undo"; data: { id: string } }
);
type Answer = BehaviorEvent | BehaviorEvent[] | undefined;

const KEY = "diem-cong-cho-gui";
/** asked again it would be refused again: told to the teacher and dropped */
const NEVER = /không thuộc lớp|không tìm thấy lớp|không có quyền|invalid|không hợp lệ/i;
const PAUSES = [2, 5, 10, 20, 30].map((s) => s * 1000);

let memory: Entry[] | null = null;
let me = "";
const watchers = new Set<() => void>();
const callers = new Map<string, { ok: (a: Answer) => void; no: (e: unknown) => void }>();
const busy = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;

const read = (): Entry[] => {
  if (memory) return memory;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    memory = Array.isArray(v) ? (v as Entry[]) : [];
  } catch {
    memory = [];
  }
  return memory;
};
const write = (fn: (l: Entry[]) => Entry[]) => {
  // another tab may have put something down meanwhile
  let there: Entry[] = [];
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    there = Array.isArray(v) ? (v as Entry[]) : (memory ?? []);
  } catch {
    there = memory ?? [];
  }
  memory = fn(there);
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // a browser without storage: the list lives as long as the page
  }
  watchers.forEach((w) => w());
};
const drop = (id: string) => write((l) => l.filter((e) => e.id !== id));
/** what must stay in order: one student's marks, and taking one back behind the mark itself */
const line = (e: Entry): string => {
  if (e.op !== "undo") return e.data.studentId;
  const mark = read().find((x) => x.op === "add" && x.id === e.data.id);
  return mark ? line(mark) : e.data.id;
};

const send = (e: Entry): Promise<Answer> =>
  e.op === "add"
    ? recordBehavior({ data: { ...e.data, id: e.id } })
    : e.op === "count"
      ? setBehaviorCount({ data: e.data })
      : undoBehavior({ data: e.data }).then(() => undefined);

/** Sends what waits, several students side by side. */
export function drain(now = false) {
  clearTimeout(timer);
  const taken = new Set(busy);
  let next = Infinity;
  for (const e of read()) {
    const l = line(e);
    if (taken.has(l)) continue;
    taken.add(l);
    if (e.owner && me && e.owner !== me) continue;
    const due = e.at + (now || !e.tries ? 0 : PAUSES[Math.min(e.tries, PAUSES.length) - 1]!);
    if (due > Date.now()) {
      next = Math.min(next, due);
      continue;
    }
    busy.add(l);
    Promise.resolve(e)
      .then(send)
      .then(
        (a) => {
          drop(e.id);
          callers.get(e.id)?.ok(a);
          callers.delete(e.id);
        },
        (err: unknown) => {
          if (NEVER.test(err instanceof Error ? err.message : "")) {
            drop(e.id);
            callers.get(e.id)?.no(err);
            callers.delete(e.id);
          } else
            write((l2) =>
              l2.map((x) => (x.id === e.id ? { ...x, tries: x.tries + 1, at: Date.now() } : x)),
            );
        },
      )
      .finally(() => {
        busy.delete(l);
        drain();
      });
  }
  if (next < Infinity) timer = setTimeout(() => drain(), next - Date.now());
}

function put(e: Pick<Entry, "op" | "data">, id: string): Promise<Answer> {
  const got = new Promise<Answer>((ok, no) => callers.set(id, { ok, no }));
  write((l) => [...l, { ...e, id, at: Date.now(), owner: me, tries: 0 } as Entry]);
  drain();
  return got;
}
/** They answer once the server has it, however long that takes; only a refusal is an error. */
export const addRecord = (data: RecordOf, id: string = crypto.randomUUID()) =>
  put({ op: "add", data }, id) as Promise<BehaviorEvent>;
export const countRecords = (data: RecordOf & { count: number }) =>
  put({ op: "count", data }, crypto.randomUUID()) as Promise<BehaviorEvent[]>;
export async function undoRecord(id: string): Promise<void> {
  await put({ op: "undo", data: { id } }, crypto.randomUUID());
}

/** Marks of a class and day that the server's list does not have yet. */
export const waitingFor = (classId: string, subject: string, day: string): BehaviorEvent[] =>
  read().flatMap((e) =>
    e.op === "add" && e.data.classId === classId && e.data.subject === subject && e.data.day === day
      ? [
          {
            id: e.id,
            studentId: e.data.studentId,
            kind: e.data.kind,
            createdAt: new Date(e.at).toISOString(),
          },
        ]
      : [],
  );

const subscribe = (w: () => void) => {
  watchers.add(w);
  return () => watchers.delete(w);
};
const NONE: Entry[] = [];
export const useOutbox = () => useSyncExternalStore(subscribe, read, () => NONE);

/** Goes on with what an earlier page left behind; called once by the teacher's pages. */
let started = false;
export function startOutbox() {
  if (started) return;
  started = true;
  supabase.auth.onAuthStateChange((_e, s) => {
    me = s?.user.id ?? "";
    if (me) setTimeout(() => drain(true));
  });
  window.addEventListener("online", () => drain(true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") drain(true);
  });
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    memory = null;
    watchers.forEach((w) => w());
  });
}
/** Only for tests. */
export function forgetOutbox() {
  clearTimeout(timer);
  memory = null;
  callers.clear();
  busy.clear();
}
