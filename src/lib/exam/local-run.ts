// A paper running on the student's device ("kiểm tra không cần mạng"). It answers the exam screen
// exactly as the server would (same rules, same functions, same clock), so the screen does not
// know the difference, keeps everything on the device at every step, and sends what happened to
// the server whenever there is a connection.
import { answerComplete, questionFetchable, type StudentQuestion } from "./assignment";
import { editVerdict, editedCount } from "./anticheat";
import type { AttemptView } from "./attempt.functions";
import type { StudentAnswer } from "./grading";
import { decryptJson } from "./local-crypto";
import { LOCAL_BATCH, type LocalEvent } from "./local-events";
import { runKey, type PaperStore, type RunRecord } from "./local-store";
import { isNetworkError, withTimeout } from "./request";
import {
  skipStationStep,
  stationAnswer,
  stationPosition,
  stationTotalMs,
  stepAnswered,
  type StationItem,
} from "./station";

export interface SyncReply {
  status: AttemptView["status"];
  serverNow: string;
  score: number | null;
  correctCount: number | null;
}
export type SendEvents = (args: {
  attemptId: string;
  device: string;
  events: LocalEvent[];
}) => Promise<SyncReply>;

export interface Clocks {
  /** wall clock, may be changed by the user or jump after sleep */
  wall: () => number;
  /** never goes back, may stand still while the phone sleeps */
  steady: () => number;
}
const browserClocks: Clocks = { wall: () => Date.now(), steady: () => performance.now() };

const SYNC_MS = 12_000;
/** longest wait for the device's storage */
const STORE_MS = 6_000;
/**
 * Closed for longer than this counts as leaving the exam. The time is known to within one pulse
 * (5 s), so a page closed for under 10 s, a slip of the finger, never counts.
 */
export const CLOSED_MS = 15_000;
const LEAVE_KINDS = ["fullscreen_exit", "tab_hidden", "window_blur"] as const;
export type LeaveKind = (typeof LEAVE_KINDS)[number];

export class LocalRun {
  private questions: StudentQuestion[];
  private base: { elapsed: number; wall: number; steady: number };
  private busy: Promise<SyncReply | null> | null = null;
  private saving: Promise<void> | null = null;
  private unsaved = false;
  private last: SyncReply | null = null;
  private waiters: ((r: SyncReply) => void)[] = [];

  /** the page was closed this long, and when (ms since the start) */
  private closed: { ms: number; at: number };

  private constructor(
    private r: RunRecord,
    questions: StudentQuestion[],
    private store: PaperStore,
    private send: SendEvents,
    private clocks: Clocks,
  ) {
    this.questions = questions;
    const wall = clocks.wall();
    this.closed = { ms: Math.max(0, wall - r.wall), at: r.elapsed };
    // time went on while the page was closed (a clock set back never gives time back)
    this.base = {
      elapsed: r.elapsed + Math.max(0, wall - r.wall),
      wall,
      steady: clocks.steady(),
    };
  }

  static async open(
    record: RunRecord,
    store: PaperStore,
    send: SendEvents,
    clocks: Clocks = browserClocks,
  ): Promise<LocalRun> {
    const questions = await decryptJson<StudentQuestion[]>(record.body, record.key);
    return new LocalRun(record, questions, store, send, clocks);
  }

  /** The record of a paper that has just been started. */
  static record(args: {
    student: string;
    studentName: string;
    assignmentId: string;
    device: string;
    key: string;
    body: string;
    view: AttemptView;
    startedAt: string;
    wall: number;
  }): RunRecord {
    const { view, startedAt, wall, ...rest } = args;
    const n = view.kinds.length;
    const started = new Date(startedAt).getTime();
    return {
      ...rest,
      attemptId: view.id,
      view,
      startedAt,
      elapsed: Math.max(0, new Date(view.serverNow).getTime() - started),
      wall,
      answers: view.answers.length ? view.answers : Array.from({ length: n }, () => null),
      // taken up again on a device that had lost it: the first pass is what the server has
      firstPass: view.reachedIndex >= n ? view.answers : null,
      completedAt:
        view.reachedIndex >= n ? Math.max(0, new Date(view.serverNow).getTime() - started) : null,
      reached: view.reachedIndex,
      seconds: view.station?.seconds ?? null,
      skipped: Array.from({ length: n }, () => []),
      deadline: new Date(view.deadlineAt).getTime() - started,
      violations: view.violationCount,
      warned: view.editWarned,
      status: view.status,
      queue: [],
      sent: false,
    };
  }

