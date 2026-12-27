// "Luyện lại câu sai": the student does again, on screen, questions they got wrong in exams whose
// key they may already see. Nothing here changes a score; nothing is stored on the server.
import { countedAttempt, readSettings, scoreAttempt, type ItemResult } from "./assignment";
import { studentQuestion, type StudentQuestion } from "./assignment";
import { loadBodies, type AttemptRow } from "./attempt.server";
import { NO_SCORE } from "./counted.server";
import { examDb } from "./db.server";
import type { StudentAnswer } from "./grading";
import { questionKey } from "./insights";
import type { DrawnItem } from "./matrix";
import { questionGaps, type QuestionKind } from "./questions";
import { reviewAllowed, reviewQuestion, reviewShowsKey, type ReviewQuestion } from "./review";

export interface PracticeItem {
  questionId: string;
  kind: QuestionKind;
  /** the exam it comes from */
  title: string;
  lesson: string;
}

const MOST = 100;

/** Wrong questions whose key is open to this student, newest exam first, each question once. */
export async function practiceList(studentId: string, now = Date.now()): Promise<PracticeItem[]> {
  const db = examDb();
  const { data } = await db
    .from("exam_attempts")
    .select(
      "id,assignment_id,status,score,attempt_no,counts_toward_attempts,started_at,items,results",
    )
    .eq("student_id", studentId)
    .order("started_at", { ascending: false })
    .limit(200);
  const rows = ((data ?? []) as AttemptRow[]).filter(
    (r) => r.status !== "in_progress" && !NO_SCORE.includes(r.status),
  );
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((r) => r.assignment_id))];
  const [{ data: exams }, { data: fixes }] = await Promise.all([
    db.from("exam_assignments").select("id,title,closes_at,settings").in("id", ids),
    db.from("hw_assignments").select("id,owner_id,closes_at").in("id", ids),
  ]);
  const { redoOf } = await import("@/lib/homework/correction.server");
  const again = await redoOf((fixes ?? []) as { id: string; owner_id: string }[], studentId);
  const fixing = new Set(
    ((fixes ?? []) as { id: string; closes_at: string }[])
      .filter((f) => new Date(f.closes_at).getTime() > now || again.has(f.id))
      .map((f) => f.id),
  );
  const working = await openAttempts(studentId);
  const found: { questionId: string; kind: QuestionKind; title: string }[] = [];
  for (const id of ids) {
    const e = (
      (exams ?? []) as { id: string; title: string; closes_at: string; settings: unknown }[]
    ).find((x) => x.id === id);
    // still being taken, or still being corrected on paper: the key stays closed
    if (!e || fixing.has(id) || working.has(id)) continue;
    const settings = readSettings(e.settings);
    if (!reviewShowsKey(settings.review, e.closes_at, now)) continue;
    const own = rows.filter((r) => r.assignment_id === id);
    const pick = countedAttempt(
      own.map((r) => ({
        id: r.id,
        status: r.status,
        score: r.score === null ? null : Number(r.score),
        attempt_no: r.attempt_no,
        counts: r.counts_toward_attempts,
      })),
      settings,
    );
    const paper = own.find((r) => r.id === pick?.id);
    if (!paper || !reviewAllowed(settings.review, paper.status, e.closes_at, now)) continue;
    const results = (paper.results ?? []) as unknown as (ItemResult | null)[];
    paper.items.forEach((it, i) => {
      if ((results[i]?.share ?? 0) < 1)
        found.push({ questionId: it.questionId, kind: it.kind, title: e.title });
    });
  }
  const seen = new Set<string>();
  const unique = found.filter((f) => !seen.has(f.questionId) && seen.add(f.questionId));
  const info = await questionInfo(unique.slice(0, MOST * 2).map((f) => f.questionId));
  const keys = new Set<string>();
  const out: PracticeItem[] = [];
  for (const f of unique) {
    const q = info.get(f.questionId);
    if (!q || keys.has(q.key)) continue;
    keys.add(q.key);
    out.push({ ...f, lesson: q.lesson });
    if (out.length >= MOST) break;
  }
  return out;
}

async function openAttempts(studentId: string): Promise<Set<string>> {
  const { data } = await examDb()
    .from("exam_attempts")
    .select("assignment_id")
    .eq("student_id", studentId)
    .eq("status", "in_progress");
  return new Set(((data ?? []) as { assignment_id: string }[]).map((r) => r.assignment_id));
}

async function questionInfo(ids: string[]) {
  const db = examDb();
  const out = new Map<string, { key: string; lesson: string }>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await db
      .from("exam_questions")
      .select("id,bank_id,topic,stem:body->>stem,data:body->data")
      .in("id", ids.slice(i, i + 100));
    const rows = (data ?? []) as {
      id: string;
      bank_id: string;
      topic: string | null;
      stem: string | null;
      data: Parameters<typeof questionKey>[0]["data"] | null;
    }[];
    const { data: banks } = await db
      .from("exam_banks")
      .select("id,topic_id")
      .in("id", [...new Set(rows.map((r) => r.bank_id))]);
    const topicOf = new Map(
      ((banks ?? []) as { id: string; topic_id: string | null }[]).map((b) => [b.id, b.topic_id]),
    );
    const topicIds = [...new Set([...topicOf.values()].filter((t): t is string => !!t))];
    const { data: topics } = topicIds.length
      ? await db.from("exam_topics").select("id,title").in("id", topicIds)
      : { data: [] };
    const titles = new Map(
      ((topics ?? []) as { id: string; title: string }[]).map((t) => [t.id, t.title]),
    );
    for (const r of rows)
      if (r.data)
        out.set(r.id, {
          key: questionKey({ stem: r.stem ?? "", data: r.data }),
          lesson: r.topic?.trim() || titles.get(topicOf.get(r.bank_id) ?? "")?.trim() || "",
        });
  }
  return out;
}

const plain = (questionId: string, kind: QuestionKind): DrawnItem => ({
  slot: 0,
  poolNumber: 1,
  questionId,
  kind,
  points: 1,
  optionOrder: null,
  statementOrder: null,
});

async function allowedBody(studentId: string, questionId: string, now: number) {
  if (!(await practiceList(studentId, now)).some((p) => p.questionId === questionId))
    throw new Error("Câu này chưa mở để luyện lại");
  const body = (await loadBodies([questionId])).get(questionId);
  if (!body || questionGaps(body).length) throw new Error("Câu này không còn dùng được");
  return body;
}

/** The question, without its key. */
export async function practiceQuestion(
  studentId: string,
  questionId: string,
  now = Date.now(),
): Promise<StudentQuestion> {
  const body = await allowedBody(studentId, questionId, now);
  return studentQuestion(body, plain(questionId, body.data.kind));
}

/** Marks one try and shows the key and the worked solution. */
export async function practiceCheck(
  studentId: string,
  questionId: string,
  answer: StudentAnswer,
  now = Date.now(),
): Promise<{ right: boolean; review: ReviewQuestion }> {
  const body = await allowedBody(studentId, questionId, now);
  if (answer.kind !== body.data.kind) throw new Error("Câu trả lời không hợp lệ");
  const item = plain(questionId, body.data.kind);
  const result = scoreAttempt([item], [body], [answer], 1).results[0] ?? null;
  return {
    right: (result?.share ?? 0) >= 1,
    review: reviewQuestion(item, body, answer, result),
  };
}
