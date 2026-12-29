import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { QuestionBody } from "./questions";

let db: FakeDb;
vi.mock("./db.server", () => ({ examDb: () => db }));

const {
  beginAttempt,
  recordAnswer,
  finishAttempt,
  finishIfExpired,
  touchAttempt,
  reportViolation,
  GRACE_MS,
  stationReached,
  skipStation,
} = await import("./attempt.server");
const { teacherAttemptDetail, teacherAssignmentReport, studentHistory, studentReview } =
  await import("./review.server");
const { teacherRace, openAssignmentNow } = await import("./race.server");
const { questionAnalysis, closeAssignmentNow } = await import("./analysis.server");
type AssignmentRow = import("./attempt.server").AssignmentRow;
type AttemptRow = import("./attempt.server").AttemptRow;

const OWNER = "aaaaaaaa-0000-4000-8000-000000000000";
const BANK = "bbbbbbbb-0000-4000-8000-000000000000";
const STUDENT = "cccccccc-0000-4000-8000-000000000000";
const T0 = new Date("2026-11-27T08:00:00+07:00").getTime();

const mcq = (i: number): QuestionBody => ({
  stem: `TN ${i}`,
  media: null,
  explanation: "",
  data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 1 },
});
const tf: QuestionBody = {
  stem: "ĐS",
  media: null,
  explanation: "",
  data: { kind: "tf", statements: ["1", "2", "3", "4"], correct: [true, true, false, false] },
};
const short: QuestionBody = {
  stem: "TLN",
  media: null,
  explanation: "",
  data: { kind: "short", mode: "number", answers: ["2,5"], tolerance: null },
};

function seed(): AssignmentRow {
  db = new FakeDb();
  db.uniques.push({
    table: "exam_attempts",
    columns: ["assignment_id", "student_id"],
    where: (r) => r["status"] === "in_progress",
  });
  const add = (body: QuestionBody, position: number) =>
    db.rows("exam_questions").push({
      id: db.id(),
      owner_id: OWNER,
      bank_id: BANK,
      kind: body.data.kind,
      level: "nb",
      position,
      hidden: false,
      body,
    });
  [1, 2, 3, 4].forEach((i) => add(mcq(i), i));
  add(tf, 5);
  add(short, 6);
  const assignment: AssignmentRow = {
    id: "dddddddd-0000-4000-8000-000000000000",
    owner_id: OWNER,
    class_id: "eeeeeeee-0000-4000-8000-000000000000",
    title: "15 phút",
    slots: [
      { bankId: BANK, kind: "mcq", level: null, points: 0.25 },
      { bankId: BANK, kind: "mcq", level: null, points: 0.25 },
      { bankId: BANK, kind: "tf", level: null, points: 1 },
      { bankId: BANK, kind: "short", level: null, points: 0.5 },
    ],
    shuffle_options: true,
    shuffle_order: false,
    opens_at: new Date(T0).toISOString(),
    closes_at: new Date(T0 + 3600_000).toISOString(),
    duration_minutes: 15,
    max_attempts: 1,
    settings: { scale: 10 },
  };
  db.rows("exam_assignments").push({ ...assignment });
  return assignment;
}

const attempt = (id: string) =>
  db.rows("exam_attempts").find((r) => r["id"] === id) as unknown as AttemptRow;

