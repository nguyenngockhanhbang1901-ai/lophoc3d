// Bài tập về nhà on the server: all reads and writes go through the service role after checking
// the teacher owns the class, or (for students) the exam session and that the homework is theirs.
// Photos live in the private Storage bucket "homework-photos" (made on first use), shown through
// short-lived signed links.
import { LINK_SECONDS, smallOf, withSmall } from "./photo-links";
import { examDb } from "@/lib/exam/db.server";
import { everyRow } from "@/lib/exam/rows";
import { compareByGivenName } from "@/lib/exam/accounts";
import type { GameQuestion } from "@/lib/slides/game";
import { isActive, type StudentStatus } from "@/lib/homeroom/profiles";
import { keyText } from "@/lib/slides/game-run";
import {
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_QUESTION,
  answerValid,
  forStudent,
  hwPublicQuestion,
  hwQuestionsSchema,
  hwState,
  objectiveScore,
  progress,
  mistakeText,
  questionShare,
  type HwPublicQuestion,
  type HwState,
  type ShowKey,
} from "./homework";

import { correctText, type ReviewQuestion } from "@/lib/exam/review";
import {
  correctionExams,
  examIsFor,
  isCorrection,
  wrongAsHomework,
  wrongInFull,
  wrongLabels,
} from "./correction.server";

import {
  asAiQuestion,
  asFixQuestion,
  dropRecord,
  readBacks,
  readRecord,
  readSay,
  writeBacks,
  writeRecord,
  writeSay,
} from "./ai-mark.server";
import {
  applyPatch,
  reportOf,
  type AiData,
  type AiQuestion,
  type AiStudent,
  type Judged,
  type Patch,
} from "./ai-mark";
import {
  applySay,
  backOf,
  canRedo,
  markOld,
  readyOf,
  redoing,
  withSay,
  type Back,
  type Mode,
  type SayPatch,
} from "./ai-review";
import { namesKept } from "@/lib/kept/kept.server";

const BUCKET = "homework-photos";

export interface HwRow {
  id: string;
  owner_id: string;
  class_id: string;
  title: string;
  note: string;
  questions: GameQuestion[];
  opens_at: string;
  closes_at: string;
  target_all: boolean;
  show_key: ShowKey;
  created_at: string;
  updated_at: string;
  /** a student's view of "Sửa bài": `questions` are the ones they got wrong */
  correction?: boolean;
}

interface SubmissionRow {
  id: string;
  assignment_id: string;
  student_id: string;
  owner_id: string;
  answers: Record<string, string>;
  objective_score: number | null;
  teacher_score: number | null;
  teacher_note: string;
  updated_at: string;
}

interface PhotoRow {
  id: string;
  assignment_id: string;
  student_id: string;
  question_id: string;
  path: string;
  created_at: string;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

async function storage() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin.storage;
}

async function ensureBucket() {
  const s = await storage();
  const { data } = await s.getBucket(BUCKET);
  if (data) return;
  const { error } = await s.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: MAX_PHOTO_BYTES,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  });
  if (error && !/already exists/i.test(error.message)) throw new Error("Không tạo được kho ảnh");
}

/** Signed links for stored photos and their small copies (path → url). */
async function photoLinks(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const s = await storage();
  const { data } = await s.from(BUCKET).createSignedUrls(withSmall(paths), LINK_SECONDS);
  for (const r of data ?? []) if (r.path && r.signedUrl) out.set(r.path, r.signedUrl);
  return out;
}
/** A photo as the screens take it: its link, and its small copy when it has one. */
function linkOf(links: Map<string, string>, path: string): { url: string; small?: string } {
  const small = links.get(smallOf(path) ?? "");
  return { url: links.get(path) ?? "", ...(small ? { small } : {}) };
}

// ---------- teacher ----------

async function ownedClass(ownerId: string, classId: string) {
  const { data } = await examDb()
    .from("exam_classes")
    .select("id,name")
    .eq("id", classId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy lớp");
  return data as { id: string; name: string };
}

async function ownedHomework(ownerId: string, id: string): Promise<HwRow> {
  const { data } = await examDb()
    .from("hw_assignments")
    .select("*")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy bài tập");
  return data as unknown as HwRow;
}

export interface RosterStudent {
  id: string;
  fullName: string;
  studentCode: string | null;
}

/** The class's students who are still in it, ABC by given name. */
export async function classRoster(ownerId: string, classId: string): Promise<RosterStudent[]> {
  await ownedClass(ownerId, classId);
  const { data, error } = await examDb()
    .from("exam_students")
    .select("id,full_name,student_code,hr_student_profiles(status)")
    .eq("class_id", classId);
  if (error) throw new Error("Không đọc được danh sách học sinh");
  type Row = {
    id: string;
    full_name: string;
    student_code: string | null;
    hr_student_profiles?: { status: StudentStatus } | { status: StudentStatus }[] | null;
  };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => {
      const p = Array.isArray(r.hr_student_profiles)
        ? r.hr_student_profiles[0]
        : r.hr_student_profiles;
      return !p?.status || isActive(p.status);
    })
    .sort((a, b) => compareByGivenName(a.full_name, b.full_name))
    .map((r) => ({ id: r.id, fullName: r.full_name, studentCode: r.student_code }));
}

export interface HwSummary {
  id: string;
  title: string;
  note: string;
  classId: string;
  className: string;
  opensAt: string;
  closesAt: string;
  state: HwState;
  targetAll: boolean;
  targetIds: string[];
  showKey: ShowKey;
  questions: GameQuestion[];
  /** students it is for, how many have sent anything, and how many everything */
  assigned: number;
  started: number;
  finished: number;
}

