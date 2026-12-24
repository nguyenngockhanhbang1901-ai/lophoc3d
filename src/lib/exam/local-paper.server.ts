// "Kiểm tra không cần mạng", server side. The paper goes to the student's device before the exam
// opens, encrypted with a key only the server knows until the student starts. What the paper is
// made of travels with it, sealed with a server secret, so nothing has to be stored for students
// who never start. While the exam runs on the device, what happened there (answers, "Sang câu
// tiếp", leaving the screen, handing in) is replayed here through the same rules as an online
// exam, at the time it happened.
import {
  readSettings,
  studentAnswerSchema,
  studentQuestion,
  windowState,
  type StudentQuestion,
} from "./assignment";
import { retakeState, type ViolationKind } from "./anticheat";
import {
  GRACE_MS,
  LATE_MS,
  activeGrant,
  drawPaper,
  finishAttempt,
  isLocalAttempt,
  loadBodies,
  recordAnswer,
  recordOpens,
  reportViolation,
  saveLatest,
  skipStation,
  syncStation,
  type AssignmentRow,
  type AttemptRow,
} from "./attempt.server";
import { examDb, passwordKey } from "./db.server";
import { encryptJson, newPaperKey } from "./local-crypto";
import type { LocalEvent } from "./local-events";
import type { DrawnItem } from "./matrix";
import { decryptSecret, encryptSecret, hashToken } from "./secrets";

const sealKey = () => `lophoc3d-paper-v1:${passwordKey()}`;

interface Seal {
  assignmentId: string;
  studentId: string;
  /** what the exam was when the paper was drawn (mixKey) */
  mix: string;
  attemptNo: number;
  code: string;
  items: DrawnItem[];
  key: string;
}

type Past = Parameters<typeof retakeState>[0];

/**
 * Names the paper a student may have ready now: it changes when the exam changes or when the
 * next attempt is another one. Null when there is nothing to get ready.
 */
export async function mixKey(
  assignment: AssignmentRow,
  attempts: Past,
  hasGrant: boolean,
  now = Date.now(),
): Promise<string | null> {
  const settings = readSettings(assignment.settings);
  if (!settings.offline || settings.paper) return null;
  if (attempts.some((a) => a.status === "in_progress")) return null;
  const window = windowState(assignment.opens_at, assignment.closes_at, now);
  if (
    window !== "scheduled" &&
    retakeState(attempts, assignment.max_attempts, settings.autoRetakes, window, hasGrant).kind !==
      "allowed"
  )
    return null;
  const exam = await hashToken(
    JSON.stringify([
      assignment.slots,
      settings.station,
      assignment.shuffle_options,
      assignment.shuffle_order,
      !!assignment.shuffle_statements,
    ]),
  );
  return `${exam.slice(0, 24)}.${nextAttemptNo(attempts)}`;
}

function nextAttemptNo(attempts: Past): number {
  return attempts.reduce((m, a) => Math.max(m, a.attempt_no), 0) + 1;
}

async function pastAttempts(assignmentId: string, studentId: string): Promise<Past> {
  const { data } = await examDb()
    .from("exam_attempts")
    .select("status,counts_toward_attempts,attempt_no")
    .eq("assignment_id", assignmentId)
    .eq("student_id", studentId);
  return (data ?? []) as Past;
}

async function questionsOf(items: DrawnItem[]): Promise<StudentQuestion[]> {
  const bodies = await loadBodies(items.map((i) => i.questionId));
  return items.map((it) => {
    const body = bodies.get(it.questionId);
    if (!body) throw new Error("Không tải được câu hỏi");
    return studentQuestion(body, it);
  });
}

export interface PreparedPaper {
  mix: string;
  /** what the paper is made of; only the server can read it */
  sealed: string;
  /** the questions, unreadable until the exam is started */
  body: string;
}

/** Draw and lock this student's next paper. Null when there is nothing to get ready. */
export async function preparePaper(
  studentId: string,
  assignment: AssignmentRow,
  now = Date.now(),
): Promise<PreparedPaper | null> {
  const attempts = await pastAttempts(assignment.id, studentId);
  const mix = await mixKey(
    assignment,
    attempts,
    (await activeGrant(assignment.id, studentId, now)) !== null,
    now,
  );
  if (!mix) return null;
  const paper = await drawPaper(assignment, studentId);
  const key = newPaperKey();
  const seal: Seal = {
    assignmentId: assignment.id,
    studentId,
    mix,
    attemptNo: nextAttemptNo(attempts),
    ...paper,
    key,
  };
  return {
    mix,
    sealed: await encryptSecret(JSON.stringify(seal), sealKey()),
    body: await encryptJson(await questionsOf(paper.items), key),
  };
}