describe("attempt engine", () => {
  let a: AssignmentRow;
  beforeEach(() => {
    a = seed();
  });

  it("lets only phones start a phone-only assignment", async () => {
    a.settings = { ...(a.settings as object), devices: "phone" };
    await expect(
      beginAttempt(STUDENT, a, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130", T0 + 60_000),
    ).rejects.toThrow("chỉ được làm trên điện thoại");
    const id = await beginAttempt(
      STUDENT,
      a,
      "Mozilla/5.0 (Linux; Android 14; SM-A145F) Chrome/130 Mobile Safari/537.36",
      T0 + 60_000,
    );
    expect(id).toBeTruthy();
  });

  it("checks the device again when a paper moves to another device", async () => {
    const { deviceRefusal } = await import("./attempt.server");
    expect(deviceRefusal({ devices: "phone" }, "Mozilla/5.0 (Windows NT 10.0)")).toMatch(
      "điện thoại",
    );
    expect(deviceRefusal({ devices: "phone" }, "Mozilla/5.0 (iPhone) Mobile")).toBeNull();
    expect(deviceRefusal({ devices: "computer" }, "Mozilla/5.0 (iPhone) Mobile")).toMatch(
      "máy tính",
    );
    expect(deviceRefusal({}, "anything")).toBeNull();
  });

  it("respects the opening window and the number of attempts", async () => {
    await expect(beginAttempt(STUDENT, a, "", T0 - 1000)).rejects.toThrow("chưa đến giờ mở");
    await expect(beginAttempt(STUDENT, a, "", T0 + 3600_000)).rejects.toThrow("đã đóng");
    const id = await beginAttempt(STUDENT, a, "", T0 + 60_000);
    // opening again while it runs resumes the same paper
    expect(await beginAttempt(STUDENT, a, "", T0 + 120_000)).toBe(id);
    const row = attempt(id);
    expect(row.items.map((i) => i.kind)).toEqual(["mcq", "mcq", "tf", "short"]);
    expect(new Set(row.items.map((i) => i.questionId)).size).toBe(4);
    expect(new Date(row.deadline_at).getTime()).toBe(T0 + 60_000 + 15 * 60_000);
    await finishAttempt(row, "submitted");
    await expect(beginAttempt(STUDENT, a, "", T0 + 130_000)).rejects.toThrow("hết số lần");
  });

  it("opens questions one at a time, grades with the student's option order, and stops after the deadline", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0);
    const t = T0 + 60_000;
    const row = () => attempt(id);
    await expect(recordAnswer(row(), 1, { kind: "mcq", choice: 0 }, t)).rejects.toThrow("chưa mở");
    // pick the displayed option that is really "b" (index 1 in the stored question)
    const right0 = row().items[0]!.optionOrder!.indexOf(1);
    expect((await recordAnswer(row(), 0, { kind: "mcq", choice: right0 }, t)).reachedIndex).toBe(1);
    const wrong1 = row().items[1]!.optionOrder!.indexOf(0);
    await recordAnswer(row(), 1, { kind: "mcq", choice: wrong1 }, t);
    // partial true/false does not open the next question
    expect(
      (await recordAnswer(row(), 2, { kind: "tf", choices: [true, true, null, null] }, t))
        .reachedIndex,
    ).toBe(2);
    await expect(recordAnswer(row(), 2, { kind: "short", text: "1" } as never, t)).rejects.toThrow(
      "không đúng dạng",
    );
    expect(
      (await recordAnswer(row(), 2, { kind: "tf", choices: [true, true, false, true] }, t))
        .reachedIndex,
    ).toBe(3);
    const last = await recordAnswer(row(), 3, { kind: "short", text: "2.50" }, t);
    expect(last).toMatchObject({ reachedIndex: 4, completedAll: true, editWarning: false });
    expect(row().completed_all_at).not.toBeNull();
    expect(db.rows("exam_answers").every((r) => r["answer_at_completion"] !== undefined)).toBe(
      true,
    );
    expect(db.rows("exam_answer_events")).toHaveLength(5);
    // going back to change an answer is allowed
    await recordAnswer(
      row(),
      1,
      { kind: "mcq", choice: row().items[1]!.optionOrder!.indexOf(1) },
      t,
    );
    await expect(
      recordAnswer(row(), 0, { kind: "mcq", choice: 0 }, T0 + 15 * 60_000 + GRACE_MS + 1),
    ).rejects.toThrow("hết giờ");

    const done = await finishAttempt(row(), "submitted");
    // 0.25 + 0.25 + 1·0.5 + 0.5 = 1.5 of 2 points → 7.5 / 10
    expect(done?.score).toBe(7.5);
    expect(done?.correct_count).toBe(3);
    expect(await finishAttempt(row(), "submitted")).toBeNull();
    await expect(recordAnswer(row(), 0, { kind: "mcq", choice: 0 }, t)).rejects.toThrow("kết thúc");
  });

  it("keeps the answer that arrived last when quick taps finish out of order", async () => {
    // the 01/12 case: choice 3, then 2 (request starts 36.893 s), then 1 (starts 37.051 s), but
    // the request for 2 finished last and used to overwrite 1
    const id = await beginAttempt(STUDENT, a, "", T0);
    const row = () => attempt(id);
    const t = T0 + 60_000;
    const saved = () =>
      db.rows("exam_answers").find((r) => r["item_index"] === 0)!["answer"] as { choice: number };
    await recordAnswer(row(), 0, { kind: "mcq", choice: 3 }, t);
    await recordAnswer(row(), 0, { kind: "mcq", choice: 1 }, t + 158);
    await recordAnswer(row(), 0, { kind: "mcq", choice: 2 }, t + 1);
    expect(saved().choice).toBe(1);
    // every tap is still in the log
    expect(
      db.rows("exam_answer_events").map((r) => (r["answer"] as { choice: number }).choice),
    ).toEqual([3, 1, 2]);
    // a first answer that arrives after a later one does not replace it either
    await recordAnswer(row(), 1, { kind: "mcq", choice: 0 }, t + 500);
    await recordAnswer(row(), 1, { kind: "mcq", choice: 2 }, t + 400);
    expect(
      (db.rows("exam_answers").find((r) => r["item_index"] === 1)!["answer"] as { choice: number })
        .choice,
    ).toBe(0);
  });

  it("collects the paper when time runs out", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0);
    db.rows("exam_attempts")[0]!["deadline_at"] = new Date(
      Date.now() - GRACE_MS - 1000,
    ).toISOString();
    const closed = await finishIfExpired(id);
    expect(closed?.status).toBe("timeout");
    expect(closed?.score).toBe(0);
  });
});