export async function listHomework(ownerId: string): Promise<HwSummary[]> {
  const db = examDb();
  const { data, error } = await db
    .from("hw_assignments")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error("Chưa đọc được bài tập về nhà");
  // "Sửa bài" of an exam is looked after from the exam itself
  const rows = ((data ?? []) as unknown as HwRow[]).filter((r) => !isCorrection(r));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const classIds = [...new Set(rows.map((r) => r.class_id))];
  const [{ data: classes }, { data: targets }, { data: subs }, photos, { data: students }] =
    await Promise.all([
      db.from("exam_classes").select("id,name").in("id", classIds),
      db.from("hw_targets").select("assignment_id,student_id").in("assignment_id", ids),
      db.from("hw_submissions").select("assignment_id,student_id,answers").in("assignment_id", ids),
      everyRow<{ assignment_id: string; student_id: string; question_id: string }>(
        () =>
          db
            .from("hw_photos")
            .select("assignment_id,student_id,question_id")
            .in("assignment_id", ids),
        "id",
      ),
      db.from("exam_students").select("id,class_id").in("class_id", classIds),
    ]);
  const className = new Map(
    ((classes ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]),
  );
  const targetsOf = new Map<string, string[]>();
  for (const t of (targets ?? []) as { assignment_id: string; student_id: string }[])
    targetsOf.set(t.assignment_id, [...(targetsOf.get(t.assignment_id) ?? []), t.student_id]);
  const startedOf = new Map<string, Set<string>>();
  for (const s of [
    ...((subs ?? []) as { assignment_id: string; student_id: string }[]),
    ...(photos ?? []),
  ]) {
    const set = startedOf.get(s.assignment_id) ?? new Set<string>();
    set.add(s.student_id);
    startedOf.set(s.assignment_id, set);
  }
  const answersOf = new Map(
    (
      (subs ?? []) as {
        assignment_id: string;
        student_id: string;
        answers: Record<string, string> | null;
      }[]
    ).map((s) => [`${s.assignment_id} ${s.student_id}`, s.answers ?? {}]),
  );
  const photosOf = new Map<string, Record<string, number>>();
  for (const p of photos ?? []) {
    const k = `${p.assignment_id} ${p.student_id}`;
    const c = photosOf.get(k) ?? {};
    c[p.question_id] = (c[p.question_id] ?? 0) + 1;
    photosOf.set(k, c);
  }
  const classSize = new Map<string, number>();
  for (const s of (students ?? []) as { class_id: string }[])
    classSize.set(s.class_id, (classSize.get(s.class_id) ?? 0) + 1);
  return rows.map((r) => {
    const targetIds = targetsOf.get(r.id) ?? [];
    return {
      id: r.id,
      title: r.title,
      note: r.note,
      classId: r.class_id,
      className: className.get(r.class_id) ?? "",
      opensAt: r.opens_at,
      closesAt: r.closes_at,
      state: hwState(r.opens_at, r.closes_at),
      targetAll: r.target_all,
      targetIds,
      showKey: r.show_key,
      questions: r.questions,
      assigned: r.target_all ? (classSize.get(r.class_id) ?? 0) : targetIds.length,
      started: startedOf.get(r.id)?.size ?? 0,
      finished: [...(startedOf.get(r.id) ?? [])].filter((s) => {
        const k = `${r.id} ${s}`;
        const { done, total } = progress(
          r.questions,
          answersOf.get(k) ?? {},
          photosOf.get(k) ?? {},
        );
        return done === total;
      }).length,
    };
  });
}

export interface HwInput {
  id: string | null;
  classId: string;
  title: string;
  note: string;
  questions: GameQuestion[];
  opensAt: string;
  closesAt: string;
  targetAll: boolean;
  targetIds: string[];
  showKey: ShowKey;
}

export async function saveHomework(ownerId: string, input: HwInput): Promise<string> {
  const questions = hwQuestionsSchema.parse(input.questions);
  if (new Set(questions.map((q) => q.id)).size !== questions.length)
    throw new Error("Hai câu hỏi trùng mã");
  if (new Date(input.closesAt) <= new Date(input.opensAt))
    throw new Error("Giờ đóng bài phải sau giờ mở bài");
  await ownedClass(ownerId, input.classId);
  const roster = await classRoster(ownerId, input.classId);
  const inClass = new Set(roster.map((s) => s.id));
  const targetIds = input.targetAll
    ? []
    : [...new Set(input.targetIds)].filter((id) => inClass.has(id));
  if (!input.targetAll && !targetIds.length) throw new Error("Hãy chọn ít nhất một học sinh");

  const db = examDb();
  const row = {
    owner_id: ownerId,
    class_id: input.classId,
    title: input.title.trim().slice(0, 200) || "Bài tập về nhà",
    note: input.note.slice(0, 2000),
    questions: questions as never,
    opens_at: input.opensAt,
    closes_at: input.closesAt,
    target_all: input.targetAll,
    show_key: input.showKey,
    updated_at: new Date().toISOString(),
  };
  let id = input.id;
  const fresh = !id;
  if (id) {
    const old = await ownedHomework(ownerId, id);
    const { error } = await db
      .from("hw_assignments")
      .update(row)
      .eq("id", id)
      .eq("owner_id", ownerId);
    if (error) throw new Error("Không lưu được bài tập");
    // answers of questions that changed are marked again; the class cannot change once sent
    if (old.class_id !== input.classId) {
      const { count } = await db
        .from("hw_submissions")
        .select("id", { count: "exact", head: true })
        .eq("assignment_id", id);
      if ((count ?? 0) > 0) throw new Error("Đã có học sinh làm bài: không đổi lớp được");
    }
    await rescore(id, questions);
  } else {
    const { data, error } = await db.from("hw_assignments").insert(row).select("id").single();
    if (error || !data) throw new Error("Không lưu được bài tập");
    id = (data as { id: string }).id;
  }
  await db.from("hw_targets").delete().eq("assignment_id", id);
  if (targetIds.length)
    await db
      .from("hw_targets")
      .insert(targetIds.map((student_id) => ({ assignment_id: id!, student_id })));
  if (fresh) {
    const { notifyQuietly } = await import("@/lib/push/push.server");
    const { noticeTime } = await import("@/lib/exam/retakes.server");
    await notifyQuietly(ownerId, input.targetAll ? [...inClass] : targetIds, {
      title: "Bài tập về nhà mới",
      body: `"${row.title}", hạn nộp ${noticeTime(input.closesAt)}.`,
      tag: `hw-${id}`,
      tab: "homework",
    });
  }
  return id;
}