/** The sealed paper if it is this student's, of this exam as it is now; null otherwise. */
export async function openSeal(
  sealed: string | null | undefined,
  studentId: string,
  assignment: AssignmentRow,
): Promise<Seal | null> {
  const plain = await decryptSecret(sealed, sealKey());
  if (!plain) return null;
  const seal = JSON.parse(plain) as Seal;
  if (seal.assignmentId !== assignment.id || seal.studentId !== studentId) return null;
  const mix = await mixKey(
    assignment,
    await pastAttempts(assignment.id, studentId),
    true,
    new Date(assignment.opens_at).getTime(),
  );
  return mix === null || mix === seal.mix ? seal : null;
}

/** What opens a started paper on the device: its key, and its questions when they are not there. */
export async function paperAccess(
  attempt: AttemptRow,
  seal: Seal | null,
): Promise<{ key: string; body: string | null }> {
  const same =
    seal !== null &&
    seal.code === attempt.code &&
    JSON.stringify(seal.items.map(shape)) === JSON.stringify(attempt.items.map(shape));
  if (same) return { key: seal.key, body: null };
  const key = newPaperKey();
  return { key, body: await encryptJson(await questionsOf(attempt.items), key) };
}
const shape = (i: DrawnItem) => [i.questionId, i.optionOrder ?? null, i.statementOrder ?? null];

async function fresh(attempt: AttemptRow): Promise<AttemptRow> {
  const { data } = await examDb()
    .from("exam_attempts")
    .select("*")
    .eq("id", attempt.id)
    .maybeSingle();
  return (data as AttemptRow | null) ?? attempt;
}

/** The database did not take it: keep the event on the device and send it again. */
const NOT_SAVED = /^Không (lưu|nộp)/;

/**
 * Replay what happened on the device, in order. Sending the same events twice changes nothing:
 * an older answer never replaces a newer one, a step is only ended once, a warning is counted
 * once. Events the rules refuse (a question already over) are dropped, as online.
 */
export async function applyLocalEvents(
  start: AttemptRow,
  events: LocalEvent[],
  now = Date.now(),
): Promise<AttemptRow> {
  if (!isLocalAttempt(start)) throw new Error("Bài này không làm theo cách này");
  let attempt = start;
  const startedAt = new Date(attempt.started_at).getTime();
  // the device's clock is only trusted between the start and now
  const timeOf = (e: LocalEvent) =>
    Math.min(startedAt + Math.max(0, Math.round(e.at)), now + 2_000);
  let late = false;
  for (const e of events) {
    const at = timeOf(e);
    if (attempt.status !== "in_progress") {
      // closed before its device could send everything (time limit, the teacher closed the
      // exam): answers given in time still count
      if (
        attempt.status === "timeout" &&
        "answer" in e &&
        e.answer &&
        now <= new Date(attempt.deadline_at).getTime() + LATE_MS
      )
        late = (await lateAnswer(attempt, e.index, e.answer, at)) || late;
      continue;
    }
    try {
      if (e.type === "answer") await recordAnswer(attempt, e.index, e.answer, at);
      else if (e.type === "skip") await skipStation(attempt, e.stepNo, at, e.answer);
      else if (e.type === "open") await recordOpens(attempt, [{ index: e.index, at }]);
      else if (e.type === "leave")
        await reportViolation(attempt, e.kind as ViolationKind, e.awayMs, at);
      else {
        const over = at >= new Date(attempt.deadline_at).getTime() + GRACE_MS;
        await finishAttempt(await syncStation(attempt, at), over ? "timeout" : "submitted", {
          now: at,
        });
      }
    } catch (error) {
      if (!(error instanceof Error) || NOT_SAVED.test(error.message)) throw error;
    }
    attempt = await fresh(attempt);
  }
  if (late) {
    const { data: a } = await examDb()
      .from("exam_assignments")
      .select("slots,settings")
      .eq("id", attempt.assignment_id)
      .maybeSingle();
    const row = a as { slots: unknown; settings: unknown } | null;
    const { regradeAttempt, syncGradebook } = await import("./regrade.server");
    await regradeAttempt(attempt, row?.slots, readSettings(row?.settings).scale);
    await syncGradebook(attempt.assignment_id, attempt.student_id).catch(() => undefined);
    attempt = await fresh(attempt);
  }
  return attempt;
}

async function lateAnswer(
  attempt: AttemptRow,
  index: number,
  answer: unknown,
  at: number,
): Promise<boolean> {
  const parsed = studentAnswerSchema.safeParse(answer);
  if (!parsed.success || attempt.items[index]?.kind !== parsed.data.kind) return false;
  if (at > new Date(attempt.deadline_at).getTime() + 5_000) return false;
  const iso = new Date(at).toISOString();
  if (await saveLatest(attempt.id, index, parsed.data, iso))
    throw new Error("Không lưu được câu trả lời");
  await examDb()
    .from("exam_answer_events")
    .insert({ attempt_id: attempt.id, item_index: index, answer: parsed.data, at: iso });
  return true;
}