describe("anti-cheat", () => {
  let a: AssignmentRow;
  const DEV = "device-1";
  beforeEach(() => {
    a = seed();
  });

  async function answerAll(id: string, t: number) {
    const row = () => attempt(id);
    await recordAnswer(row(), 0, { kind: "mcq", choice: 0 }, t);
    await recordAnswer(row(), 1, { kind: "mcq", choice: 0 }, t);
    await recordAnswer(row(), 2, { kind: "tf", choices: [true, true, true, true] }, t);
    await recordAnswer(row(), 3, { kind: "short", text: "1" }, t);
  }

  it("keeps the paper on one device until it falls silent", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0, DEV);
    await expect(touchAttempt(attempt(id), "device-2", T0 + 10_000)).rejects.toThrow(
      "thiết bị khác",
    );
    const r = await touchAttempt(attempt(id), DEV, T0 + 10_000);
    expect(r.drop).toBeNull();
    // the first device goes quiet for 40 s: the second takes over, and that is a drop
    const taken = await touchAttempt(attempt(id), "device-2", T0 + 50_000);
    expect(taken.attempt.session_hash).toBe("device-2");
    expect(taken.drop?.outcome).toBe("continue");
    expect(db.rows("exam_violations").map((v) => v["kind"])).toEqual(["second_device"]);
  });

  it("applies the network rule to lost connections", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0, DEV);
    // 1 minute: carry on
    let r = await touchAttempt(attempt(id), DEV, T0 + 60_000);
    expect(r.drop).toMatchObject({ dropNumber: 1, outcome: "continue" });
    expect(r.attempt.disconnect_count).toBe(1);
    // 4 minutes: new exam, not counted
    r = await touchAttempt(attempt(id), DEV, T0 + 5 * 60_000);
    expect(r.drop?.outcome).toBe("new_exam");
    expect(r.attempt.status).toBe("cancelled_network");
    expect(r.attempt.counts_toward_attempts).toBe(false);
    // graded on the answers it saved (none here), the teacher decides whether it counts
    expect(Number(r.attempt.score)).toBe(0);
    // a fresh paper is allowed even though max_attempts is 1
    const next = await beginAttempt(STUDENT, a, "", T0 + 5 * 60_000 + 1000, DEV);
    expect(next).not.toBe(id);
    // 6 minutes: new exam, counted
    r = await touchAttempt(attempt(next), DEV, T0 + 11 * 60_000 + 2000);
    expect(r.drop).toMatchObject({ dropNumber: 3, outcome: "new_exam_counted" });
    expect(r.attempt.counts_toward_attempts).toBe(true);
    expect(db.rows("exam_connection_events")).toHaveLength(3);
    // two cancellations so far: the second automatic retake is still allowed
    await expect(beginAttempt(STUDENT, a, "", T0 + 12 * 60_000, DEV)).resolves.toBeTruthy();
  });

  it("charges nobody when the whole class falls silent at once: the server stood still", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0, DEV);
    await touchAttempt(attempt(id), DEV, T0 + 60_000 - 50_000);
    const mates = Array.from({ length: 6 }, (_, i) => ({
      ...attempt(id),
      id: `mate-${i}`,
      student_id: `s-${i}`,
      last_heartbeat_at: new Date(T0 + 9_000 + i * 300).toISOString(),
    }));
    db.rows("exam_attempts").push(...(mates as never[]));
    // everybody comes back within a few seconds, long after "a lost connection"
    let r = await touchAttempt(attempt(id), DEV, T0 + 100_000);
    expect(r.drop).toBeNull();
    for (const [i, m] of mates.entries()) {
      r = await touchAttempt(attempt(m.id), DEV, T0 + 100_500 + i * 300);
      expect(r.drop).toBeNull();
    }
    expect(db.rows("exam_connection_events")).toHaveLength(0);
    // one student alone is still a lost connection
    for (const m of [...mates.slice(1), { id }])
      attempt(m.id).last_heartbeat_at = new Date(T0 + 299_000).toISOString();
    r = await touchAttempt(attempt("mate-0"), DEV, T0 + 300_000);
    expect(r.drop?.outcome).toBe("new_exam");
  });

  it("stops automatic retakes after the limit", async () => {
    a.settings = { scale: 10, autoRetakes: 1 };
    db.rows("exam_assignments")[0]!["settings"] = a.settings;
    const first = await beginAttempt(STUDENT, a, "", T0, DEV);
    await finishAttempt(attempt(first), "cancelled_edit", { counts: true, now: T0 + 1000 });
    const second = await beginAttempt(STUDENT, a, "", T0 + 2000, DEV);
    await finishAttempt(attempt(second), "cancelled_network", { counts: false, now: T0 + 3000 });
    await expect(beginAttempt(STUDENT, a, "", T0 + 4000, DEV)).rejects.toThrow("giáo viên");
  });

  it("refuses phones when the exam is for computers only", async () => {
    a.settings = { scale: 10, devices: "computer" };
    await expect(
      beginAttempt(STUDENT, a, "Mozilla/5.0 (Linux; Android 14)", T0 + 1000, DEV),
    ).rejects.toThrow("máy tính");
  });

  it("collects the paper after too many violations", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0, DEV);
    for (let i = 1; i <= 3; i++) {
      const r = await reportViolation(attempt(id), "tab_hidden", 2000, T0 + i * 1000);
      expect(r).toMatchObject({ violationCount: i, maxWarnings: 3, status: "in_progress" });
    }
    const r = await reportViolation(attempt(id), "fullscreen_exit", null, T0 + 5000);
    expect(r.status).toBe("violation");
    expect(attempt(id).score).not.toBeNull();
    await expect(beginAttempt(STUDENT, a, "", T0 + 6000, DEV)).rejects.toThrow("vi phạm");
  });

  it("warns once, then cancels a fast paper whose answers keep changing", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0, DEV);
    const t = T0 + 60_000; // 1 of 15 minutes: fast, limit 50% of 4 questions
    await answerAll(id, t);
    const row = () => attempt(id);
    let r = await recordAnswer(row(), 0, { kind: "mcq", choice: 1 }, t);
    // 1 changed; a second change would reach 50% but not exceed it → still fine
    expect(r).toMatchObject({ editWarning: false, status: "in_progress" });
    r = await recordAnswer(row(), 1, { kind: "mcq", choice: 1 }, t);
    // 2 of 4 changed: one more would cross 50% → warning
    expect(r.editWarning).toBe(true);
    expect(row().edit_warned_at).not.toBeNull();
    // changing back an answer is not an edit
    r = await recordAnswer(row(), 1, { kind: "mcq", choice: 0 }, t);
    expect(r.status).toBe("in_progress");
    r = await recordAnswer(row(), 1, { kind: "mcq", choice: 2 }, t);
    expect(r).toMatchObject({ editWarning: false, status: "in_progress" });
    r = await recordAnswer(row(), 3, { kind: "short", text: "2" }, t);
    expect(r.status).toBe("cancelled_edit");
    expect(row().counts_toward_attempts).toBe(true);
    expect(row().edit_count).toBe(3);
    // a new exam follows automatically
    expect(await beginAttempt(STUDENT, a, "", t + 1000, DEV)).not.toBe(id);
  });

  it("opens one more attempt with a teacher's permission, then uses it up", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0, DEV);
    for (let i = 1; i <= 4; i++) await reportViolation(attempt(id), "tab_hidden", null, T0 + i);
    expect(attempt(id).status).toBe("violation");
    await expect(beginAttempt(STUDENT, a, "", T0 + 10_000, DEV)).rejects.toThrow("vi phạm");
    const grant = {
      id: db.id(),
      assignment_id: a.id,
      student_id: STUDENT,
      owner_id: OWNER,
      reason: "",
      expires_at: new Date(T0 + 3600_000).toISOString(),
      created_at: new Date(T0).toISOString(),
      used_at: null,
      used_attempt_id: null,
      revoked_at: null,
    };
    db.rows("exam_retake_grants").push({ ...grant, expires_at: new Date(T0).toISOString() });
    // an expired permission does nothing
    await expect(beginAttempt(STUDENT, a, "", T0 + 10_000, DEV)).rejects.toThrow("vi phạm");
    db.rows("exam_retake_grants").push(grant);
    const next = await beginAttempt(STUDENT, a, "", T0 + 20_000, DEV);
    expect(next).not.toBe(id);
    const used = db.rows("exam_retake_grants").find((g) => g["id"] === grant.id)!;
    expect(used["used_attempt_id"]).toBe(next);
    await finishAttempt(attempt(next), "submitted", { now: T0 + 30_000 });
    await expect(beginAttempt(STUDENT, a, "", T0 + 40_000, DEV)).rejects.toThrow();
  });
});