async function rescore(assignmentId: string, questions: GameQuestion[]) {
  const db = examDb();
  const { data } = await db
    .from("hw_submissions")
    .select("id,answers")
    .eq("assignment_id", assignmentId);
  for (const s of (data ?? []) as { id: string; answers: Record<string, string> }[])
    await db
      .from("hw_submissions")
      .update({ objective_score: objectiveScore(questions, s.answers ?? {}) })
      .eq("id", s.id);
}

export async function deleteHomework(ownerId: string, id: string): Promise<void> {
  await ownedHomework(ownerId, id);
  const db = examDb();
  const { data: photos } = await db.from("hw_photos").select("path").eq("assignment_id", id);
  const paths = withSmall(((photos ?? []) as { path: string }[]).map((p) => p.path));
  if (paths.length) {
    const s = await storage();
    for (let i = 0; i < paths.length; i += 100)
      await s.from(BUCKET).remove(paths.slice(i, i + 100));
  }
  const { error } = await db.from("hw_assignments").delete().eq("id", id).eq("owner_id", ownerId);
  if (error) throw new Error("Không xóa được bài tập");
  await dropRecord(ownerId, id).catch(() => undefined);
}

/** Close at once (a closing time in the past); open again by saving a later time. */
export async function closeHomeworkNow(ownerId: string, id: string): Promise<void> {
  const hw = await ownedHomework(ownerId, id);
  const now = new Date();
  const opens =
    new Date(hw.opens_at) < now ? hw.opens_at : new Date(now.getTime() - 60_000).toISOString();
  await examDb()
    .from("hw_assignments")
    .update({ closes_at: now.toISOString(), opens_at: opens, updated_at: now.toISOString() })
    .eq("id", id)
    .eq("owner_id", ownerId);
}

export interface HwResultRow {
  studentId: string;
  fullName: string;
  done: number;
  total: number;
  objectiveScore: number | null;
  teacherScore: number | null;
  teacherNote: string;
  photos: number;
  updatedAt: string | null;
  /** "Sửa bài": why there is nothing to correct */
  nothing?: "no_exam" | "all_right";
  /** given back from the report: how many of its questions are right */
  back?: { at: string; right: number; total: number };
}

export async function homeworkResults(
  ownerId: string,
  id: string,
): Promise<{ homework: HwSummary; rows: HwResultRow[] }> {
  const row = await ownedHomework(ownerId, id);
  const exam = isCorrection(row) ? ((await correctionExams([id])).get(id) ?? null) : null;
  const homework = exam
    ? correctionSummary(row, await ownedClass(ownerId, row.class_id))
    : (await listHomework(ownerId)).find((h) => h.id === id);
  if (!homework) throw new Error("Không tìm thấy bài tập");
  const roster = await classRoster(ownerId, homework.classId);
  const targets = new Set(homework.targetIds);
  const students = exam
    ? roster.filter((s) => examIsFor(exam, s.id))
    : homework.targetAll
      ? roster
      : roster.filter((s) => targets.has(s.id));
  const db = examDb();
  const [{ data: subs }, { data: photos }, backs] = await Promise.all([
    db.from("hw_submissions").select("*").eq("assignment_id", id),
    db.from("hw_photos").select("student_id,question_id,created_at").eq("assignment_id", id),
    readBacks(ownerId, id),
  ]);
  const subOf = new Map(((subs ?? []) as unknown as SubmissionRow[]).map((s) => [s.student_id, s]));
  const photoCounts = new Map<string, Record<string, number>>();
  const lastPhoto = new Map<string, string>();
  for (const p of (photos ?? []) as {
    student_id: string;
    question_id: string;
    created_at: string;
  }[]) {
    const c = photoCounts.get(p.student_id) ?? {};
    c[p.question_id] = (c[p.question_id] ?? 0) + 1;
    photoCounts.set(p.student_id, c);
    if (!lastPhoto.has(p.student_id) || lastPhoto.get(p.student_id)! < p.created_at)
      lastPhoto.set(p.student_id, p.created_at);
  }
  const rows = students.map((s): HwResultRow => {
    const sub = subOf.get(s.id);
    const counts = photoCounts.get(s.id) ?? {};
    const wrong = exam?.students.get(s.id);
    const { done, total } = progress(
      exam ? (wrong ? wrongAsHomework(wrong) : []) : homework.questions,
      sub?.answers ?? {},
      counts,
    );
    const times = [sub?.updated_at, lastPhoto.get(s.id)].filter(Boolean) as string[];
    return {
      studentId: s.id,
      fullName: s.fullName,
      done,
      total,
      objectiveScore: num(sub?.objective_score),
      teacherScore: num(sub?.teacher_score),
      teacherNote: sub?.teacher_note ?? "",
      photos: Object.values(counts).reduce((a, b) => a + b, 0),
      updatedAt: times.sort().pop() ?? null,
      ...(backs[s.id] ? { back: { at: backs[s.id]!.at, ...rightOf(backs[s.id]!) } } : {}),
      ...(exam && !wrong ? { nothing: "no_exam" as const } : {}),
      ...(exam && wrong && !total ? { nothing: "all_right" as const } : {}),
    };
  });
  return { homework, rows };
}

