// What the teacher's exams say when read together: every counted paper of the teacher's classes
// (all assignments, or one class), with each question's lesson and level. Read only, except for
// the labels the teacher sets (labelQuestions, copyToBank).
import {
  assignedTo,
  countedAttempt,
  readSettings,
  windowState,
  type AssignmentSettings,
  type ItemResult,
} from "./assignment";
import type { AttemptStatus } from "./assignment";
import { NO_SCORE } from "./counted.server";
import { examDb } from "./db.server";
import {
  mean,
  needsAttention,
  questionKey,
  spread,
  suggestLevel,
  type Attention,
  type Spread,
} from "./insights";
import { guessLesson, lessonChoices } from "./lessons11";
import {
  questionBodySchema,
  questionDataSchema,
  type QuestionBody,
  type QuestionKind,
  type QuestionLevel,
} from "./questions";

const PAGE = 1000;
/** The database hands out at most 1000 rows a time. */
async function everyRow<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
  what: string,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(what);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

interface Exam {
  id: string;
  classId: string;
  matrixId: string | null;
  title: string;
  opensAt: string;
  closesAt: string;
  settings: AssignmentSettings;
}
interface Paper {
  exam: Exam;
  studentId: string;
  /** out of 10 */
  score: number;
  at: string;
  items: { questionId: string; share: number }[];
}
interface Student {
  id: string;
  name: string;
  classId: string;
}
interface Loaded {
  classes: { id: string; name: string }[];
  students: Student[];
  exams: Exam[];
  papers: Paper[];
}

