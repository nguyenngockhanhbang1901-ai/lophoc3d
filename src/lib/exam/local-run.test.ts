import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { QuestionBody } from "./questions";
import type { PaperStore, RunRecord } from "./local-store";

let db: FakeDb;
vi.mock("./db.server", () => ({ examDb: () => db, passwordKey: () => "test-secret" }));

const { beginAttempt, finishIfExpired, touchAttempt, loadAnswers, LATE_MS } =
  await import("./attempt.server");
const { applyLocalEvents, mixKey, openSeal, paperAccess, preparePaper } =
  await import("./local-paper.server");
const { closeAssignmentNow } = await import("./analysis.server");
const { decryptJson } = await import("./local-crypto");
const { LocalRun } = await import("./local-run");
const { SlowNetworkError } = await import("./request");
type AssignmentRow = import("./attempt.server").AssignmentRow;
type AttemptRow = import("./attempt.server").AttemptRow;
type AttemptView = import("./attempt.functions").AttemptView;

const OWNER = "aaaaaaaa-0000-4000-8000-000000000000";
const BANK = "bbbbbbbb-0000-4000-8000-000000000000";
const STUDENT = "cccccccc-0000-4000-8000-000000000000";
const T0 = new Date("2026-12-23T08:00:00+07:00").getTime();

function seed(settings: object = {}): AssignmentRow {
  db = new FakeDb();
  const bodies: QuestionBody[] = [
    ...[1, 2].map((i): QuestionBody => ({
      stem: `TN ${i}`,
      media: null,
      explanation: "",
      data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 1 },
    })),
    {
      stem: "ĐS",
      media: null,
      explanation: "",
      data: { kind: "tf", statements: ["1", "2", "3", "4"], correct: [true, true, false, false] },
    },
  ];
  bodies.forEach((body, i) =>
    db.rows("exam_questions").push({
      id: db.id(),
      owner_id: OWNER,
      bank_id: BANK,
      kind: body.data.kind,
      level: "nb",
      position: i + 1,
      hidden: false,
      body,
    }),
  );
  const a: AssignmentRow = {
    id: "dddddddd-0000-4000-8000-000000000000",
    owner_id: OWNER,
    class_id: "eeeeeeee-0000-4000-8000-000000000000",
    title: "15 phút",
    slots: [
      { bankId: BANK, kind: "mcq", level: null, points: 2 },
      { bankId: BANK, kind: "mcq", level: null, points: 2 },
      { bankId: BANK, kind: "tf", level: null, points: 6 },
    ],
    shuffle_options: false,
    shuffle_order: false,
    opens_at: new Date(T0).toISOString(),
    closes_at: new Date(T0 + 3600_000).toISOString(),
    duration_minutes: 10,
    max_attempts: 1,
    settings: { scale: 10, offline: true, ...settings },
  };
  db.rows("exam_assignments").push({ ...a });
  return a;
}
const STATION = { station: { enabled: true, mcq: 30, tf: 20, short: 30 } };
const row = (id: string) =>
  db.rows("exam_attempts").find((r) => r["id"] === id) as unknown as AttemptRow;