describe("looking back at attempts", () => {
  it("gives the teacher the detail and report, and the student a review when allowed", async () => {
    const a = seed();
    db.rows("exam_students").push({
      id: STUDENT,
      class_id: a.class_id,
      full_name: "Nguyễn Văn An",
      username: "annv0001",
      student_code: null,
    });
    const id = await beginAttempt(STUDENT, a, "Chrome", T0, "dev");
    const row = () => attempt(id);
    await recordAnswer(row(), 0, { kind: "mcq", choice: 0 }, T0 + 10_000);
    await recordAnswer(row(), 1, { kind: "mcq", choice: 0 }, T0 + 20_000);
    await recordAnswer(row(), 2, { kind: "tf", choices: [true, true, false, false] }, T0 + 30_000);
    await recordAnswer(row(), 3, { kind: "short", text: "2,5" }, T0 + 40_000);
    await recordAnswer(row(), 0, { kind: "mcq", choice: 1 }, T0 + 50_000);
    await reportViolation(row(), "tab_hidden", null, T0 + 55_000);
    await finishAttempt(row(), "submitted", { now: T0 + 60_000 });

    await expect(teacherAttemptDetail("someone-else", id)).rejects.toThrow();
    const d = await teacherAttemptDetail(OWNER, id);
    expect(d.questions).toHaveLength(4);
    expect(d.questions[2]!.share).toBe(1);
    expect(d.log.filter((l) => l.afterCompletion)).toHaveLength(1);
    expect(d.timeline.map((e) => e.kind)).toContain("violation");
    expect(d.timeline.at(-1)!.kind).toBe("finish");

    expect(d.blanks).toEqual([]);

    const r = await teacherAssignmentReport(OWNER, a.id);
    expect(r.attempts).toHaveLength(1);
    expect(r.edits).toHaveLength(1);
    expect(r.incidents.map((i) => i.kind)).toEqual(["tab_hidden"]);
    expect(r.students[0]!.fullName).toBe("Nguyễn Văn An");

    // review is off by default
    let h = await studentHistory(STUDENT, T0 + 70_000);
    expect(h[0]).toMatchObject({ attemptId: id, canReview: false, reviewFrom: null });
    await expect(studentReview(STUDENT, id, T0 + 70_000)).rejects.toThrow("không cho xem");
    db.rows("exam_assignments")[0]!["settings"] = { scale: 10, review: "after_close" };
    h = await studentHistory(STUDENT, T0 + 70_000);
    expect(h[0]!.reviewFrom).toBe(a.closes_at);
    const rv = await studentReview(STUDENT, id, T0 + 3600_000);
    expect(rv.questions[3]!.correct).toEqual({ kind: "short", answers: ["2,5"] });
    expect(rv.keyHidden).toBe(false);
    await expect(studentReview("other", id, T0 + 3600_000)).rejects.toThrow();

    // "paper": the student's own answers right away, but no key, points or solution leave the server
    db.rows("exam_assignments")[0]!["settings"] = { scale: 10, review: "paper" };
    h = await studentHistory(STUDENT, T0 + 70_000);
    expect(h[0]).toMatchObject({ canReview: true, reviewFrom: null });
    const paper = await studentReview(STUDENT, id, T0 + 70_000);
    expect(paper.keyHidden).toBe(true);
    for (const q of paper.questions) {
      expect(q.hidden).toBe(true);
      expect(q).toMatchObject({ share: 0, earned: 0, points: 0, explanation: "" });
      expect(JSON.stringify(q.correct)).not.toMatch(/true|false|\d/);
    }
    expect(paper.questions[3]!.correct).toEqual({ kind: "short", answers: [] });
    expect(paper.questions.some((q) => q.answer !== null)).toBe(true);

    // "paper_then_key": the paper alone while open, the key once the assignment closes
    db.rows("exam_assignments")[0]!["settings"] = { scale: 10, review: "paper_then_key" };
    const open = await studentReview(STUDENT, id, T0 + 70_000);
    expect(open.keyHidden).toBe(true);
    expect(open.keyFrom).toBe(a.closes_at);
    expect(open.questions[3]!.correct).toEqual({ kind: "short", answers: [] });
    const closed = await studentReview(STUDENT, id, Date.parse(a.closes_at) + 1);
    expect(closed.keyHidden).toBe(false);
    expect(closed.keyFrom).toBeNull();
    expect(closed.questions[3]!.correct).toEqual({ kind: "short", answers: ["2,5"] });
  });
});

