// Reading attempts back: the teacher's detail and report, the student's history and review.
// Server-only; ownership (teacher) or the student's own id is checked before anything is read.
import { essayPoints, hasEssay, objectiveScale, objectiveScore, type EssayMark } from "./essay";
import { essayMarkOf } from "./essay-marks.server";
import { byGivenName } from "./accounts";
import {
  assignedStudents,
  readSettings,
  scoreAttempt,
  type AssignmentSettings,
  type AttemptStatus,
} from "./assignment";
import { loadAnswers, loadBodies, type AttemptRow } from "./attempt.server";
import { examDb } from "./db.server";
import { everyRow } from "./rows";
import type { StudentAnswer } from "./grading";
import { blanks, isOpenMark, openings, type Blank } from "./openings";
import { studentAnswerSchema } from "./assignment";
import {
  answerLog,
  attemptTimeline,
  itemLabels,
  reviewAllowed,
  reviewQuestion,
  paperResult,
  paperResultOpen,
  reviewShowsKey,
  withoutAnswer,
  withoutKey,
  type AnswerEvent,
  type LoggedAnswer,
  type ReviewQuestion,
  type TimelineEntry,
} from "./review";

interface AssignmentMeta {
  id: string;
  title: string;
  owner_id: string;
  class_id: string;
  closes_at: string;
  settings: unknown;
}

interface ViolationRow {
  attempt_id: string;
  kind: string;
  at: string;
  counted: boolean;
  away_ms: number | null;
}
interface DropRow {
  attempt_id: string;
  started_at: string;
  ended_at: string;
  duration_ms: number;
  drop_number: number;
  outcome: string;
}

export async function questionsOf(attempt: AttemptRow, scale: number): Promise<ReviewQuestion[]> {
  const [bodies, answers] = await Promise.all([
    loadBodies(attempt.items.map((i) => i.questionId)),
    loadAnswers(attempt.id, attempt.items.length),
  ]);
  const list = attempt.items.map((i) => bodies.get(i.questionId) ?? null);
  const graded = scoreAttempt(attempt.items, list, answers, scale);
  return attempt.items.map((item, i) =>
    reviewQuestion(item, list[i] ?? null, answers[i] ?? null, graded.results[i] ?? null),
  );
}

function parseEvents(rows: unknown[]): AnswerEvent[] {
  const out: AnswerEvent[] = [];
  for (const r of rows as { item_index: number; answer: unknown; at: string }[]) {
    const a = studentAnswerSchema.safeParse(r.answer);
    if (a.success)
      out.push({ item_index: r.item_index, answer: a.data as StudentAnswer, at: r.at });
  }
  return out;
}

export interface AttemptDetail {
  id: string;
  attemptNo: number;
  status: AttemptStatus;
  code: string;
  startedAt: string;
  completedAllAt: string | null;
  finishedAt: string | null;
  deadlineAt: string;
  score: number | null;
  scale: number;
  essay: EssayPart | null;
  violationCount: number;
  disconnectCount: number;
  editCount: number;
  userAgent: string;
  labels: string[];
  questions: ReviewQuestion[];
  log: LoggedAnswer[];
  timeline: TimelineEntry[];
  /** questions and statements left without an answer, with when they were open */
  blanks: Blank[];
}

/** The two parts of a paper exam with a written part. */
export interface EssayPart {
  /** the answer card's points, and what it is worth */
  objective: number | null;
  objectiveMax: number;
  points: number;
  /** null: not approved yet */
  got: number | null;
  mark: EssayMark | null;
}
async function essayPart(
  attempt: AttemptRow,
  settings: AssignmentSettings,
): Promise<EssayPart | null> {
  if (!hasEssay(settings)) return null;
  const mark = await essayMarkOf(settings, attempt);
  return {
    objective: objectiveScore(attempt.results, settings),
    objectiveMax: objectiveScale(settings),
    points: settings.essay!.points,
    got: mark ? essayPoints(settings, mark) : null,
    mark,
  };
}