  get attemptId() {
    return this.r.attemptId;
  }
  get finished() {
    return this.r.status !== "in_progress";
  }
  get sent() {
    return this.r.sent;
  }

  /** ms since the start of the attempt */
  elapsed(): number {
    const wall = this.clocks.wall() - this.base.wall;
    const steady = this.clocks.steady() - this.base.steady;
    // whole milliseconds, as in every time sent: a step ended now is over now, not 0.4 ms later
    return Math.floor(this.base.elapsed + Math.max(0, wall, steady));
  }
  private get started() {
    return new Date(this.r.startedAt).getTime();
  }
  private get serverNow() {
    return new Date(this.started + this.elapsed()).toISOString();
  }
  private items(): (StationItem & { kind: RunRecord["view"]["kinds"][number] })[] {
    return this.r.view.kinds.map((kind, i) => ({
      kind,
      stationSeconds: this.r.seconds?.[i] ?? [],
      stationSkipped: this.r.skipped[i] ?? [],
    }));
  }
  /** questions opened so far ("chạy trạm": wherever the clock has got to) */
  private reachedNow(): number {
    if (!this.r.seconds) return this.r.reached;
    const at = stationPosition(this.items(), 0, this.elapsed()).reachedIndex;
    this.r.reached = Math.max(this.r.reached, Math.min(at, this.r.view.kinds.length));
    return this.r.reached;
  }

  /**
   * Keep the paper on the device. The paper in memory is the one that counts: a phone whose
   * storage is full, slow or stuck must never stop the student, so this never fails, never waits
   * long, and what the student does never waits for it.
   */
  private persist(): Promise<void> {
    this.r = { ...this.r, elapsed: this.elapsed(), wall: this.clocks.wall() };
    this.unsaved = true;
    // one write after another, always the newest state, so an older one never lands last
    this.saving ??= (async () => {
      while (this.unsaved) {
        this.unsaved = false;
        const copy = this.r;
        await withTimeout(
          this.store.put(runKey(copy.student, copy.assignmentId), copy),
          STORE_MS,
        ).catch(() => undefined);
      }
    })().finally(() => {
      this.saving = null;
    });
    return this.saving;
  }

  private add(event: LocalEvent) {
    const q = [...this.r.queue];
    const prev = q[q.length - 1];
    // quick changes of one answer travel as the last of them (never one already being sent)
    if (
      event.type === "answer" &&
      prev?.type === "answer" &&
      prev.index === event.index &&
      q.length > this.sending
    )
      q.pop();
    q.push(event);
    this.r = { ...this.r, queue: q };
  }
  private sending = 0;

  // ---------- what the exam screen asks ----------

  view = async (): Promise<AttemptView> => {
    const r = this.r;
    return {
      ...r.view,
      status: r.status,
      serverNow: this.serverNow,
      deadlineAt: new Date(this.started + r.deadline).toISOString(),
      reachedIndex: this.reachedNow(),
      answers: r.answers,
      violationCount: r.violations,
      editWarned: r.warned,
      drop: null,
      retake: null,
      score: this.last?.score ?? null,
      correctCount: this.last?.correctCount ?? null,
      station: r.seconds ? { seconds: r.seconds, startedAt: r.startedAt } : null,
    };
  };

  question = async (index: number): Promise<StudentQuestion> => {
    if (this.finished) throw new Error("Bài làm đã kết thúc");
    if (!questionFetchable(index, this.reachedNow(), this.questions.length))
      throw new Error("Câu này chưa mở");
    return this.questions[index]!;
  };