describe("teacher's live ranking and handing out early", () => {
  it("ranks by each student's own time and switches to correct answers at the end", async () => {
    const a = seed();
    const S2 = "cccccccc-0000-4000-8000-000000000002";
    db.rows("exam_students").push(
      { id: STUDENT, class_id: a.class_id, full_name: "Học sinh 1" },
      { id: S2, class_id: a.class_id, full_name: "Học sinh 2" },
    );
    const row = (id: string) => db.rows("exam_attempts").find((r) => r["id"] === id) as never;
    // hs1 starts at 8:00 and finishes câu 1 at 8:02; hs2 starts at 8:02, finishes it at 8:03
    const p1 = await beginAttempt(STUDENT, a, "", T0, "d1");
    const p2 = await beginAttempt(S2, a, "", T0 + 120_000, "d2");
    await recordAnswer(row(p1), 0, { kind: "mcq", choice: 0 }, T0 + 120_000);
    await recordAnswer(row(p2), 0, { kind: "mcq", choice: 0 }, T0 + 180_000);
    let board = await teacherRace(OWNER, a.id, T0 + 200_000);
    expect(board).toMatchObject({ mode: "live", working: 2, classSize: 2, notStarted: 0 });
    expect(board.lanes.map((l) => l.fullName)).toEqual(["Học sinh 2", "Học sinh 1"]);
    await expect(teacherRace("someone", a.id)).rejects.toThrow();

    await finishAttempt(row(p1), "submitted", { now: T0 + 300_000 });
    board = await teacherRace(OWNER, a.id, T0 + 310_000);
    expect(board.mode).toBe("live");
    await finishAttempt(row(p2), "submitted", { now: T0 + 400_000 });
    board = await teacherRace(OWNER, a.id, T0 + 410_000);
    expect(board.mode).toBe("final");
    expect(board.lanes.every((l) => l.finished)).toBe(true);
  });

  it("opens a scheduled assignment now and keeps the closing time", async () => {
    const a = seed();
    const row = db.rows("exam_assignments")[0]!;
    row["opens_at"] = new Date(T0 + 3600_000).toISOString();
    row["closes_at"] = new Date(T0 + 7200_000).toISOString();
    await expect(openAssignmentNow("someone", a.id, T0)).rejects.toThrow();
    const r = await openAssignmentNow(OWNER, a.id, T0);
    expect(r.changed).toBe(true);
    expect(row["opens_at"]).toBe(new Date(T0).toISOString());
    expect(row["closes_at"]).toBe(new Date(T0 + 7200_000).toISOString());
    expect((await openAssignmentNow(OWNER, a.id, T0 + 1000)).changed).toBe(false);
  });
});

describe("per-question statistics and closing early", () => {
  it("closes now, collects the paper being written and counts each question", async () => {
    const a = seed();
    const S2 = "cccccccc-0000-4000-8000-000000000002";
    db.rows("exam_students").push(
      { id: STUDENT, class_id: a.class_id, full_name: "An" },
      { id: S2, class_id: a.class_id, full_name: "Bình" },
    );
    const row = (id: string) => db.rows("exam_attempts").find((r) => r["id"] === id) as never;
    const p1 = await beginAttempt(STUDENT, a, "", T0, "d1");
    const p2 = await beginAttempt(S2, a, "", T0 + 1000, "d2");
    await recordAnswer(row(p1), 0, { kind: "mcq", choice: 0 }, T0 + 10_000);
    await finishAttempt(row(p1), "submitted", { now: T0 + 20_000 });
    await recordAnswer(row(p2), 0, { kind: "mcq", choice: 0 }, T0 + 30_000);

    let stats = await questionAnalysis(OWNER, a.id, T0 + 40_000);
    expect(stats.ready).toBe(false);
    await expect(closeAssignmentNow("someone", a.id, T0)).rejects.toThrow();
    const closed = await closeAssignmentNow(OWNER, a.id, T0 + 50_000);
    expect(closed.collected).toBe(1);
    expect(row(p2)["status" as never]).toBe("timeout");
    expect(db.rows("exam_assignments")[0]!["closes_at"]).toBe(new Date(T0 + 50_000).toISOString());
    await expect(beginAttempt(STUDENT, a, "", T0 + 60_000, "d1")).rejects.toThrow();

    stats = await questionAnalysis(OWNER, a.id, T0 + 60_000);
    expect(stats).toMatchObject({ ready: true, classSize: 2, papers: 2 });
    // each student drew their own paper from the matrix: every paper's questions are counted once
    const papers = (row(p1)["items" as never] as unknown[]).length * 2;
    expect(stats.questions.reduce((n, q) => n + q.seen, 0)).toBe(papers);
    expect(stats.questions.reduce((n, q) => n + q.answered + q.blank, 0)).toBe(papers);
    expect(new Set(stats.questions.flatMap((q) => q.students.map((x) => x.fullName)))).toEqual(
      new Set(["An", "Bình"]),
    );
  });
});