/** The phone: its own clock and storage, and a network that can be cut. */
function phone() {
  const kept = new Map<string, unknown>();
  const store: PaperStore = {
    get: async <T>(k: string) => (kept.get(k) as T | undefined) ?? null,
    put: async (k, v) => void kept.set(k, structuredClone(v)),
    remove: async (k) => void kept.delete(k),
    keys: async () => [...kept.keys()],
  };
  const net = { up: true, calls: 0, loseReply: false };
  const clock = { now: T0 };
  const send = async ({ attemptId, events }: Parameters<import("./local-run").SendEvents>[0]) => {
    net.calls += 1;
    if (!net.up) throw new TypeError("Failed to fetch");
    const done = await applyLocalEvents(row(attemptId), structuredClone(events), clock.now);
    if (net.loseReply) {
      net.loseReply = false;
      throw new SlowNetworkError();
    }
    return {
      status: done.status,
      serverNow: new Date(clock.now).toISOString(),
      score: done.score === null || done.score === undefined ? null : Number(done.score),
      correctCount: done.correct_count,
    };
  };
  const clocks = { wall: () => clock.now, steady: () => clock.now };
  const start = async (a: AssignmentRow) => {
    const paper = (await preparePaper(STUDENT, a, T0 - 3600_000))!;
    const seal = await openSeal(paper.sealed, STUDENT, a);
    const id = await beginAttempt(STUDENT, a, "Chrome", T0, "dev", seal);
    const access = await paperAccess(row(id), seal);
    const settings = (await import("./assignment")).readSettings(a.settings);
    const at = row(id);
    const view: AttemptView = {
      id,
      assignmentId: a.id,
      violationCount: 0,
      disconnectCount: 0,
      editWarned: false,
      drop: null,
      retake: null,
      title: a.title,
      status: "in_progress",
      serverNow: new Date(T0).toISOString(),
      deadlineAt: at.deadline_at,
      kinds: at.items.map((i) => i.kind),
      points: at.items.map((i) => i.points),
      reachedIndex: 0,
      answers: [],
      settings,
      score: null,
      correctCount: null,
      station: settings.station.enabled
        ? { seconds: at.items.map((i) => i.stationSeconds ?? []), startedAt: at.started_at }
        : null,
    };
    const record = LocalRun.record({
      student: "an01",
      studentName: "An",
      assignmentId: a.id,
      device: "d",
      key: access.key,
      body: access.body ?? paper.body,
      view,
      startedAt: at.started_at,
      wall: clock.now,
    });
    return { id, paper, access, run: await LocalRun.open(record, store, send, clocks) };
  };
  /** the page is closed and opened again */
  const reload = async () => LocalRun.open([...kept.values()][0] as RunRecord, store, send, clocks);
  return { net, clock, start, reload, kept, store };
}
const mc = (choice: number) => ({ kind: "mcq" as const, choice });

describe("mixing the paper ahead of time", () => {
  let a: AssignmentRow;
  beforeEach(() => {
    a = seed();
  });
  it("locks the questions until the start, and never carries the answers", async () => {
    const paper = (await preparePaper(STUDENT, a, T0 - 1000))!;
    expect(atob(paper.body.split(".")[1]!)).not.toContain("TN 1");
    expect(paper.sealed).not.toContain("questionId");
    const seal = (await openSeal(paper.sealed, STUDENT, a))!;
    const id = await beginAttempt(STUDENT, a, "Chrome", T0, "dev", seal);
    const access = await paperAccess(row(id), seal);
    expect(access.body).toBeNull(); // the device already has the questions
    const text = JSON.stringify(await decryptJson(paper.body, access.key));
    expect(text).toContain("TN 1");
    expect(text).not.toContain("correct");
    // nothing more to mix while it is being taken
    expect(await preparePaper(STUDENT, a, T0 + 1000)).toBeNull();
  });
  it("draws again when the exam changed or the paper is someone else's", async () => {
    const paper = (await preparePaper(STUDENT, a, T0 - 1000))!;
    expect(await openSeal(paper.sealed, OWNER, a)).toBeNull();
    expect(await openSeal(paper.sealed.slice(0, -6) + "AAAA==", STUDENT, a)).toBeNull();
    const changed = { ...a, slots: a.slots.slice(0, 2) };
    expect(await openSeal(paper.sealed, STUDENT, changed)).toBeNull();
    expect(await mixKey(changed, [], false, T0)).not.toBe(paper.mix);
    expect(await mixKey({ ...a, settings: { scale: 10 } }, [], false, T0)).toBeNull();
    // still starts, with questions sent along
    const id = await beginAttempt(STUDENT, changed, "Chrome", T0, "dev", null);
    expect((await paperAccess(row(id), null)).body).toBeTruthy();
  });
});