  save = async (index: number, answer: StudentAnswer) => {
    if (this.finished) return this.outcome();
    const at = this.elapsed();
    const kind = this.r.view.kinds[index];
    if (at > this.r.deadline + 1_500) throw new Error("Đã hết giờ làm bài");
    if (!kind || index > this.reachedNow()) throw new Error("Câu này chưa mở");
    if (kind !== answer.kind) throw new Error("Câu trả lời không đúng dạng câu");
    this.take(index, answer, at);
    this.add({ type: "answer", at, index, answer });
    const warning = this.r.seconds ? false : this.afterAnswer(index, answer, at);
    void this.persist();
    void this.sync();
    return this.outcome(warning);
  };
  private outcome(editWarning = false) {
    return {
      reachedIndex: this.reachedNow(),
      completedAll: this.r.completedAt !== null,
      editWarning,
      status: this.r.status,
      drop: null,
    };
  }

  /** Put an answer in its place, as far as "chạy trạm" lets it. */
  private take(index: number, answer: StudentAnswer, at: number) {
    const answers = [...this.r.answers];
    if (this.r.seconds) {
      const kept = stationAnswer(this.items(), 0, at, index, answer, answers[index] ?? null);
      if (!kept) throw new Error("Đã hết thời gian của câu này");
      answers[index] = kept;
    } else answers[index] = answer;
    this.r = { ...this.r, answers };
  }

  /** Opening the next question, the end of the first pass, and the rule about changing answers. */
  private afterAnswer(index: number, answer: StudentAnswer, at: number): boolean {
    const r = this.r;
    const total = r.view.kinds.length;
    if (r.completedAt === null) {
      if (index !== r.reached || !answerComplete(answer)) return false;
      const reached = Math.min(r.reached + 1, total);
      const done = reached >= total;
      this.r = {
        ...r,
        reached,
        ...(done ? { completedAt: at, firstPass: [...r.answers] } : {}),
      };
      return false;
    }
    const verdict = editVerdict(
      {
        total,
        edited: editedCount(r.answers, r.firstPass ?? []),
        firstPassMs: r.completedAt,
        durationMs: r.deadline,
        warned: r.warned,
      },
      r.view.settings.editRule,
    );
    if (verdict === "warn") {
      const first = !r.warned;
      this.r = { ...r, warned: true };
      return first;
    }
    if (verdict === "cancel") this.r = { ...r, status: "cancelled_edit" };
    return false;
  }

  /** "Sang câu tiếp" */
  skip = async (stepNo: number, answer: StudentAnswer | null) => {
    const at = this.elapsed();
    const pos = this.r.seconds ? stationPosition(this.items(), 0, at) : null;
    if (!this.finished && pos?.step && pos.stepNo === stepNo) {
      const { index, statement } = pos.step;
      if (answer && stepAnswered(answer, statement)) this.take(index, answer, at);
      if (!stepAnswered(this.r.answers[index], statement))
        throw new Error("Em trả lời câu (ý) này rồi mới sang câu tiếp được");
      const seconds = skipStationStep(this.items(), 0, at)!;
      const skipped = this.r.skipped.map((s) => [...s]);
      skipped[index]![statement ?? 0] = true;
      this.add({ type: "skip", at, index, stepNo, answer: this.r.answers[index] ?? null });
      this.r = { ...this.r, seconds, skipped };
      this.r = { ...this.r, deadline: stationTotalMs(this.items()) };
      void this.persist();
      void this.sync();
    }
    return {
      status: this.r.status,
      serverNow: this.serverNow,
      deadlineAt: new Date(this.started + this.r.deadline).toISOString(),
      reachedIndex: this.reachedNow(),
      station: { seconds: this.r.seconds ?? [], startedAt: this.r.startedAt },
    };
  };

  /** The student opened the page again: having closed it for a while is leaving the exam. */
  reopened = async () => {
    const { ms, at } = this.closed;
    this.closed = { ms: 0, at: 0 };
    const counted = this.r.away || ms <= CLOSED_MS || this.elapsed() >= this.r.deadline;
    if (!counted) await this.leave("tab_hidden", ms, at);
    this.back();
  };
  /** back in the exam after leaving it */
  back = () => {
    this.r = { ...this.r, away: false };
    void this.persist();
  };

  leave = async (kind: LeaveKind, awayMs: number | null, at = this.elapsed()) => {
    const { maxWarnings } = this.r.view.settings;
    if (!this.finished) {
      const violations = this.r.violations + 1;
      this.add({ type: "leave", at, kind, awayMs });
      this.r = {
        ...this.r,
        away: true,
        violations,
        ...(violations > maxWarnings ? { status: "violation" as const } : {}),
      };
      void this.persist();
      void this.sync();
    }
    return { violationCount: this.r.violations, maxWarnings, status: this.r.status };
  };