describe("changing points after papers are in, and Lấy điểm", () => {
  it("grades handed-in papers again and copies counted scores to the gradebook", async () => {
    const a = seed();
    const { regradeAssignment, syncGradebook } = await import("./regrade.server");
    const id = await beginAttempt(STUDENT, a, "", T0);
    const t = T0 + 60_000;
    const row = () => attempt(id);
    const right0 = row().items[0]!.optionOrder!.indexOf(1);
    await recordAnswer(row(), 0, { kind: "mcq", choice: right0 }, t);
    const wrong1 = row().items[1]!.optionOrder!.indexOf(0);
    await recordAnswer(row(), 1, { kind: "mcq", choice: wrong1 }, t);
    // 3 of 4 statements right
    await recordAnswer(row(), 2, { kind: "tf", choices: [true, true, false, true] }, t);
    await recordAnswer(row(), 3, { kind: "short", text: "2,5" }, t);

    // the teacher links the gradebook first; the score arrives when the paper is handed in
    db.rows("exam_students").push({ id: STUDENT, class_id: a.class_id, full_name: "An" });
    const BOOK = "ffffffff-0000-4000-8000-000000000000";
    db.rows("gb_books").push({
      id: BOOK,
      owner_id: OWNER,
      class_id: a.class_id,
      columns: [
        { key: "tx1", kind: "tx", label: "TX1" },
        { key: "nx", kind: "nx", label: "Nhận xét" },
      ],
    });
    const assignmentRow = db.rows("exam_assignments")[0]!;
    assignmentRow["settings"] = { scale: 10, gradebook: { bookId: BOOK, column: "tx1" } };

    // THPT rule: 0,25 + 0 + 50% of 1 + 0,5 = 1,25 of 2 → 6,25
    const done = await finishAttempt(row(), "submitted", { now: t });
    expect(Number(done!.score)).toBe(6.25);
    const cell = () =>
      db.rows("gb_scores").find((r) => r["student_id"] === STUDENT && r["column_key"] === "tx1");
    expect(cell()?.["num"]).toBe(6.25);

    // new points: each statement 0,25 (3 right → 0,75) and the short answer worth 1
    const slots = assignmentRow["slots"] as Record<string, unknown>[];
    slots[2] = { ...slots[2], points: 1, statementPoints: [0.25, 0.25, 0.25, 0.25] };
    slots[3] = { ...slots[3], points: 1 };
    assignmentRow["settings"] = { scale: 10, gradebook: { bookId: BOOK, column: "tx1" } };
    expect(await regradeAssignment(a.id)).toBe(1);
    // 0,25 + 0 + 0,75 + 1 = 2 of 2,5 → 8
    expect(Number(row().score)).toBe(8);
    expect(row().items[2]!.statementPoints).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(cell()?.["num"]).toBe(8);

    // a cell that had 9 before linking: "higher" keeps 9, "average" gives 8,5, and syncing
    // again never compounds (always compared with the mark from before linking)
    const link = (mode: string) => ({
      scale: 10,
      gradebook: { bookId: BOOK, column: "tx1", mode, base: { [STUDENT]: 9 } },
    });
    assignmentRow["settings"] = link("max");
    await syncGradebook(a.id);
    expect(cell()?.["num"]).toBe(9);
    assignmentRow["settings"] = link("avg");
    await syncGradebook(a.id);
    await syncGradebook(a.id);
    expect(cell()?.["num"]).toBe(8.5);

    // a column made of sub-scores: the exam goes into its slot (1.2 here), the column's mark is
    // their average, and a green 10 sitting in that slot moves on
    const bookRow = db.rows("gb_books")[0]!;
    bookRow["columns"] = [
      { key: "tx1", kind: "tx", label: "TX1", subs: { labels: ["1.1", "1.2"], mode: "avg" } },
    ];
    Object.assign(bookRow, { subject: "Toán", school_year: "2026-2027", semester: 1 });
    db.rows("gb_subscores").push(
      { book_id: BOOK, student_id: STUDENT, column_key: "tx1", slot: 0, num: 6, green: false },
      { book_id: BOOK, student_id: STUDENT, column_key: "tx1", slot: 1, num: 10, green: true },
    );
    assignmentRow["settings"] = {
      scale: 10,
      gradebook: { bookId: BOOK, column: "tx1", mode: "replace", base: {}, slot: 1 },
    };
    expect(await syncGradebook(a.id)).toBe(1);
    const subRows = db
      .rows("gb_subscores")
      .filter((r) => r["student_id"] === STUDENT)
      .map((r) => [r["slot"], r["num"], r["green"]])
      .sort((x, y) => Number(x[0]) - Number(y[0]));
    expect(subRows).toEqual([
      [0, 6, false],
      [1, 8, false],
      [2, 10, true],
    ]);
    // (6 + 8 + 10) / 3
    expect(cell()?.["num"]).toBe(8);
    // the online table of a split column ("O2" = slot 31): the class mark 6 stays, the exam lands
    // in O2 (14/12/2026 an O-slot link failed to read and nothing was written)
    db.tables.set("gb_subscores", [
      { book_id: BOOK, student_id: STUDENT, column_key: "tx1", slot: 0, num: 6, green: false },
    ]);
    bookRow["columns"] = [
      {
        key: "tx1",
        kind: "tx",
        label: "TX1",
        subs: { labels: ["O1", "O2"], mode: "avg", split: true },
      },
    ];
    assignmentRow["settings"] = {
      scale: 10,
      gradebook: { bookId: BOOK, column: "tx1", mode: "replace", base: {}, slot: 31 },
    };
    expect(await syncGradebook(a.id)).toBe(1);
    expect(
      db
        .rows("gb_subscores")
        .map((r) => [r["slot"], r["num"]])
        .sort((x, y) => Number(x[0]) - Number(y[0])),
    ).toEqual([
      [0, 6],
      [31, 8],
    ]);
    expect(cell()?.["num"]).toBe(7);
    db.tables.set("gb_subscores", []);
    bookRow["columns"] = [
      { key: "tx1", kind: "tx", label: "TX1" },
      { key: "nx", kind: "nx", label: "Nhận xét" },
    ];

    // a gradebook of another class or a comment column is never written
    assignmentRow["settings"] = { scale: 10, gradebook: { bookId: BOOK, column: "nx" } };
    expect(await syncGradebook(a.id)).toBe(0);
    // off: nothing written, the cell keeps its value
    assignmentRow["settings"] = { scale: 20 };
    expect(await syncGradebook(a.id)).toBe(0);
    expect(cell()?.["num"]).toBe(7);
  });

  it("puts a score out of 10 into the gradebook", async () => {
    const { gradebookValue, mergeGradebook, withSlotPoints } = await import("./assignment");
    expect(mergeGradebook("replace", 8, 9)).toBe(9);
    expect(mergeGradebook("max", 8, 7)).toBe(8);
    expect(mergeGradebook("avg", 8, 9)).toBe(8.5);
    expect(mergeGradebook("avg", 7.3, 8)).toBe(7.65);
    expect(mergeGradebook("avg", undefined, 6)).toBe(6);
    expect(gradebookValue(15, 20)).toBe(7.5);
    expect(gradebookValue(6.25, 10)).toBe(6.25);
    expect(gradebookValue(2, 3)).toBe(2); // out of 3: kept as it is
    expect(gradebookValue(7, 7)).toBe(7); // out of 7: at most 7, never raised to 10
    expect(gradebookValue(6.25, 7)).toBe(6.25);
    expect(gradebookValue(75, 100)).toBe(7.5); // out of more than 10: brought to 10
    const items = [{ slot: 0, points: 1, questionId: "q" }];
    expect(withSlotPoints(items as never, [{ points: 2 }])).toEqual([
      { slot: 0, points: 2, questionId: "q" },
    ]);
    expect(withSlotPoints(items as never, null)).toBe(items);
  });
});