describe("a paper that goes on without a network", () => {
  it("takes every answer, survives a reload, and sends them once there is a network", async () => {
    const p = phone();
    const { id, run } = await p.start(seed());
    p.clock.now += 10_000;
    await run.save(0, mc(1));
    await run.sync();
    expect(await loadAnswers(id, 3)).toEqual([mc(1), null, null]); // at once, not at the end

    p.net.up = false;
    p.clock.now += 60_000;
    expect((await run.save(1, mc(3))).reachedIndex).toBe(2);
    expect((await run.question(2)).stem).toBe("ĐS");
    await expect(run.save(3, mc(1))).rejects.toThrow("chưa mở");
    p.clock.now += 60_000;
    expect((await run.pulse()).status).toBe("in_progress");
    expect((await loadAnswers(id, 3))[1]).toBeNull();

    const again = await p.reload();
    p.clock.now += 5_000;
    expect((await again.view()).answers[1]).toEqual(mc(3));
    expect(again.elapsed()).toBe(135_000);
    await again.save(1, mc(1));
    await again.save(2, { kind: "tf", choices: [true, true, false, false] });
    const out = await again.submit(10);
    expect(out).toMatchObject({ status: "submitted", waiting: true });
    expect(row(id).status).toBe("in_progress");

    p.net.up = true;
    p.clock.now += 20 * 60_000; // long after the time limit
    const clock = vi.spyOn(Date, "now").mockReturnValue(p.clock.now); // not today's date
    expect(await finishIfExpired(id)).toBeNull(); // still waited for
    clock.mockRestore();
    const reply = await again.whenSent();
    expect(reply).toMatchObject({ status: "submitted", score: 10 });
    expect(new Date(row(id).finished_at!).getTime()).toBe(T0 + 135_000);
  });

  it("is never cancelled for the lost connection, but the gap is noted", async () => {
    const p = phone();
    const { id } = await p.start(seed({ network: { shortMinutes: 0.25, freeDrops: 0 } }));
    const r = await touchAttempt(row(id), "dev", T0 + 6 * 60_000);
    expect(r.attempt.status).toBe("in_progress");
    expect(db.rows("exam_connection_events")).toHaveLength(1);
  });

  it("sends the same thing twice without counting it twice", async () => {
    const p = phone();
    const { id, run } = await p.start(seed({ maxWarnings: 2 }));
    p.net.loseReply = true;
    p.clock.now += 5_000;
    await run.leave("tab_hidden", null);
    await run.save(0, mc(1));
    await run.sync();
    await run.sync();
    expect(row(id).violation_count).toBe(1);
    // past the warnings the paper closes on the device, and on the server with the same count
    p.net.up = false;
    p.clock.now += 1_000;
    await run.leave("tab_hidden", null);
    p.clock.now += 1_000;
    expect((await run.leave("window_blur", null)).status).toBe("violation");
    await run.save(1, mc(1)); // ignored: closed
    await run.sync();
    p.net.up = true;
    expect((await run.whenSent()).status).toBe("violation");
    expect(row(id).violation_count).toBe(3);
    expect((await loadAnswers(id, 3))[1]).toBeNull();
  });

  it("still counts answers given in time when the teacher closed the exam meanwhile", async () => {
    const a = seed();
    const p = phone();
    const { id, run } = await p.start(a);
    p.net.up = false;
    p.clock.now += 30_000;
    await run.save(0, mc(1));
    await run.save(1, mc(1));
    await closeAssignmentNow(OWNER, a.id, T0 + 60_000);
    expect(row(id).status).toBe("timeout");
    expect(Number(row(id).score)).toBe(0);
    p.net.up = true;
    p.clock.now = T0 + 90_000;
    await run.sync();
    expect(Number(row(id).score)).toBe(4);
    expect(run.finished).toBe(true);
  });

  it("collects what it has when nothing comes for a day", async () => {
    const p = phone();
    const { id } = await p.start(seed());
    db.rows("exam_attempts")[0]!["deadline_at"] = new Date(
      Date.now() - LATE_MS - 9e3,
    ).toISOString();
    expect((await finishIfExpired(id))?.status).toBe("timeout");
  });
});

describe("when each question was opened", () => {
  it("is kept without a network, and the teacher sees the one left blank", async () => {
    const p = phone();
    const { id, run } = await p.start(seed());
    p.net.up = false;
    run.opened(0);
    p.clock.now += 10_000;
    await run.save(0, mc(1));
    p.clock.now += 5_000;
    run.opened(1);
    p.clock.now += 24_000;
    await run.submit(10);
    p.net.up = true;
    await run.whenSent();
    const { teacherAttemptDetail } = await import("./review.server");
    const d = await teacherAttemptDetail(OWNER, id);
    const at = (s: number) => new Date(T0 + s * 1000).toISOString();
    expect(d.timeline.map((e) => [Date.parse(e.at) - T0, e.kind])).toEqual([
      [0, "start"],
      [0, "open"],
      [10_000, "answer"],
      [15_000, "open"],
      [39_000, "blank"],
      [39_000, "finish"],
    ]);
    expect(d.blanks).toEqual([
      { index: 1, statements: [], openedAt: at(15), closedAt: at(39), why: "end" },
      { index: 2, statements: [], openedAt: null, closedAt: null, why: "unseen" },
    ]);
    // a mark is never taken for an answer
    expect(await loadAnswers(id, 3)).toEqual([mc(1), null, null]);
  });
});