const rightOf = (b: Back) => {
  const all = Object.values(b.q);
  return { right: all.filter((q) => q.verdict === "right").length, total: all.length };
};

/** A correction as the teacher's results screen names it. */
function correctionSummary(r: HwRow, cls: { id: string; name: string }): HwSummary {
  return {
    id: r.id,
    title: r.title,
    note: r.note,
    classId: cls.id,
    className: cls.name,
    opensAt: r.opens_at,
    closesAt: r.closes_at,
    state: hwState(r.opens_at, r.closes_at),
    targetAll: true,
    targetIds: [],
    showKey: r.show_key,
    questions: [],
    assigned: 0,
    started: 0,
    finished: 0,
  };
}

export interface HwQuestionWork {
  /** "Sửa bài": the exam question as the student answered it */
  fix?: { label: string; review: ReviewQuestion };
  question: GameQuestion;
  answer: string | null;
  /** 0–1 earned, null for essays / no key */
  share: number | null;
  key: string;
  photos: { id: string; url: string; small?: string; at: string }[];
  /** what the AI made of the photos (a suggestion, for the teacher only) */
  ai?: Judged;
}

/** Everything "Báo cáo bài tập" works with: who has what to do, texts, keys and photo links. */
export async function homeworkForAi(ownerId: string, id: string): Promise<AiData> {
  const hw = await ownedHomework(ownerId, id);
  const { homework, rows } = await homeworkResults(ownerId, id);
  const db = examDb();
  const [{ data: subs }, photos, record, say, backs] = await Promise.all([
    db.from("hw_submissions").select("student_id,answers").eq("assignment_id", id),
    everyRow<PhotoRow>(() => db.from("hw_photos").select("*").eq("assignment_id", id), "id"),
    readRecord(ownerId, id),
    readSay(ownerId, id, usualMode(hw)),
    readBacks(ownerId, id),
  ]);
  if (!photos) throw new Error("Không đọc được ảnh bài làm");
  const answers = new Map(
    ((subs ?? []) as { student_id: string; answers: Record<string, string> | null }[]).map((s) => [
      s.student_id,
      s.answers ?? {},
    ]),
  );
  const exam = isCorrection(hw) ? ((await correctionExams([id])).get(id) ?? null) : null;
  const questions: Record<string, AiQuestion> = {};
  if (!exam) hw.questions.forEach((q, i) => (questions[q.id] = asAiQuestion(q, `Câu ${i + 1}`)));
  const has = new Set(photos.map((p) => `${p.student_id} ${p.question_id}`));
  const students: AiStudent[] = [];
  // the texts of a paper are read only when there is something to judge
  const { inParallel } = await import("@/lib/offline/offline");
  const papers = new Map(
    exam
      ? await inParallel(
          rows.filter((r) => r.photos > 0),
          8,
          async (r) => {
            const w = exam.students.get(r.studentId);
            return [r.studentId, w ? await wrongInFull(exam, w) : null] as const;
          },
        )
      : [],
  );
  for (const r of rows) {
    const base = {
      id: r.studentId,
      name: r.fullName,
      teacherScore: r.teacherScore,
      teacherNote: r.teacherNote,
    };
    const wrong = exam?.students.get(r.studentId);
    if (exam) {
      const full = papers.get(r.studentId);
      for (const [q, f] of full ?? [])
        questions[`${r.studentId}:${q}`] = asFixQuestion(f.label, f.review);
      const labels = wrong ? wrongLabels(wrong) : null;
      students.push({
        ...base,
        items: (wrong ? wrongAsHomework(wrong) : []).map((q) => ({
          label: labels?.get(q.id) ?? "",
          questionId: q.id,
          ref: `${r.studentId}:${q.id}`,
          share: null,
          answered: has.has(`${r.studentId} ${q.id}`),
        })),
      });
      continue;
    }
    const mine = answers.get(r.studentId) ?? {};
    students.push({
      ...base,
      items: hw.questions.map((q) => ({
        questionId: q.id,
        ref: q.id,
        share: questionShare(q, mine[q.id]),
        answered:
          q.data.kind === "essay" ? has.has(`${r.studentId} ${q.id}`) : !!mine[q.id]?.trim(),
      })),
    });
  }
  const known = new Set(students.map((s) => s.id));
  const list = photos.filter((p) => known.has(p.student_id));
  const links = await photoLinks(list.map((p) => p.path));
  return {
    title: hw.title,
    className: homework.className,
    closesAt: hw.closes_at,
    closed: homework.state === "closed",
    questions,
    students,
    photos: markOld(
      list
        .filter((p) => links.has(p.path))
        .map((p) => ({
          id: p.id,
          studentId: p.student_id,
          questionId: p.question_id,
          ...linkOf(links, p.path),
          at: new Date(p.created_at).toISOString(),
        })),
      backs,
    ).sort((a, b) => a.at.localeCompare(b.at)),
    record,
    say,
    backs,
  };
}
const usualMode = (hw: HwRow): Mode => (isCorrection(hw) ? "tell" : "score");