describe("chạy trạm", () => {
  let a: AssignmentRow;
  const DEV = "device-1";
  beforeEach(() => {
    a = seed();
    // mcq 10 s, statements 5 s each except d of the tf question (8 s), short 20 s
    a.settings = {
      scale: 10,
      station: { enabled: true, mcq: 10, tf: 5, short: 20, perSlot: { "2": [5, 5, 5, 8] } },
    };
    a.shuffle_options = false;
    db.rows("exam_assignments")[0]!["settings"] = a.settings;
  });

  it("gives every question its own time and sets the deadline to the end of the last one", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0, DEV);
    const row = attempt(id);
    expect(row.items.map((i) => i.stationSeconds)).toEqual([[10], [10], [5, 5, 5, 8], [20]]);
    expect(new Date(row.deadline_at).getTime() - T0).toBe((10 + 10 + 23 + 20) * 1000);
  });

  it("opens questions by the clock and refuses answers once a question's time is over", async () => {
    const id = await beginAttempt(STUDENT, a, "", T0, DEV);
    expect(stationReached(attempt(id), T0 + 1000)).toBe(0);
    // question 1 is answered in time; question 2 opens after 10 s whether or not it was answered
    await recordAnswer(attempt(id), 0, { kind: "mcq", choice: 1 }, T0 + 3000);
    expect(stationReached(attempt(id), T0 + 10_500)).toBe(1);
    // changing question 1 after its time (and the short grace) is refused
    await expect(
      recordAnswer(attempt(id), 0, { kind: "mcq", choice: 2 }, T0 + 12_000),
    ).rejects.toThrow("hết thời gian");
    // the next question cannot be answered before its time
    await expect(
      recordAnswer(attempt(id), 2, { kind: "tf", choices: [true, null, null, null] }, T0 + 12_000),
    ).rejects.toThrow("chưa mở");
    // đúng/sai: statement a at 20–25 s, b at 25–30 s; a change to a during b is not kept
    await recordAnswer(
      attempt(id),
      2,
      { kind: "tf", choices: [true, null, null, null] },
      T0 + 21_000,
    );
    const r = await recordAnswer(
      attempt(id),
      2,
      { kind: "tf", choices: [false, true, null, null] },
      T0 + 27_000,
    );
    expect(r.reachedIndex).toBe(2);
    expect(db.rows("exam_answers").find((x) => x["item_index"] === 2)?.["answer"]).toEqual({
      kind: "tf",
      choices: [true, true, null, null],
    });
    // the paper is graded on what was kept: question 1 right (choice b), tf 2 of 4 right
    const done = await finishAttempt(attempt(id), "submitted", { now: T0 + 63_000 });
    expect(done?.correct_count).toBe(1);
  });
});