describe("closing the page and opening it again", () => {
  it("counts as leaving once it was closed for a while, a quick reload does not", async () => {
    const p = phone();
    const { id, run } = await p.start(seed({ maxWarnings: 1 }));
    p.net.up = false;
    p.clock.now += 5_000;
    await run.pulse();
    p.clock.now += 8_000;
    const quick = await p.reload();
    await quick.reopened();
    expect((await quick.view()).violationCount).toBe(0);
    await quick.pulse();

    p.clock.now += 40_000;
    const slow = await p.reload();
    await slow.reopened();
    await slow.reopened(); // asked twice, counted once
    expect((await slow.view()).violationCount).toBe(1);
    expect(slow.finished).toBe(false);

    // left first (counted), then the phone closed the page: still one time
    p.clock.now += 1_000;
    const last = await slow.leave("tab_hidden", null);
    expect(last.status).toBe("violation");
    await slow.sync();
    p.net.up = true;
    expect((await slow.whenSent()).status).toBe("violation");
    expect(row(id).violation_count).toBe(2);
  });

  it("does not count twice when the student had left before the page was closed", async () => {
    const p = phone();
    const { run } = await p.start(seed());
    p.clock.now += 5_000;
    await run.leave("tab_hidden", null);
    p.clock.now += 60_000;
    const again = await p.reload();
    await again.reopened();
    expect((await again.view()).violationCount).toBe(1);
    // came back, closed the page: that is another time
    await again.pulse();
    p.clock.now += 60_000;
    const third = await p.reload();
    await third.reopened();
    expect((await third.view()).violationCount).toBe(2);
  });
});

describe("chạy trạm without a network", () => {
  it("moves on, never goes back, and the server ends up with the same paper", async () => {
    const p = phone();
    const { id, run } = await p.start(seed(STATION));
    p.net.up = false;
    p.clock.now += 5_000;
    await expect(run.skip(0, null)).rejects.toThrow("trả lời");
    const moved = await run.skip(0, mc(1));
    expect(moved.station.seconds[0]).toEqual([5]);
    expect(moved.reachedIndex).toBe(1);
    await expect(run.save(0, mc(2))).rejects.toThrow("hết thời gian"); // over: no going back
    p.clock.now += 31_600; // question 2 runs out by itself, unanswered
    const tf = (choices: (boolean | null)[]) => ({ kind: "tf" as const, choices });
    await run.save(2, tf([true, null, null, null]));
    await run.skip(2, tf([true, null, null, null]));
    p.clock.now += 1_000;
    // statement a is over: only b takes the change
    await run.save(2, tf([false, true, null, null]));
    expect((await run.view()).answers[2]).toEqual(tf([true, true, null, null]));
    p.clock.now += 80_000;
    expect(await run.submit(10)).toMatchObject({ status: "timeout", waiting: true });
    p.net.up = true;
    const reply = await run.whenSent();
    expect(reply.status).toBe("timeout");
    expect(await loadAnswers(id, 3)).toEqual([mc(1), null, tf([true, true, null, null])]);
    const view = await run.view();
    expect(row(id).items.map((i) => i.stationSeconds)).toEqual(view.station!.seconds);
    expect(row(id).deadline_at).toBe(view.deadlineAt);
  });

  it("goes on at the first tap when the phone's storage is stuck or full", async () => {
    for (const put of [
      () => new Promise<void>(() => undefined),
      () => Promise.reject(new DOMException("full", "QuotaExceededError")),
    ]) {
      const p = phone();
      const { run } = await p.start(seed(STATION));
      p.net.up = false;
      p.store.put = put;
      p.clock.now += 5_000.6;
      await run.save(0, mc(2));
      const moved = await run.skip(0, mc(1));
      // over at the very moment it was tapped, not a fraction of a millisecond later
      const at = new Date(moved.serverNow).getTime() - T0;
      expect(at).toBeGreaterThanOrEqual(moved.station.seconds[0]![0]! * 1000);
      expect(moved.reachedIndex).toBe(1);
      expect(await run.pulse()).toMatchObject({ status: "in_progress", drop: null });
      expect((await run.view()).answers[0]).toEqual(mc(1));
    }
  });

  it("gives no time back when the phone's clock is set back", async () => {
    const p = phone();
    const { run } = await p.start(seed(STATION));
    p.clock.now += 40_000;
    await run.pulse();
    p.net.up = false;
    p.clock.now -= 3600_000;
    const again = await p.reload();
    expect(again.elapsed()).toBe(40_000);
  });
});
