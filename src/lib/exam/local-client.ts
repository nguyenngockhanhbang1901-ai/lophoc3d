// The browser's side of papers that run on the student's device: mixing them ahead of time,
// starting, carrying on after a reload, and sending what is left when the page is opened again.
import { prepareAttempt, startAttempt, syncAttempt, type MyAssignment } from "./attempt.functions";
import { LocalRun, type SendEvents } from "./local-run";
import {
  canKeepPapers,
  deviceStore,
  mixedKey,
  runKey,
  type MixedPaper,
  type PaperStore,
  type RunRecord,
} from "./local-store";
import { isNetworkError, untilAnswered, withTimeout } from "./request";

const START_MS = 25_000;
/** One try at starting; it is asked again by itself, and gives the same attempt back. */
const TRY_MS = 12_000;
const TRIES = 5;

function memoryStore(): PaperStore {
  const map = new Map<string, unknown>();
  return {
    get: async <T>(k: string) => (map.get(k) as T | undefined) ?? null,
    put: async (k, v) => void map.set(k, v),
    remove: async (k) => void map.delete(k),
    keys: async () => [...map.keys()],
  };
}

let chosen: Promise<PaperStore> | null = null;
/** The device's storage, or memory (gone with the page) where the browser keeps nothing. */
export function paperStore(): Promise<PaperStore> {
  chosen ??= canKeepPapers().then((ok) => (ok ? deviceStore : memoryStore()));
  return chosen;
}

const sender =
  (token: string): SendEvents =>
  ({ attemptId, device, events }) =>
    syncAttempt({ data: { token, attemptId, device, events } });

const mixing = new Map<string, Promise<boolean>>();

/** Have the paper for this assignment mixed and ready on the device; true once it is. */
export function mixAhead(
  token: string,
  student: string,
  a: Pick<MyAssignment, "id" | "mix">,
): Promise<boolean> {
  if (!a.mix) return Promise.resolve(false);
  const id = `${student}:${a.id}:${a.mix}`;
  let job = mixing.get(id);
  if (!job) {
    job = (async () => {
      const store = await paperStore();
      const key = mixedKey(student, a.id);
      if ((await store.get<MixedPaper>(key))?.mix === a.mix) return true;
      const { paper } = await withTimeout(
        prepareAttempt({ data: { token, assignmentId: a.id } }),
        START_MS,
      );
      if (!paper) return false;
      await store.put(key, paper);
      return true;
    })().catch(() => false);
    mixing.set(id, job);
    void job.then((ok) => {
      if (!ok) mixing.delete(id);
    });
  }
  return job;
}

export interface Started {
  attemptId: string;
  run: LocalRun | null;
}

/** Start (or take up) an attempt; a paper that runs here comes back ready to run. */
export async function startExam(args: {
  token: string;
  assignmentId: string;
  student: string;
  studentName: string;
  device: string;
  /** the network is slow: what is being done about it */
  onRetry?: (n: number) => void;
}): Promise<Started> {
  const { token, assignmentId, student, studentName, device, onRetry } = args;
  const store = await paperStore();
  const mixed = await store.get<MixedPaper>(mixedKey(student, assignmentId)).catch(() => null);
  // asked again after a lost answer, the server gives the same attempt back
  const ask = (sealed: string | null) =>
    untilAnswered(
      () =>
        startAttempt({
          data: { token, assignmentId, acceptRules: true, device, local: true, sealed },
        }),
      { ms: TRY_MS, tries: TRIES, onRetry },
    ).catch((e: unknown) => {
      throw isNetworkError(e)
        ? new Error("Mạng đang yếu, chưa vào bài được. Em bấm lại sau vài giây.")
        : e;
    });
  const build = async (r: Awaited<ReturnType<typeof ask>>, kept: string | null) => {
    const body = r.paper?.body ?? kept;
    if (!r.paper || !body) return null;
    const record = LocalRun.record({
      student,
      studentName,
      assignmentId,
      device,
      key: r.paper.key,
      body,
      view: r.paper.view,
      startedAt: r.paper.startedAt,
      wall: Date.now(),
    });
    return { record, run: await LocalRun.open(record, store, sender(token)) };
  };
  let r = await ask(mixed?.sealed ?? null);
  if (!r.paper) return { attemptId: r.attemptId, run: null };
  let made = await build(r, mixed?.body ?? null).catch(() => null);
  if (!made) {
    // the paper kept here is not the one that was started: take its questions from the server
    r = await ask(null);
    made = await build(r, null);
  }
  if (!made) return { attemptId: r.attemptId, run: null };
  const { record, run } = made;
  await store.put(runKey(student, assignmentId), record).catch(() => undefined);
  await store.remove(mixedKey(student, assignmentId)).catch(() => undefined);
  keepPageReady();
  return { attemptId: r.attemptId, run };
}

/** The paper of this assignment being taken on this device, if any (after a reload). */
export async function resumeExam(
  token: string,
  student: string,
  assignmentId: string,
): Promise<LocalRun | null> {
  const store = await paperStore();
  const record = await store.get<RunRecord>(runKey(student, assignmentId)).catch(() => null);
  if (!record || record.sent) return null;
  return LocalRun.open(record, store, sender(token)).catch(() => null);
}

async function records(student?: string): Promise<RunRecord[]> {
  const store = await paperStore();
  const keys = await store.keys().catch(() => [] as string[]);
  const wanted = keys.filter((k) => k.startsWith(student ? `run:${student}:` : "run:"));
  const list = await Promise.all(wanted.map((k) => store.get<RunRecord>(k).catch(() => null)));
  return list.filter((r): r is RunRecord => !!r);
}

/** A paper still being taken here: where the page goes when it is reloaded without a network. */
export async function unfinishedHere(): Promise<RunRecord | null> {
  return (
    (await records()).find(
      (r) =>
        r.status === "in_progress" && r.elapsed + Math.max(0, Date.now() - r.wall) < r.deadline,
    ) ?? null
  );
}

/** Send papers finished here whose answers the server does not have yet. Returns how many wait. */
export async function sendLeftovers(token: string, student: string): Promise<number> {
  let waiting = 0;
  for (const r of await records(student)) {
    const over = r.status !== "in_progress" || r.elapsed + Date.now() - r.wall >= r.deadline;
    if (!over) continue;
    const run = await resumeExam(token, student, r.assignmentId);
    if (run) {
      const done = await run.submit(15_000).catch(() => null);
      if (!done || done.waiting) {
        waiting += 1;
        continue;
      }
      await run.forget();
    } else await (await paperStore()).remove(runKey(student, r.assignmentId));
  }
  return waiting;
}

/**
 * Keep the exam page itself on the device, so reloading it without a network still works
 * (public/lam-bai-sw.js answers only for this page and the files it uses).
 */
export function keepPageReady() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  void (async () => {
    // loaded only when a question is shown as a picture: have it before the network goes
    await import("html-to-image").catch(() => undefined);
    await navigator.serviceWorker.register("/lam-bai-sw.js");
    const reg = await navigator.serviceWorker.ready;
    // give the screen a moment to load its own files, then keep them all
    await new Promise((res) => setTimeout(res, 3_000));
    const files = performance
      .getEntriesByType("resource")
      .map((e) => e.name)
      .filter((u) => /^https?:/.test(u));
    reg.active?.postMessage({ type: "keep", page: "/hoc-sinh", files });
  })().catch(() => undefined);
}