describe("chạy trạm: Sang câu tiếp", () => {
  it("ends the step early once answered, moves the rest up and never reopens it", async () => {
    const a = seed();
    a.settings = { scale: 10, station: { enabled: true, mcq: 10, tf: 5, short: 20 } };
    db.rows("exam_assignments")[0]!["settings"] = a.settings;
    const id = await beginAttempt(STUDENT, a, "", T0, "device-1");
    const deadline = new Date(attempt(id).deadline_at).getTime();
    // not answered yet: no moving on
    await expect(skipStation(attempt(id), 0, T0 + 2000)).rejects.toThrow("trả lời");
    await recordAnswer(attempt(id), 0, { kind: "mcq", choice: 1 }, T0 + 3000);
    const moved = await skipStation(attempt(id), 0, T0 + 4000);
    expect(moved.reached_index).toBe(1);
    expect(new Date(moved.deadline_at).getTime()).toBe(deadline - 6000);
    expect(moved.items[0]!.stationSeconds).toEqual([4]);
    // the skipped question takes no more answers, not even within the usual grace
    await expect(
      recordAnswer(attempt(id), 0, { kind: "mcq", choice: 2 }, T0 + 4500),
    ).rejects.toThrow("hết thời gian");
    // question 2 is open at once with its full 10 s
    await recordAnswer(attempt(id), 1, { kind: "mcq", choice: 1 }, T0 + 13_000);
    // a second tap naming the step already skipped changes nothing
    const again = await skipStation(attempt(id), 0, T0 + 13_500);
    expect(again.deadline_at).toBe(moved.deadline_at);
  });

  it("takes the answer sent along when its own save never arrived", async () => {
    const a = seed();
    a.settings = { scale: 10, station: { enabled: true, mcq: 10, tf: 5, short: 20 } };
    db.rows("exam_assignments")[0]!["settings"] = a.settings;
    const id = await beginAttempt(STUDENT, a, "", T0, "device-1");
    const moved = await skipStation(attempt(id), 0, T0 + 4000, { kind: "mcq", choice: 2 });
    expect(moved.reached_index).toBe(1);
    const saved = () => db.rows("exam_answers").filter((x) => x["attempt_id"] === id);
    expect(saved().map((x) => x["answer"])).toEqual([{ kind: "mcq", choice: 2 }]);
    // sent again for the step already over: the next question is not touched
    await skipStation(attempt(id), 0, T0 + 5000, { kind: "mcq", choice: 3 });
    expect(saved()).toHaveLength(1);
    expect(attempt(id).reached_index).toBe(1);
  });
});

describe("papers cancelled because the connection was lost", () => {
  it("keeps their score and lets the teacher count it, taking the higher score", async () => {
    const a = seed();
    a.shuffle_options = false;
    db.rows("exam_assignments")[0]!["shuffle_options"] = false;
    const DEV = "device-1";
    const first = await beginAttempt(STUDENT, a, "", T0, DEV);
    await recordAnswer(attempt(first), 0, { kind: "mcq", choice: 1 }, T0 + 1000);
    await recordAnswer(attempt(first), 1, { kind: "mcq", choice: 1 }, T0 + 2000);
    // 4 minutes without a signal: cancelled, a new exam, not counted
    const r = await touchAttempt(attempt(first), DEV, T0 + 2000 + 4 * 60_000);
    expect(r.attempt.status).toBe("cancelled_network");
    expect(Number(r.attempt.score)).toBe(2.5); // 0,5 of 2 points on a scale of 10
    const second = await beginAttempt(STUDENT, a, "", T0 + 5 * 60_000, DEV);
    await finishAttempt(attempt(second), "submitted", { now: T0 + 6 * 60_000 });
    const { countedAttempt, readSettings } = await import("./assignment");
    const rows = db.rows("exam_attempts").map((x) => ({
      id: x["id"] as string,
      status: x["status"] as import("./assignment").AttemptStatus,
      score: x["score"] === null ? null : Number(x["score"]),
      attempt_no: x["attempt_no"] as number,
      counts: true,
    }));
    // by default the cancelled paper counts and is the higher one
    expect(countedAttempt(rows, readSettings({}))?.id).toBe(first);
    // the teacher unticks it: the new paper (0 points) counts
    expect(
      countedAttempt(rows, readSettings({ cancelledScore: { picks: { [first]: false } } }))?.id,
    ).toBe(second);
    expect(countedAttempt(rows, readSettings({ cancelledScore: { mode: "drop" } }))?.id).toBe(
      second,
    );
  });
});