/** Only what is new is written, over what is there now: a result is never lost to an older copy. */
export async function saveAiPatch(ownerId: string, id: string, patch: Patch): Promise<void> {
  await ownedHomework(ownerId, id);
  await writeRecord(ownerId, id, applyPatch(await readRecord(ownerId, id), patch));
}
export async function saveSayPatch(ownerId: string, id: string, patch: SayPatch): Promise<void> {
  const hw = await ownedHomework(ownerId, id);
  await writeSay(ownerId, id, applySay(await readSay(ownerId, id, usualMode(hw)), patch));
  // what the teacher approved approves the lines read while marking it (training data)
  const ok = Object.entries(patch.judged ?? {}).flatMap(([studentId, list]) =>
    Object.entries(list ?? {}).flatMap(([questionId, j]) =>
      (j as { ok?: boolean } | undefined)?.ok ? [{ studentId, questionId }] : [],
    ),
  );
  if (ok.length)
    await import("@/lib/ink/ink.server")
      .then((m) => m.approveHw(ownerId, id, ok))
      .catch(() => undefined);
}

/**
 * What was judged goes to these students: question by question, with the mark or without one.
 * Worked out here again; those with something still waiting for the teacher are left out.
 */
export async function giveBack(
  ownerId: string,
  input: { id: string; studentIds: string[]; mode: Mode; until: string | null },
): Promise<{ sent: number }> {
  if (input.until && new Date(input.until).getTime() <= Date.now())
    throw new Error("Hạn sửa lại phải sau bây giờ");
  const d = await homeworkForAi(ownerId, input.id);
  if (d.say?.mode !== input.mode) await saveSayPatch(ownerId, input.id, { mode: input.mode });
  const r = withSay(d, d.record, d.say!);
  const wanted = new Set(input.studentIds);
  const lines = readyOf(d, r, reportOf(d, r), input.mode, input.until).send.filter((l) =>
    wanted.has(l.id),
  );
  if (!lines.length) return { sent: 0 };
  await import("@/lib/ink/ink.server")
    .then((m) =>
      m.approveHw(
        ownerId,
        input.id,
        lines.map((l) => ({ studentId: l.id })),
      ),
    )
    .catch(() => undefined);
  const at = new Date().toISOString();
  const given = new Map(lines.map((l) => [l.id, backOf(d, r, l, input.mode, input.until, at)]));
  const db = examDb();
  const { data } = await db
    .from("hw_submissions")
    .select("id,student_id,teacher_score")
    .eq("assignment_id", input.id);
  const had = new Map(
    ((data ?? []) as { id: string; student_id: string; teacher_score: unknown }[]).map((s) => [
      s.student_id,
      s,
    ]),
  );
  const { inParallel } = await import("@/lib/offline/offline");
  await inParallel([...given], 8, async ([studentId, b]) => {
    const row = had.get(studentId);
    if (num(row?.teacher_score) === b.score) return;
    const values = { teacher_score: b.score, updated_at: at };
    const { error } = row
      ? await db.from("hw_submissions").update(values).eq("id", row.id)
      : await db.from("hw_submissions").insert({
          ...values,
          assignment_id: input.id,
          student_id: studentId,
          owner_id: ownerId,
          answers: {},
        });
    if (error) throw new Error("Không ghi được điểm, hãy thử lại");
  });
  await writeBacks(ownerId, input.id, {
    ...(await readBacks(ownerId, input.id)),
    ...Object.fromEntries(given),
  });
  if (input.until) {
    const { askRedo } = await import("./ai-job.server");
    await askRedo(ownerId, input.id, input.until);
  }
  const { notifyQuietly } = await import("@/lib/push/push.server");
  const { noticeTime } = await import("@/lib/exam/retakes.server");
  await notifyQuietly(ownerId, [...given.keys()], {
    title: "Bài tập đã được chấm",
    body: `"${d.title}" đã có kết quả từng câu.${input.until ? ` Câu sai được sửa lại đến ${noticeTime(input.until)}.` : ""}`,
    tag: `hw-back-${input.id}`,
    tab: "homework",
  });
  return { sent: given.size };
}

/** One student's work, question by question, with photo links (teacher). */
export async function homeworkWork(
  ownerId: string,
  id: string,
  studentId: string,
): Promise<{
  fullName: string;
  teacherScore: number | null;
  teacherNote: string;
  objectiveScore: number | null;
  items: HwQuestionWork[];
}> {
  const hw = await ownedHomework(ownerId, id);
  const db = examDb();
  const [{ data: st }, { data: sub }, { data: photos }] = await Promise.all([
    db.from("exam_students").select("full_name,class_id").eq("id", studentId).maybeSingle(),
    db
      .from("hw_submissions")
      .select("*")
      .eq("assignment_id", id)
      .eq("student_id", studentId)
      .maybeSingle(),
    db
      .from("hw_photos")
      .select("*")
      .eq("assignment_id", id)
      .eq("student_id", studentId)
      .order("created_at", { ascending: true }),
  ]);
  const student = st as { full_name: string; class_id: string } | null;
  if (!student || student.class_id !== hw.class_id) throw new Error("Không tìm thấy học sinh");
  const s = sub as unknown as SubmissionRow | null;
  const list = (photos ?? []) as PhotoRow[];
  const links = await photoLinks(list.map((p) => p.path));
  const exam = isCorrection(hw) ? (await correctionExams([id], studentId)).get(id) : undefined;
  const wrong = exam?.students.get(studentId);
  const full = exam && wrong ? await wrongInFull(exam, wrong) : null;
  const [record, say] = await Promise.all([
    readRecord(ownerId, id).catch(() => null),
    readSay(ownerId, id, usualMode(hw)).catch(() => null),
  ]);
  const judged = { ...record?.judged[studentId], ...say?.judged[studentId] };
  return {
    fullName: student.full_name,
    teacherScore: num(s?.teacher_score),
    teacherNote: s?.teacher_note ?? "",
    objectiveScore: num(s?.objective_score),
    items: (wrong ? wrongAsHomework(wrong) : hw.questions).map((q) => {
      const answer = s?.answers?.[q.id] ?? null;
      const fix = full?.get(q.id);
      return {
        ...(fix ? { fix } : {}),
        ...(judged[q.id] ? { ai: judged[q.id]! } : {}),
        question: q,
        answer,
        share: questionShare(q, answer ?? undefined),
        key: keyText(q),
        photos: list
          .filter((p) => p.question_id === q.id)
          .map((p) => ({ id: p.id, ...linkOf(links, p.path), at: p.created_at })),
      };
    }),
  };
}