/** Everything about one attempt, for its teacher. */
export async function teacherAttemptDetail(
  ownerId: string,
  attemptId: string,
): Promise<AttemptDetail> {
  const db = examDb();
  const { data } = await db
    .from("exam_attempts")
    .select("*")
    .eq("id", attemptId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy lượt làm bài");
  const attempt = data as AttemptRow & { user_agent: string | null };
  const [{ data: a }, { data: events }, { data: violations }, { data: drops }] = await Promise.all([
    db.from("exam_assignments").select("settings").eq("id", attempt.assignment_id).maybeSingle(),
    db
      .from("exam_answer_events")
      .select("item_index,answer,at")
      .eq("attempt_id", attempt.id)
      .order("at"),
    db
      .from("exam_violations")
      .select("attempt_id,kind,at,counted,away_ms")
      .eq("attempt_id", attempt.id),
    db
      .from("exam_connection_events")
      .select("attempt_id,started_at,ended_at,duration_ms,drop_number,outcome")
      .eq("attempt_id", attempt.id),
  ]);
  const settings = readSettings((a as { settings: unknown } | null)?.settings);
  const scale = settings.scale;
  const labels = itemLabels(attempt.items.map((i) => i.kind));
  const log = answerLog(parseEvents(events ?? []), attempt.completed_all_at);
  const questions = await questionsOf(attempt, objectiveScale(settings));
  const running = attempt.status === "in_progress";
  // a paper collected long after its time was over ended with its time
  const endedAt = new Date(
    running
      ? Date.now()
      : Math.min(
          Date.parse(attempt.finished_at ?? attempt.deadline_at),
          Date.parse(attempt.deadline_at),
        ),
  ).toISOString();
  const paper = !!settings.paper;
  const opened = paper
    ? []
    : openings({
        items: attempt.items,
        startedAt: attempt.started_at,
        endedAt,
        marks: ((events ?? []) as { item_index: number; answer: unknown; at: string }[])
          .filter((e) => isOpenMark(e.answer))
          .map((e) => ({ index: e.item_index, at: new Date(e.at).toISOString() })),
      });
  const blank = paper
    ? []
    : blanks({
        items: attempt.items,
        answers: questions.map((q) => q.answer),
        opened,
        reached: attempt.reached_index,
        endedAt,
        running,
      });
  return {
    id: attempt.id,
    attemptNo: attempt.attempt_no,
    status: attempt.status,
    code: attempt.code,
    startedAt: attempt.started_at,
    completedAllAt: attempt.completed_all_at,
    finishedAt: attempt.finished_at,
    deadlineAt: attempt.deadline_at,
    score: attempt.score === null ? null : Number(attempt.score),
    scale,
    essay: await essayPart(attempt, settings),
    violationCount: attempt.violation_count ?? 0,
    disconnectCount: attempt.disconnect_count ?? 0,
    editCount: attempt.edit_count ?? 0,
    userAgent: attempt.user_agent ?? "",
    labels,
    questions,
    log,
    blanks: blank,
    timeline: attemptTimeline({
      startedAt: attempt.started_at,
      completedAllAt: attempt.completed_all_at,
      finishedAt: attempt.finished_at,
      status: attempt.status,
      labels,
      log,
      opened,
      blank,
      violations: (violations ?? []) as ViolationRow[],
      drops: (drops ?? []) as DropRow[],
    }),
  };
}

export interface ReportAttempt {
  id: string;
  studentId: string;
  attemptNo: number;
  status: AttemptStatus;
  counts: boolean;
  code: string;
  startedAt: string;
  completedAllAt: string | null;
  finishedAt: string | null;
  score: number | null;
  correctCount: number | null;
  questionCount: number;
  violationCount: number;
  disconnectCount: number;
  editCount: number;
}
export interface AssignmentReport {
  title: string;
  /** a paper exam: attempt times are the scan's */
  paper: boolean;
  scale: number;
  scoreRule: string;
  cancelledScore: import("./assignment").AssignmentSettings["cancelledScore"];
  students: { id: string; fullName: string; username: string; studentCode: string | null }[];
  attempts: ReportAttempt[];
  edits: {
    studentId: string;
    attemptNo: number;
    at: string;
    label: string;
    before: StudentAnswer | null;
    after: StudentAnswer;
    afterCompletion: boolean;
  }[];
  incidents: {
    studentId: string;
    attemptNo: number;
    at: string;
    kind: string;
    counted: boolean;
    durationMs: number | null;
    outcome: string | null;
  }[];
}

/** All attempts of an assignment with their logs, for the Excel export. */
export async function teacherAssignmentReport(
  ownerId: string,
  assignmentId: string,
): Promise<AssignmentReport> {
  const db = examDb();
  const { data: a } = await db
    .from("exam_assignments")
    .select("id,title,owner_id,class_id,closes_at,settings")
    .eq("id", assignmentId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!a) throw new Error("Không tìm thấy bài giao");
  const assignment = a as AssignmentMeta;
  const settings = readSettings(assignment.settings);
  const [{ data: students }, { data: rows }] = await Promise.all([
    db
      .from("exam_students")
      .select("id,full_name,username,student_code")
      .eq("class_id", assignment.class_id)
      .order("created_at")
      .order("full_name"),
    db.from("exam_attempts").select("*").eq("assignment_id", assignment.id).order("attempt_no"),
  ]);
  const attempts = (rows ?? []) as AttemptRow[];
  const ids = attempts.map((x) => x.id);
  const byId = new Map(attempts.map((x) => [x.id, x]));
  const [events, violations, drops] = ids.length
    ? await Promise.all([
        inChunks(
          ids,
          (chunk) =>
            db
              .from("exam_answer_events")
              .select("attempt_id,item_index,answer,at")
              .in("attempt_id", chunk),
          "at",
          "id",
        ),
        inChunks(
          ids,
          (chunk) =>
            db
              .from("exam_violations")
              .select("attempt_id,kind,at,counted,away_ms")
              .in("attempt_id", chunk),
          "attempt_id",
          "at",
        ),
        inChunks(
          ids,
          (chunk) =>
            db
              .from("exam_connection_events")
              .select("attempt_id,started_at,ended_at,duration_ms,drop_number,outcome")
              .in("attempt_id", chunk),
          "attempt_id",
          "started_at",
        ),
      ])
    : [[], [], []];
  const eventsBy = new Map<string, unknown[]>();
  for (const e of events as { attempt_id: string }[])
    eventsBy.set(e.attempt_id, [...(eventsBy.get(e.attempt_id) ?? []), e]);
  const edits: AssignmentReport["edits"] = [];
  for (const at of attempts) {
    const labels = itemLabels(at.items.map((i) => i.kind));
    for (const l of answerLog(parseEvents(eventsBy.get(at.id) ?? []), at.completed_all_at))
      if (l.before)
        edits.push({
          studentId: at.student_id,
          attemptNo: at.attempt_no,
          at: l.at,
          label: labels[l.index] ?? `Câu ${l.index + 1}`,
          before: l.before,
          after: l.after,
          afterCompletion: l.afterCompletion,
        });
  }
  const incidents: AssignmentReport["incidents"] = [
    ...(violations as ViolationRow[]).map((v) => ({
      studentId: byId.get(v.attempt_id)?.student_id ?? "",
      attemptNo: byId.get(v.attempt_id)?.attempt_no ?? 0,
      at: v.at,
      kind: v.kind,
      counted: v.counted,
      durationMs: v.away_ms,
      outcome: null,
    })),
    ...(drops as DropRow[]).map((d) => ({
      studentId: byId.get(d.attempt_id)?.student_id ?? "",
      attemptNo: byId.get(d.attempt_id)?.attempt_no ?? 0,
      at: d.started_at,
      kind: "drop",
      counted: d.outcome === "new_exam_counted",
      durationMs: d.duration_ms,
      outcome: d.outcome,
    })),
  ].sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime());
  return {
    title: (assignment as { title: string }).title,
    paper: !!settings.paper,
    scale: settings.scale,
    scoreRule: settings.scoreRule,
    cancelledScore: settings.cancelledScore,
    students: assignedStudents(
      settings,
      (students ?? []) as {
        id: string;
        full_name: string;
        username: string;
        student_code: string | null;
      }[],
    )
      .map((s) => ({
        id: s.id,
        fullName: s.full_name,
        username: s.username,
        studentCode: s.student_code,
      }))
      .sort(byGivenName),
    attempts: attempts.map((x) => ({
      id: x.id,
      studentId: x.student_id,
      attemptNo: x.attempt_no,
      status: x.status,
      counts: x.counts_toward_attempts,
      code: x.code,
      startedAt: x.started_at,
      completedAllAt: x.completed_all_at,
      finishedAt: x.finished_at,
      score: x.score === null ? null : Number(x.score),
      correctCount: x.correct_count,
      questionCount: x.items.length,
      violationCount: x.violation_count ?? 0,
      disconnectCount: x.disconnect_count ?? 0,
      editCount: x.edit_count ?? 0,
    })),
    edits,
    incidents,
  };
}