/** Every counted paper, oldest exam first. */
export async function loadPapers(
  ownerId: string,
  opts: { classId?: string | null; since?: number | null } = {},
): Promise<Loaded> {
  const db = examDb();
  let classQuery = db.from("exam_classes").select("id,name").eq("owner_id", ownerId);
  if (opts.classId) classQuery = classQuery.eq("id", opts.classId);
  const { data: classRows, error } = await classQuery;
  if (error) throw new Error("Không đọc được danh sách lớp");
  const classes = (classRows ?? []) as { id: string; name: string }[];
  if (opts.classId && !classes.length) throw new Error("Không tìm thấy lớp");
  const classIds = classes.map((c) => c.id);
  const [studentRows, examRows] = await Promise.all([
    everyRow<{ id: string; full_name: string; class_id: string }>(
      (a, b) =>
        db
          .from("exam_students")
          .select("id,full_name,class_id")
          .in("class_id", classIds)
          .order("id")
          .range(a, b),
      "Không đọc được danh sách học sinh",
    ),
    everyRow<{
      id: string;
      class_id: string;
      matrix_id: string | null;
      title: string;
      opens_at: string;
      closes_at: string;
      settings: unknown;
    }>(
      (a, b) =>
        db
          .from("exam_assignments")
          .select("id,class_id,matrix_id,title,opens_at,closes_at,settings")
          .eq("owner_id", ownerId)
          .in("class_id", classIds)
          .order("id")
          .range(a, b),
      "Không đọc được danh sách bài thi",
    ),
  ]);
  const exams = examRows
    .filter((e) => !opts.since || new Date(e.closes_at).getTime() >= opts.since)
    .map((e) => ({
      id: e.id,
      classId: e.class_id,
      matrixId: e.matrix_id,
      title: e.title,
      opensAt: e.opens_at,
      closesAt: e.closes_at,
      settings: readSettings(e.settings),
    }))
    .sort((x, y) => x.opensAt.localeCompare(y.opensAt));
  interface Row {
    id: string;
    assignment_id: string;
    student_id: string;
    status: AttemptStatus;
    score: number | string | null;
    attempt_no: number;
    counts_toward_attempts: boolean;
    finished_at: string | null;
    items: { questionId: string }[] | null;
    results: (ItemResult | null)[] | null;
  }
  const rows: Row[] = [];
  for (let i = 0; i < exams.length; i += 50) {
    const ids = exams.slice(i, i + 50).map((e) => e.id);
    rows.push(
      ...(await everyRow<Row>(
        (a, b) =>
          db
            .from("exam_attempts")
            .select(
              "id,assignment_id,student_id,status,score,attempt_no,counts_toward_attempts,finished_at,items,results",
            )
            .in("assignment_id", ids)
            .order("id")
            .range(a, b),
        "Không đọc được bài làm",
      )),
    );
  }
  const inClass = new Map(studentRows.map((s) => [s.id, s.class_id]));
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    if (r.status === "in_progress" || NO_SCORE.includes(r.status)) continue;
    if (r.score === null || !Number.isFinite(Number(r.score))) continue;
    const k = `${r.assignment_id}|${r.student_id}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const papers: Paper[] = [];
  for (const exam of exams)
    for (const [studentId, classId] of inClass) {
      if (classId !== exam.classId) continue;
      const own = groups.get(`${exam.id}|${studentId}`);
      if (!own) continue;
      const pick = countedAttempt(
        own.map((r) => ({
          id: r.id,
          status: r.status,
          score: Number(r.score),
          attempt_no: r.attempt_no,
          counts: r.counts_toward_attempts,
        })),
        exam.settings,
      );
      const r = own.find((x) => x.id === pick?.id);
      if (!r || !exam.settings.scale) continue;
      papers.push({
        exam,
        studentId,
        score: Math.round((Number(r.score) / exam.settings.scale) * 1000) / 100,
        at: r.finished_at ?? exam.closesAt,
        items: (r.items ?? []).map((it, i) => ({
          questionId: it.questionId,
          share: r.results?.[i]?.share ?? 0,
        })),
      });
    }
  return {
    classes,
    students: studentRows.map((s) => ({ id: s.id, name: s.full_name, classId: s.class_id })),
    exams,
    papers,
  };
}

interface Question {
  id: string;
  bankId: string;
  bankTitle: string;
  inBank: boolean;
  kind: QuestionKind;
  level: QuestionLevel;
  /** "" = no lesson yet */
  lesson: string;
  /** its lesson, or the one guessed from its words while the teacher has not said ("" = neither) */
  shelf: string;
  stem: string;
  data: QuestionBody["data"] | null;
  explained: boolean;
}

/** Every question of the teacher without its pictures, and the lessons to choose from. */
export async function loadQuestions(
  ownerId: string,
): Promise<{ questions: Question[]; lessons: string[] }> {
  const db = examDb();
  const [rows, banks, { data: topicRows }] = await Promise.all([
    everyRow<{
      id: string;
      bank_id: string;
      kind: QuestionKind;
      level: QuestionLevel;
      topic: string | null;
      stem: string | null;
      explained: string | null;
      data: unknown;
    }>(
      (a, b) =>
        db
          .from("exam_questions")
          .select(
            "id,bank_id,kind,level,topic,stem:body->>stem,explained:body->>explanation,data:body->data",
          )
          .eq("owner_id", ownerId)
          .order("id")
          .range(a, b),
      "Không đọc được câu hỏi",
    ),
    everyRow<{ id: string; title: string; topic_id: string | null; purpose: string }>(
      (a, b) =>
        db
          .from("exam_banks")
          .select("id,title,topic_id,purpose")
          .eq("owner_id", ownerId)
          .order("id")
          .range(a, b),
      "Không đọc được ngân hàng đề",
    ),
    db.from("exam_topics").select("id,title,level").eq("owner_id", ownerId),
  ]);
  const topics = new Map(
    ((topicRows ?? []) as { id: string; title: string; level: string }[]).map((t) => [t.id, t]),
  );
  const bankOf = new Map(banks.map((b) => [b.id, b]));
  const lessons = lessonChoices(
    [...topics.values()].filter((t) => t.level === "lesson").map((t) => t.title),
  );
  return {
    lessons,
    questions: rows.map((r) => {
      const bank = bankOf.get(r.bank_id);
      const data = questionDataSchema.safeParse(r.data);
      const lesson =
        r.topic?.trim() || (bank?.topic_id ? (topics.get(bank.topic_id)?.title ?? "").trim() : "");
      return {
        id: r.id,
        bankId: r.bank_id,
        bankTitle: bank?.title ?? "",
        inBank: bank?.purpose === "bank",
        kind: r.kind,
        level: r.level,
        lesson,
        shelf:
          lesson ||
          (data.success ? guessLesson({ stem: r.stem ?? "", data: data.data }, lessons) : null) ||
          "",
        stem: r.stem ?? "",
        data: data.success ? data.data : null,
        explained: !!r.explained?.trim(),
      };
    }),
  };
}

// ---------- labelling ----------

export interface CatalogRow {
  /** questionKey: finds the question again in a Word file being imported */
  key: string;
  /** every copy of the question (the same Word file read again makes new ones) */
  ids: string[];
  kind: QuestionKind;
  level: QuestionLevel;
  /** copies do not all have the same level */
  mixedLevel: boolean;
  lesson: string;
  /** suggested when there is no lesson */
  guess: string | null;
  stem: string;
  /** the exams and dạng toán it is in */
  sources: string[];
  inBank: boolean;
  explained: boolean;
  /** counted papers that had it, and the share of its marks they earned */
  seen: number;
  rate: number | null;
  suggested: QuestionLevel | null;
}

export async function questionCatalog(
  ownerId: string,
): Promise<{ rows: CatalogRow[]; lessons: string[] }> {
  const [{ questions, lessons }, { papers }] = await Promise.all([
    loadQuestions(ownerId),
    loadPapers(ownerId),
  ]);
  const results = new Map<string, { seen: number; sum: number }>();
  for (const p of papers)
    for (const it of p.items) {
      const r = results.get(it.questionId) ?? { seen: 0, sum: 0 };
      r.seen++;
      r.sum += it.share;
      results.set(it.questionId, r);
    }
  const groups = new Map<string, Question[]>();
  for (const q of questions) {
    const key = q.data ? questionKey({ stem: q.stem, data: q.data }) : q.id;
    groups.set(key, [...(groups.get(key) ?? []), q]);
  }
  const rows = [...groups].map(([key, copies]): CatalogRow => {
    const first = copies.find((q) => q.inBank) ?? copies[0]!;
    const seen = copies.reduce((n, q) => n + (results.get(q.id)?.seen ?? 0), 0);
    const sum = copies.reduce((n, q) => n + (results.get(q.id)?.sum ?? 0), 0);
    const rate = seen ? sum / seen : null;
    const lesson = copies.find((q) => q.lesson)?.lesson ?? "";
    return {
      key,
      ids: copies.map((q) => q.id),
      kind: first.kind,
      level: first.level,
      mixedLevel: copies.some((q) => q.level !== first.level),
      lesson,
      guess: lesson ? null : first.shelf || null,
      stem: first.stem,
      sources: [...new Set(copies.map((q) => q.bankTitle))],
      inBank: copies.some((q) => q.inBank),
      explained: copies.some((q) => q.explained),
      seen,
      rate,
      suggested: rate === null ? null : suggestLevel(seen, rate),
    };
  });
  return { rows, lessons };
}

/** Set the level and/or the lesson of many questions at once. */
export async function labelQuestions(
  ownerId: string,
  input: { ids: string[]; level?: QuestionLevel | undefined; lesson?: string | undefined },
): Promise<{ changed: number }> {
  const values = {
    ...(input.level ? { level: input.level } : {}),
    ...(input.lesson !== undefined ? { topic: input.lesson.trim().slice(0, 150) } : {}),
  };
  if (!Object.keys(values).length) return { changed: 0 };
  let changed = 0;
  for (let i = 0; i < input.ids.length; i += 100) {
    const { data, error } = await examDb()
      .from("exam_questions")
      .update(values)
      .eq("owner_id", ownerId)
      .in("id", input.ids.slice(i, i + 100))
      .select("id");
    if (error) throw new Error("Không lưu được nhãn câu hỏi");
    changed += (data ?? []).length;
  }
  return { changed };
}

/** Copy questions (one id each, e.g. out of a Word exam) into a dạng toán of the bank. */
export async function copyToBank(
  ownerId: string,
  input: { ids: string[]; bankId: string },
): Promise<{ copied: number; skipped: number }> {
  const db = examDb();
  const { data: bank } = await db
    .from("exam_banks")
    .select("id,purpose")
    .eq("id", input.bankId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!bank || (bank as { purpose: string }).purpose !== "bank")
    throw new Error("Không tìm thấy dạng toán để chép vào");
  const { data: there } = await db
    .from("exam_questions")
    .select("position,stem:body->>stem,data:body->data")
    .eq("bank_id", input.bankId);
  const have = new Set<string>();
  let position = 0;
  for (const r of (there ?? []) as { position: number; stem: string | null; data: unknown }[]) {
    position = Math.max(position, r.position);
    const d = questionDataSchema.safeParse(r.data);
    if (d.success) have.add(questionKey({ stem: r.stem ?? "", data: d.data }));
  }
  let copied = 0;
  let skipped = 0;
  // pictures travel inside the question: a few at a time
  for (let i = 0; i < input.ids.length; i += 10) {
    const { data, error } = await db
      .from("exam_questions")
      .select("id,kind,level,topic,body")
      .eq("owner_id", ownerId)
      .in("id", input.ids.slice(i, i + 10));
    if (error) throw new Error("Không đọc được câu hỏi");
    const rows = [];
    for (const q of (data ?? []) as {
      kind: string;
      level: string;
      topic: string;
      body: QuestionBody;
    }[]) {
      const key = questionKey(q.body);
      if (have.has(key)) {
        skipped++;
        continue;
      }
      have.add(key);
      rows.push({
        owner_id: ownerId,
        bank_id: input.bankId,
        kind: q.kind,
        level: q.level,
        topic: q.topic ?? "",
        body: q.body,
        position: ++position,
      });
    }
    if (!rows.length) continue;
    const { error: failed } = await db.from("exam_questions").insert(rows as never);
    if (failed) throw new Error(`Chép được ${copied} câu thì gặp lỗi, hãy thử lại`);
    copied += rows.length;
  }
  return { copied, skipped };
}

/** The teacher's own questions, whole, by id; ones that are gone are left out. */
export async function questionBodies(
  ownerId: string,
  ids: string[],
): Promise<Map<string, QuestionBody>> {
  const { data, error } = await examDb()
    .from("exam_questions")
    .select("id,body")
    .eq("owner_id", ownerId)
    .in("id", ids);
  if (error) throw new Error("Không đọc được câu hỏi");
  const out = new Map<string, QuestionBody>();
  for (const q of (data ?? []) as { id: string; body: unknown }[]) {
    const body = questionBodySchema.safeParse(q.body);
    if (body.success) out.set(q.id, body.data);
  }
  return out;
}

// ---------- statistics ----------

export interface LessonRate {
  lesson: string;
  questions: number;
  /** answers read, and the share of the marks earned */
  answers: number;
  rate: number;
  byClass: Record<string, { answers: number; rate: number }>;
}
export interface ExamCompare {
  key: string;
  title: string;
  at: string;
  classes: { classId: string; assignmentId: string; papers: number; mean: number | null }[];
}
export interface TeacherStats {
  classes: ({ id: string; name: string; students: number; exams: number } & Spread)[];
  overall: Spread;
  exams: ExamCompare[];
  lessons: LessonRate[];
  levels: { level: QuestionLevel; answers: number; rate: number }[];
  /** share of answers whose question the teacher has not given a lesson (guessed when possible) */
  unlabelled: number;
  attention: ({ id: string; name: string; className: string } & Attention)[];
}

/** An exam the class really sat (half of it or more): one given again to a few does not count. */
function satBy(exam: Exam, papers: Paper[], students: Student[]): boolean {
  const n = students.filter((s) => s.classId === exam.classId && assignedTo(exam.settings, s.id));
  return n.length > 0 && papers.filter((p) => p.exam.id === exam.id).length >= n.length / 2;
}

function missedOf(s: Student, exams: Exam[], papers: Paper[], now: number): number {
  const took = new Set(papers.filter((p) => p.studentId === s.id).map((p) => p.exam.id));
  return exams
    .filter(
      (e) =>
        e.classId === s.classId &&
        assignedTo(e.settings, s.id) &&
        windowState(e.opensAt, e.closesAt, now) === "closed",
    )
    .slice(-5)
    .filter((e) => !took.has(e.id)).length;
}

class Tally {
  private readonly m = new Map<string, { n: number; sum: number }>();
  add(key: string, share: number) {
    const t = this.m.get(key) ?? { n: 0, sum: 0 };
    t.n++;
    t.sum += share;
    this.m.set(key, t);
  }
  get(key: string) {
    const t = this.m.get(key);
    return { answers: t?.n ?? 0, rate: t ? t.sum / t.n : 0 };
  }
  keys() {
    return [...this.m.keys()];
  }
}

export async function teacherStats(
  ownerId: string,
  opts: { classId?: string | null | undefined; days?: number | null | undefined },
  now = Date.now(),
): Promise<TeacherStats> {
  const [{ questions }, data] = await Promise.all([
    loadQuestions(ownerId),
    loadPapers(ownerId, {
      classId: opts.classId ?? null,
      since: opts.days ? now - opts.days * 86_400_000 : null,
    }),
  ]);
  const { classes, students, exams, papers } = data;
  const info = new Map(questions.map((q) => [q.id, q]));
  const name = new Map(classes.map((c) => [c.id, c.name]));

  const lessons = new Tally();
  const byClass = new Tally();
  const levels = new Tally();
  const seenIn = new Map<string, Set<string>>();
  let answers = 0;
  let unlabelled = 0;
  for (const p of papers)
    for (const it of p.items) {
      const q = info.get(it.questionId);
      if (!q) continue;
      answers++;
      levels.add(q.level, it.share);
      if (!q.lesson) unlabelled++;
      if (!q.shelf) continue;
      lessons.add(q.shelf, it.share);
      byClass.add(`${q.shelf}|${p.exam.classId}`, it.share);
      const key = q.data ? questionKey({ stem: q.stem, data: q.data }) : q.id;
      seenIn.set(q.shelf, (seenIn.get(q.shelf) ?? new Set()).add(key));
    }

  // the same exam given to several classes sits on one row; given twice to a class: two rows
  const rows = new Map<string, ExamCompare>();
  const turn = new Map<string, number>();
  for (const e of exams) {
    const own = papers.filter((p) => p.exam.id === e.id);
    if (!own.length) continue;
    const base = e.matrixId ?? e.title;
    const t = turn.get(`${base}|${e.classId}`) ?? 0;
    turn.set(`${base}|${e.classId}`, t + 1);
    const key = `${base}#${t}`;
    const row = rows.get(key) ?? { key, title: e.title, at: e.opensAt, classes: [] };
    row.classes.push({
      classId: e.classId,
      assignmentId: e.id,
      papers: own.length,
      mean: mean(own.map((p) => p.score)),
    });
    if (e.opensAt > row.at) row.at = e.opensAt;
    rows.set(key, row);
  }

  const sat = exams.filter((e) => satBy(e, papers, students));
  const attention = students
    .flatMap((s) => {
      const own = papers.filter((p) => p.studentId === s.id).map((p) => p.score);
      const a = needsAttention(own, missedOf(s, sat, papers, now));
      return a ? [{ id: s.id, name: s.name, className: name.get(s.classId) ?? "", ...a }] : [];
    })
    .sort((x, y) => y.weight - x.weight);

  return {
    classes: classes
      .map((c) => ({
        id: c.id,
        name: c.name,
        students: students.filter((s) => s.classId === c.id).length,
        exams: new Set(papers.filter((p) => p.exam.classId === c.id).map((p) => p.exam.id)).size,
        ...spread(papers.filter((p) => p.exam.classId === c.id).map((p) => p.score)),
      }))
      .sort((x, y) => x.name.localeCompare(y.name, "vi")),
    overall: spread(papers.map((p) => p.score)),
    exams: [...rows.values()].sort((x, y) => y.at.localeCompare(x.at)),
    lessons: lessons
      .keys()
      .map((lesson) => ({
        lesson,
        questions: seenIn.get(lesson)?.size ?? 0,
        ...lessons.get(lesson),
        byClass: Object.fromEntries(
          classes.flatMap((c) => {
            const t = byClass.get(`${lesson}|${c.id}`);
            return t.answers ? [[c.id, t]] : [];
          }),
        ),
      }))
      .sort((x, y) => x.rate - y.rate),
    levels: (["nb", "th", "vd", "vdc"] as const)
      .map((level) => ({ level, ...levels.get(level) }))
      .filter((l) => l.answers > 0),
    unlabelled: answers ? unlabelled / answers : 0,
    attention,
  };
}