export async function markHomework(
  ownerId: string,
  input: { id: string; studentId: string; score: number | null; note: string },
): Promise<void> {
  const hw = await ownedHomework(ownerId, input.id);
  const db = examDb();
  const { data: st } = await db
    .from("exam_students")
    .select("class_id")
    .eq("id", input.studentId)
    .maybeSingle();
  if (!st || (st as { class_id: string }).class_id !== hw.class_id)
    throw new Error("Không tìm thấy học sinh");
  const { data: existing } = await db
    .from("hw_submissions")
    .select("id")
    .eq("assignment_id", hw.id)
    .eq("student_id", input.studentId)
    .maybeSingle();
  const values = {
    teacher_score: input.score,
    teacher_note: input.note.slice(0, 2000),
    updated_at: new Date().toISOString(),
  };
  const { error } = existing
    ? await db
        .from("hw_submissions")
        .update(values)
        .eq("id", (existing as { id: string }).id)
    : await db.from("hw_submissions").insert({
        ...values,
        assignment_id: hw.id,
        student_id: input.studentId,
        owner_id: ownerId,
        answers: {},
      });
  if (error) throw new Error("Không lưu được điểm");
}

// ---------- student ----------

interface StudentLike {
  id: string;
  class_id: string;
}

async function studentHomeworkRows(student: StudentLike): Promise<HwRow[]> {
  const db = examDb();
  const [{ data }, { data: mine }] = await Promise.all([
    db
      .from("hw_assignments")
      .select("*")
      .eq("class_id", student.class_id)
      .lte("opens_at", new Date().toISOString())
      .order("closes_at", { ascending: false })
      .limit(100),
    db.from("hw_targets").select("assignment_id").eq("student_id", student.id),
  ]);
  const targets = new Set(
    ((mine ?? []) as { assignment_id: string }[]).map((t) => t.assignment_id),
  );
  // whole-class homework, or homework this student was picked for
  const rows = ((data ?? []) as unknown as HwRow[]).filter((h) =>
    forStudent(h, student, targets.has(h.id) ? new Set([student.id]) : new Set()),
  );
  const exams = await correctionExams(
    rows.filter(isCorrection).map((r) => r.id),
    student.id,
  );
  // "Sửa bài": this student's wrong questions, once the exam is over for everyone
  return rows.flatMap((r) => {
    if (!isCorrection(r)) return [r];
    const exam = exams.get(r.id);
    const wrong = exam?.students.get(student.id);
    if (!exam || !wrong?.indexes.length || Date.now() < new Date(exam.closesAt).getTime())
      return [];
    return [{ ...r, questions: wrongAsHomework(wrong), correction: true }];
  });
}

async function studentHomework(student: StudentLike, id: string): Promise<HwRow> {
  const rows = await studentHomeworkRows(student);
  const hw = rows.find((r) => r.id === id);
  if (!hw) throw new Error("Không tìm thấy bài tập này");
  return hw;
}

/** What the student was given back, by homework; homework never given back is not in it. */
async function myBacks(
  rows: readonly { id: string; owner_id: string }[],
  studentId: string,
): Promise<Map<string, Back>> {
  const out = new Map<string, Back>();
  for (const owner of new Set(rows.map((r) => r.owner_id))) {
    const there = new Set(await namesKept(`${owner}/hw-back`));
    await Promise.all(
      rows
        .filter((r) => r.owner_id === owner && there.has(`${r.id}.json`))
        .map(async (r) => {
          const b = (await readBacks(owner, r.id))[studentId];
          if (b) out.set(r.id, b);
        }),
    );
  }
  return out;
}

export interface MyHwItem {
  id: string;
  /** "Sửa bài" of the exam with this id */
  correction: boolean;
  title: string;
  opensAt: string;
  closesAt: string;
  state: HwState;
  done: number;
  total: number;
  teacherScore: number | null;
  objectiveScore: number | null;
  /** given back: questions right, and until when the wrong ones may be sent again */
  back: { right: number; total: number; redo: string | null } | null;
}

export async function myHomework(student: StudentLike): Promise<MyHwItem[]> {
  const rows = await studentHomeworkRows(student);
  if (!rows.length) return [];
  const db = examDb();
  const ids = rows.map((r) => r.id);
  const [backs, { data: subs }, { data: photos }] = await Promise.all([
    myBacks(rows, student.id),
    db.from("hw_submissions").select("*").eq("student_id", student.id).in("assignment_id", ids),
    db
      .from("hw_photos")
      .select("assignment_id,question_id")
      .eq("student_id", student.id)
      .in("assignment_id", ids),
  ]);
  const subOf = new Map(
    ((subs ?? []) as unknown as SubmissionRow[]).map((s) => [s.assignment_id, s]),
  );
  return rows.map((r) => {
    const counts: Record<string, number> = {};
    for (const p of (photos ?? []) as { assignment_id: string; question_id: string }[])
      if (p.assignment_id === r.id) counts[p.question_id] = (counts[p.question_id] ?? 0) + 1;
    const sub = subOf.get(r.id);
    const state = hwState(r.opens_at, r.closes_at);
    const back = backs.get(r.id);
    return {
      id: r.id,
      back: back ? { ...rightOf(back), redo: redoing(back) } : null,
      correction: !!r.correction,
      title: r.title,
      opensAt: r.opens_at,
      closesAt: r.closes_at,
      state,
      ...progress(r.questions, sub?.answers ?? {}, counts),
      teacherScore: num(sub?.teacher_score),
      // the computer's mark only once the key may be shown
      objectiveScore:
        state === "closed" && r.show_key === "after_close" ? num(sub?.objective_score) : null,
    };
  });
}