  /** A question is in front of the student ("chạy trạm": the clock already tells). */
  opened = (index: number) => {
    if (this.finished || this.r.seconds) return;
    this.add({ type: "open", at: this.elapsed(), index });
    void this.persist();
    void this.sync();
  };

  /** Every few seconds: keep the time on the device, tell the server, never report a lost network. */
  pulse = async () => {
    if (!this.finished) void this.persist();
    void this.sync();
    return { status: this.r.status, serverNow: this.serverNow, drop: null };
  };

  /**
   * Hand in. Waits a little for the server's answer (the score); without a connection the paper
   * is closed here and `waiting` says it still has to be sent.
   */
  submit = async (waitMs = 8_000) => {
    if (!this.finished) {
      const at = this.elapsed();
      // as online: handed in when the clock reaches the end is still handed in
      const over = at > this.r.deadline + 5_000;
      this.add({ type: "finish", at });
      this.r = { ...this.r, status: over ? "timeout" : "submitted" };
      await this.persist();
    }
    const reply = await Promise.race([
      this.whenSent(),
      new Promise<null>((res) => setTimeout(() => res(null), waitMs)),
    ]);
    return reply
      ? { ...reply, waiting: false }
      : { status: this.r.status, score: null, correctCount: null, waiting: true };
  };

  /** Resolves once the server has the whole finished paper (or closed it itself). */
  whenSent(): Promise<SyncReply> {
    if (this.r.sent && this.last) return Promise.resolve(this.last);
    void this.sync();
    return new Promise((res) => this.waiters.push(res));
  }

  /** The server has everything: nothing is kept on the device any more. */
  async forget() {
    await this.saving;
    await this.store.remove(runKey(this.r.student, this.r.assignmentId)).catch(() => undefined);
  }

  // ---------- sending ----------

  /** Send what is waiting; one request at a time. Null when the server could not be reached. */
  sync(): Promise<SyncReply | null> {
    this.busy ??= this.flush().finally(() => {
      this.busy = null;
      this.sending = 0;
      // something happened meanwhile
      if (this.r.queue.length && this.lastOk) void this.sync();
    });
    return this.busy;
  }
  private lastOk = true;

  private async flush(): Promise<SyncReply | null> {
    try {
      let reply: SyncReply;
      do {
        const batch = this.r.queue.slice(0, LOCAL_BATCH);
        this.sending = batch.length;
        reply = await withTimeout(
          this.send({ attemptId: this.r.attemptId, device: this.r.device, events: batch }),
          SYNC_MS,
        );
        this.r = { ...this.r, queue: this.r.queue.slice(batch.length) };
        this.sending = 0;
        this.setClock(reply.serverNow);
        // over here but not there (the rules counted differently): hand in what the server has
        if (this.finished && reply.status === "in_progress" && !this.r.queue.length)
          this.add({ type: "finish", at: Math.min(this.elapsed(), this.r.deadline) });
        if (batch.length) void this.persist();
      } while (this.r.queue.length);
      this.lastOk = true;
      this.last = reply;
      if (reply.status !== "in_progress") {
        // the server closed it: handed in from here, or the teacher closed the exam
        this.r = { ...this.r, status: reply.status, sent: true };
        void this.persist();
        for (const w of this.waiters.splice(0)) w(reply);
      }
      return reply;
    } catch (e) {
      this.lastOk = false;
      // a refusal (another device has the paper, signed out) is tried again like a lost network:
      // what the student did stays on the device until the server takes it
      if (!isNetworkError(e)) console.warn("sync", e instanceof Error ? e.message : e);
      return null;
    }
  }

  /** The server knows how long it has been; the device's own clock may have been changed. */
  private setClock(serverNow: string) {
    const real = new Date(serverNow).getTime() - this.started;
    const off = real - this.elapsed();
    // behind by a little is only the time the reply took to get here
    if (this.finished || !Number.isFinite(real) || (off < 3_000 && off > -15_000)) return;
    this.base = {
      elapsed: Math.max(0, real),
      wall: this.clocks.wall(),
      steady: this.clocks.steady(),
    };
  }
}