export interface ProgressPoint {
  assignmentId: string;
  title: string;
  at: string;
  score: number;
  classMean: number | null;
}
export interface StudentReport {
  id: string;
  name: string;
  classId: string;
  className: string;
  points: ProgressPoint[];
  mean: number | null;
  missed: number;
  lessons: { lesson: string; answers: number; rate: number }[];
  attention: Attention | null;
}

/** One student over time, next to the class. */
export async function studentReport(
  ownerId: string,
  studentId: string,
  now = Date.now(),
): Promise<StudentReport> {
  const { data: s } = await examDb()
    .from("exam_students")
    .select("id,class_id")
    .eq("id", studentId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!s) throw new Error("Không tìm thấy học sinh");
  const classId = (s as { class_id: string }).class_id;
  const [{ questions }, data] = await Promise.all([
    loadQuestions(ownerId),
    loadPapers(ownerId, { classId }),
  ]);
  const me = data.students.find((x) => x.id === studentId)!;
  const info = new Map(questions.map((q) => [q.id, q]));
  const own = data.papers.filter((p) => p.studentId === studentId);
  const lessons = new Tally();
  for (const p of own)
    for (const it of p.items) {
      const lesson = info.get(it.questionId)?.shelf;
      if (lesson) lessons.add(lesson, it.share);
    }
  const sat = data.exams.filter((e) => satBy(e, data.papers, data.students));
  const missed = missedOf(me, sat, data.papers, now);
  const scores = own.map((p) => p.score);
  return {
    id: me.id,
    name: me.name,
    classId,
    className: data.classes[0]?.name ?? "",
    points: own.map((p) => ({
      assignmentId: p.exam.id,
      title: p.exam.title,
      at: p.exam.opensAt,
      score: p.score,
      classMean: mean(data.papers.filter((x) => x.exam.id === p.exam.id).map((x) => x.score)),
    })),
    mean: mean(scores),
    missed,
    lessons: lessons
      .keys()
      .map((lesson) => ({ lesson, ...lessons.get(lesson) }))
      .sort((x, y) => x.rate - y.rate),
    attention: needsAttention(scores, missed),
  };
}