async function inChunks<T>(
  ids: string[],
  query: (chunk: string[]) => unknown,
  ...by: string[]
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    out.push(...((await everyRow<T>(() => query(ids.slice(i, i + 100)), ...by)) ?? []));
  }
  return out;
}

export interface HistoryEntry {
  attemptId: string;
  assignmentId: string;
  title: string;
  attemptNo: number;
  status: AttemptStatus;
  startedAt: string;
  finishedAt: string | null;
  score: number | null;
  scale: number;
  /** the written part is not marked yet, so there is no score */
  waitsEssay?: boolean;
  /** done on paper: what is seen is the marked paper */
  paper?: boolean;
  canReview: boolean;
  /** when the key becomes visible, if later */
  reviewFrom: string | null;
}

/** Every attempt of the student, newest first. */
export async function studentHistory(studentId: string, now = Date.now()): Promise<HistoryEntry[]> {
  const db = examDb();
  const { data } = await db
    .from("exam_attempts")
    .select("id,assignment_id,attempt_no,status,started_at,finished_at,score")
    .eq("student_id", studentId)
    .order("started_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as {
    id: string;
    assignment_id: string;
    attempt_no: number;
    status: AttemptStatus;
    started_at: string;
    finished_at: string | null;
    score: number | null;
  }[];
  if (!rows.length) return [];
  const { data: as } = await db
    .from("exam_assignments")
    .select("id,title,closes_at,settings")
    .in("id", [...new Set(rows.map((r) => r.assignment_id))]);
  const meta = new Map(
    ((as ?? []) as Pick<AssignmentMeta, "id" | "title" | "closes_at" | "settings">[]).map((x) => [
      x.id,
      x,
    ]),
  );
  return rows
    .filter((r) => meta.has(r.assignment_id))
    .map((r) => {
      const m = meta.get(r.assignment_id)!;
      const s = readSettings(m.settings);
      const score = r.score === null ? null : Number(r.score);
      const can = s.paper
        ? r.status !== "in_progress" && paperResultOpen(s, score, m.closes_at, now)
        : reviewAllowed(s.review, r.status, m.closes_at, now);
      const later =
        !can &&
        (s.paper
          ? paperResultOpen(s, score, m.closes_at, Number.MAX_SAFE_INTEGER)
          : s.review === "after_close" &&
            reviewAllowed(s.review, r.status, m.closes_at, Number.MAX_SAFE_INTEGER));
      return {
        attemptId: r.id,
        assignmentId: r.assignment_id,
        title: m.title,
        attemptNo: r.attempt_no,
        status: r.status,
        startedAt: r.started_at,
        finishedAt: r.finished_at,
        score: r.score === null ? null : Number(r.score),
        scale: s.scale,
        waitsEssay: hasEssay(s) && r.score === null && r.status === "submitted",
        ...(s.paper ? { paper: true } : {}),
        canReview: can,
        reviewFrom: later ? m.closes_at : null,
      };
    });
}