export interface MyHwQuestion {
  question: HwPublicQuestion;
  answer: string | null;
  photos: { id: string; url: string; small?: string; old?: boolean }[];
  /** given back: right or not, and what the teacher says; "redo" = may be sent again now */
  back: { verdict: Back["q"][string]["verdict"]; note: string; redo: boolean } | null;
  /** after closing (when the teacher allows): the key, the worked solution and the result */
  key: string | null;
  explanation: string | null;
  share: number | null;
  /** "Sửa bài": the exam question as it was, and what the student answered (no key) */
  fix: {
    label: string;
    options: string[];
    statements: string[];
    optionMedia: ReviewQuestion["optionMedia"];
    mistake: string;
  } | null;
}

export interface MyHwView {
  correction: boolean;
  id: string;
  title: string;
  note: string;
  opensAt: string;
  closesAt: string;
  state: HwState;
  showKey: ShowKey;
  teacherScore: number | null;
  teacherNote: string;
  objectiveScore: number | null;
  /** given back, and until when the wrong questions may be sent again */
  back: { right: number; total: number; mode: Mode; redo: string | null } | null;
  items: MyHwQuestion[];
}

export async function openMyHomework(student: StudentLike, id: string): Promise<MyHwView> {
  const hw = await studentHomework(student, id);
  const db = examDb();
  const [{ data: sub }, { data: photos }] = await Promise.all([
    db
      .from("hw_submissions")
      .select("*")
      .eq("assignment_id", id)
      .eq("student_id", student.id)
      .maybeSingle(),
    db
      .from("hw_photos")
      .select("*")
      .eq("assignment_id", id)
      .eq("student_id", student.id)
      .order("created_at", { ascending: true }),
  ]);
  const s = sub as unknown as SubmissionRow | null;
  const list = (photos ?? []) as PhotoRow[];
  const links = await photoLinks(list.map((p) => p.path));
  const state = hwState(hw.opens_at, hw.closes_at);
  const reveal = state === "closed" && hw.show_key === "after_close";
  const exam = hw.correction ? (await correctionExams([id], student.id)).get(id) : undefined;
  const wrong = exam?.students.get(student.id);
  const [full, back, keyNow] = await Promise.all([
    exam && wrong ? wrongInFull(exam, wrong) : null,
    myBacks([hw], student.id).then((m) => m.get(id)),
    // the teacher lets the right answers be seen while correcting (never the worked solutions)
    exam
      ? readSay(hw.owner_id, id, "tell").then(
          (s) => !!s.keyNow,
          () => false,
        )
      : false,
  ]);
  // what is being done again is not told yet
  const mayRead = (questionId: string) => reveal && !canRedo(back, questionId);
  const minePhotos = (questionId: string) =>
    list
      .filter((p) => p.question_id === questionId)
      .map((p) => ({
        id: p.id,
        ...linkOf(links, p.path),
        ...(canRedo(back, questionId) && new Date(p.created_at) <= new Date(back!.at)
          ? { old: true }
          : {}),
      }));
  const mineBack = (questionId: string, essay: boolean) => {
    const q = back?.q[questionId];
    return q ? { ...q, redo: essay && canRedo(back, questionId) } : null;
  };
  return {
    back: back ? { ...rightOf(back), mode: back.mode, redo: redoing(back) } : null,
    correction: !!hw.correction,
    id: hw.id,
    title: hw.title,
    note: hw.note,
    opensAt: hw.opens_at,
    closesAt: hw.closes_at,
    state,
    showKey: hw.show_key,
    teacherScore: num(s?.teacher_score),
    teacherNote: s?.teacher_note ?? "",
    objectiveScore: reveal ? num(s?.objective_score) : null,
    items: hw.questions.map((q) => {
      const answer = s?.answers?.[q.id] ?? null;
      const fix = full?.get(q.id);
      if (fix) {
        const r = fix.review;
        return {
          question: { id: q.id, kind: "essay" as const, stem: r.stem, media: r.media },
          answer: null,
          photos: minePhotos(q.id),
          back: mineBack(q.id, true),
          key: mayRead(q.id) || keyNow ? correctText(r.correct) || null : null,
          explanation: mayRead(q.id) ? r.explanation || null : null,
          share: null,
          fix: {
            label: fix.label,
            options: r.options,
            statements: r.statements,
            optionMedia: r.optionMedia,
            mistake: mistakeText(r),
          },
        };
      }
      return {
        fix: null,
        question: hwPublicQuestion(q),
        answer,
        photos: minePhotos(q.id),
        back: mineBack(q.id, q.data.kind === "essay"),
        key: mayRead(q.id) ? keyText(q) : null,
        explanation: mayRead(q.id) ? q.explanation || null : null,
        share: reveal ? questionShare(q, answer ?? undefined) : null,
      };
    }),
  };
}

