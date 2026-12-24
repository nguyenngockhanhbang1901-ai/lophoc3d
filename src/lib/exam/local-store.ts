// Papers kept on this device (IndexedDB): mixed and waiting for the exam to open, or being taken.
// One record per student and assignment, so students sharing a phone never meet each other's.
import type { StudentAnswer } from "./grading";
import type { LocalEvent } from "./local-events";
import { withTimeout } from "./request";

export interface MixedPaper {
  mix: string;
  sealed: string;
  body: string;
}

/** A paper being taken here: everything needed to carry on after the page is reloaded. */
export interface RunRecord {
  student: string;
  studentName: string;
  assignmentId: string;
  attemptId: string;
  device: string;
  key: string;
  body: string;
  /** the server's view of the attempt when it started (settings, kinds, points…) */
  view: import("./attempt.functions").AttemptView;
  startedAt: string;
  /** ms since the start when this was written, and the device's clock then */
  elapsed: number;
  wall: number;
  answers: (StudentAnswer | null)[];
  firstPass: (StudentAnswer | null)[] | null;
  completedAt: number | null;
  reached: number;
  seconds: number[][] | null;
  skipped: boolean[][];
  deadline: number;
  violations: number;
  warned: boolean;
  /** left the exam (already counted) and not come back yet */
  away?: boolean;
  status: import("./assignment").AttemptStatus;
  /** what the server has not confirmed yet, oldest first */
  queue: LocalEvent[];
  /** the server has the finished paper */
  sent: boolean;
}

export interface PaperStore {
  get<T>(key: string): Promise<T | null>;
  put(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export const mixedKey = (student: string, assignmentId: string) => `mix:${student}:${assignmentId}`;
export const runKey = (student: string, assignmentId: string) => `run:${student}:${assignmentId}`;

const DB_NAME = "lophoc3d-papers";
const STORE = "kv";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexedDB"));
    req.onblocked = () => reject(new Error("indexedDB"));
  });
}

/** Some phones leave a database request hanging for good: give up on it and open again. */
const STORE_MS = 2_500;

let handle: Promise<IDBDatabase> | null = null;
function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return withTimeout(attempt(mode, work), STORE_MS).catch((e: unknown) => {
    handle = null;
    throw e;
  });
}
async function attempt<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  handle ??= open();
  let db: IDBDatabase;
  try {
    db = await handle;
  } catch (e) {
    handle = null;
    throw e;
  }
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE, mode);
    } catch (e) {
      // iOS closes idle databases: open again next time
      handle = null;
      reject(e instanceof Error ? e : new Error("indexedDB"));
      return;
    }
    const req = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error ?? new Error("indexedDB"));
    tx.onabort = () => reject(tx.error ?? new Error("indexedDB"));
  });
}
/** Once more with a new connection when the old one was closed under us. */
const again = <T>(f: () => Promise<T>) => f().catch(f);

export const deviceStore: PaperStore = {
  get: <T>(key: string) =>
    again(() => run("readonly", (s) => s.get(key))).then((v) => (v as T | undefined) ?? null),
  put: (key, value) =>
    again(() => run("readwrite", (s) => s.put(value, key))).then(() => undefined),
  remove: (key) => again(() => run("readwrite", (s) => s.delete(key))).then(() => undefined),
  keys: () => again(() => run("readonly", (s) => s.getAllKeys())).then((k) => k.map(String)),
};

/** Can this browser keep a paper (a private window or a blocked storage cannot)? */
export async function canKeepPapers(store: PaperStore = deviceStore): Promise<boolean> {
  try {
    await store.put("probe", 1);
    return (await store.get<number>("probe")) === 1;
  } catch {
    return false;
  }
}