/** The key of one finished attempt, when the assignment's review setting allows it. */
export async function studentReview(
  studentId: string,
  attemptId: string,
  now = Date.now(),
): Promise<{
  title: string;
  score: number | null;
  scale: number;
  essay: EssayPart | null;
  labels: string[];
  keyHidden: boolean;
  /** paper_then_key before closing: when the key will show */
  keyFrom: string | null;
  /** "Sửa bài" is on until then: no key meanwhile */
  fixUntil: string | null;
  questions: ReviewQuestion[];
  /** a paper exam: the photo of the answer card and the marked written part */
  card?: string | null;
  marked?: Awaited<ReturnType<typeof import("@/lib/marking/marking.server").shownPaper>>;
}> {
  const db = examDb();
  const { data } = await db
    .from("exam_attempts")
    .select("*")
    .eq("id", attemptId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy bài làm");
  const attempt = data as AttemptRow;
  const { data: a } = await db
    .from("exam_assignments")
    .select("title,closes_at,settings")
    .eq("id", attempt.assignment_id)
    .maybeSingle();
  if (!a) throw new Error("Không tìm thấy bài được giao");
  const m = a as Pick<AssignmentMeta, "title" | "closes_at" | "settings">;
  const s = readSettings(m.settings);
  const level = s.paper ? paperResult(s) : null;
  if (level) {
    if (attempt.status === "in_progress" || !paperResultOpen(s, attempt.score, m.closes_at, now))
      throw new Error(
        level === "off"
          ? "Giáo viên không cho xem lại bài này"
          : "Em được xem kết quả sau khi thầy cô chấm xong và đóng bài",
      );
  } else if (!reviewAllowed(s.review, attempt.status, m.closes_at, now))
    throw new Error(
      s.review === "after_close"
        ? "Em được xem lại đáp án sau giờ đóng bài"
        : "Giáo viên không cho xem lại bài này",
    );
  const questions = await questionsOf(attempt, objectiveScale(s));
  // while wrong questions are being redone ("Sửa bài") the key waits until that is over
  const { data: fix } = await db
    .from("hw_assignments")
    .select("id,owner_id,closes_at")
    .eq("id", attempt.assignment_id)
    .maybeSingle();
  const row = fix as { id: string; owner_id: string; closes_at: string } | null;
  const { redoOf } = await import("@/lib/homework/correction.server");
  const again = row ? (await redoOf([row], attempt.student_id)).get(row.id) : undefined;
  const fixUntil = again ?? row?.closes_at ?? null;
  const fixing = fixUntil !== null && now < new Date(fixUntil).getTime();
  const showKey = !fixing && (level ? level === "key" : reviewShowsKey(s.review, m.closes_at, now));
  const essay = await essayPart(attempt, s);
  const [card, marked] = level
    ? await Promise.all([
        import("./paper.server").then((p) => p.scanPhotoUrl(attempt.owner_id, attempt.id)),
        essay?.mark?.paper
          ? import("@/lib/marking/marking.server").then((p) =>
              p.shownPaper(
                attempt.owner_id,
                attempt.assignment_id,
                essay.mark!.paper!,
                attempt.student_id,
              ),
            )
          : null,
        // a picture that cannot be fetched does not hide the marks
      ]).catch(() => [null, null] as const)
    : [null, null];
  return {
    title: m.title,
    score: attempt.score === null ? null : Number(attempt.score),
    scale: s.scale,
    essay,
    labels: itemLabels(attempt.items.map((i) => i.kind)),
    keyHidden: !showKey,
    fixUntil: fixing ? fixUntil : null,
    keyFrom: !level && !showKey && !fixing && s.review === "paper_then_key" ? m.closes_at : null,
    questions: showKey ? questions : questions.map(level ? withoutAnswer : withoutKey),
    ...(level ? { card, marked } : {}),
  };
}