/** When the work was given back, if this question may be sent again now. */
async function redoSince(hw: HwRow, studentId: string, questionId: string) {
  if (hwState(hw.opens_at, hw.closes_at) !== "closed") return null;
  const b = (await myBacks([hw], studentId)).get(hw.id);
  return canRedo(b, questionId) ? b!.at : null;
}

function requireOpen(hw: HwRow) {
  const state = hwState(hw.opens_at, hw.closes_at);
  if (state === "closed") throw new Error("Bài tập đã đóng, không gửi thêm được");
  if (state === "upcoming") throw new Error("Bài tập chưa mở");
}

export async function saveMyAnswer(
  student: StudentLike,
  input: { id: string; questionId: string; answer: string | null },
): Promise<void> {
  const hw = await studentHomework(student, input.id);
  requireOpen(hw);
  const q = hw.questions.find((x) => x.id === input.questionId);
  if (!q || q.data.kind === "essay") throw new Error("Không tìm thấy câu hỏi");
  if (input.answer !== null && !answerValid(q, input.answer))
    throw new Error("Câu trả lời không hợp lệ");
  const db = examDb();
  const { data: existing } = await db
    .from("hw_submissions")
    .select("id,answers")
    .eq("assignment_id", hw.id)
    .eq("student_id", student.id)
    .maybeSingle();
  const answers = { ...((existing as { answers: Record<string, string> } | null)?.answers ?? {}) };
  if (input.answer === null) delete answers[q.id];
  else answers[q.id] = input.answer.trim();
  const values = {
    answers: answers as never,
    objective_score: objectiveScore(hw.questions, answers),
    updated_at: new Date().toISOString(),
  };
  const { error } = existing
    ? await db
        .from("hw_submissions")
        .update(values)
        .eq("id", (existing as { id: string }).id)
    : await db.from("hw_submissions").insert({
        ...values,
        assignment_id: hw.id,
        student_id: student.id,
        owner_id: hw.owner_id,
      });
  if (error) {
    // two first answers at once: the other one made the row, write into it
    if (error.code === "23505") return saveMyAnswer(student, input);
    throw new Error("Không lưu được câu trả lời");
  }
}

export async function addMyPhoto(
  student: StudentLike,
  input: { id: string; questionId: string; dataUrl: string; smallUrl?: string | undefined },
): Promise<{ id: string; url: string; small?: string }> {
  const hw = await studentHomework(student, input.id);
  const redo = await redoSince(hw, student.id, input.questionId);
  if (!redo) requireOpen(hw);
  const q = hw.questions.find((x) => x.id === input.questionId);
  if (!q || q.data.kind !== "essay") throw new Error("Câu này không nộp bằng ảnh");
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(input.dataUrl);
  if (!m) throw new Error("Ảnh không hợp lệ");
  const bytes = Buffer.from(m[2]!, "base64");
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) throw new Error("Ảnh quá lớn");
  const little = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(input.smallUrl ?? "")?.[1];
  const small = little ? Buffer.from(little, "base64") : null;
  const db = examDb();
  const sent = db
    .from("hw_photos")
    .select("id", { count: "exact", head: true })
    .eq("assignment_id", hw.id)
    .eq("student_id", student.id)
    .eq("question_id", q.id);
  // those already judged do not count against the new ones
  const { count } = await (redo ? sent.gt("created_at", redo) : sent);
  if ((count ?? 0) >= MAX_PHOTOS_PER_QUESTION)
    throw new Error(`Mỗi câu gửi tối đa ${MAX_PHOTOS_PER_QUESTION} ảnh`);
  await ensureBucket();
  const ext = m[1] === "jpeg" ? "jpg" : m[1];
  const path = `${hw.owner_id}/${hw.id}/${student.id}/${q.id}/${crypto.randomUUID()}${small ? "-co-nho" : ""}.${ext}`;
  const s = await storage();
  const [{ error: upErr }] = await Promise.all([
    s.from(BUCKET).upload(path, bytes, { contentType: `image/${m[1]}`, upsert: false }),
    // only for lists: without it the photo itself is shown there
    small &&
      s
        .from(BUCKET)
        .upload(smallOf(path)!, small, { contentType: "image/jpeg", upsert: false })
        .catch(() => undefined),
  ]);
  if (upErr) throw new Error("Không tải được ảnh lên, hãy thử lại");
  const { data, error } = await db
    .from("hw_photos")
    .insert({
      assignment_id: hw.id,
      student_id: student.id,
      owner_id: hw.owner_id,
      question_id: q.id,
      path,
    })
    .select("id")
    .single();
  if (error || !data) {
    await s.from(BUCKET).remove(withSmall([path]));
    throw new Error("Không lưu được ảnh");
  }
  const links = await photoLinks([path]);
  return { id: (data as { id: string }).id, ...linkOf(links, path) };
}

export async function removeMyPhoto(
  student: StudentLike,
  input: { id: string; photoId: string },
): Promise<void> {
  const hw = await studentHomework(student, input.id);
  const db = examDb();
  const { data } = await db
    .from("hw_photos")
    .select("id,path,question_id,created_at")
    .eq("id", input.photoId)
    .eq("assignment_id", hw.id)
    .eq("student_id", student.id)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy ảnh");
  const photo = data as PhotoRow;
  const redo = await redoSince(hw, student.id, photo.question_id);
  if (!redo) requireOpen(hw);
  else if (new Date(photo.created_at) <= new Date(redo))
    throw new Error("Ảnh này đã được chấm, không xóa được");
  await db.from("hw_photos").delete().eq("id", input.photoId);
  const s = await storage();
  await s.from(BUCKET).remove(withSmall([photo.path]));
}
