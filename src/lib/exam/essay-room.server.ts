// The written part of a paper exam is marked in "Chấm bài viết tay" (lib/marking): a job with the
// exam's own id. Here: opening it, and what happens to the exam's score when the teacher approves
// a paper ("checked"), takes it back or says that a student handed in nothing.
import { compareByGivenName } from "./accounts";
import { assignedStudents, readSettings, type AssignmentSettings } from "./assignment";
import type { AttemptRow } from "./attempt.server";
import { examDb } from "./db.server";
import { essaySaid, hasEssay, type EssayMark, type EssayState } from "./essay";
import {
  approvedEssays,
  dropEssayMark,
  readEssayMark,
  readEssayText,
  writeEssayMark,
} from "./essay-marks.server";
import {
  byHand,
  keyProblem,
  paperTotal,
  sheetFor,
  type Job,
  type Paper,
} from "@/lib/marking/marking";

export interface EssayExam {
  id: string;
  title: string;
  classId: string;
  closesAt: string;
  slots: unknown;
  settings: AssignmentSettings;
}
export async function essayExam(owner: string, id: string): Promise<EssayExam> {
  const { data } = await examDb()
    .from("exam_assignments")
    .select("id,title,class_id,closes_at,slots,settings")
    .eq("id", id)
    .eq("owner_id", owner)
    .maybeSingle();
  const r = data as {
    id: string;
    title: string;
    class_id: string;
    closes_at: string;
    slots: unknown;
    settings: unknown;
  } | null;
  if (!r) throw new Error("Không tìm thấy bài giao");
  const settings = readSettings(r.settings);
  if (!hasEssay(settings)) throw new Error("Bài này không có phần tự luận");
  return {
    id: r.id,
    title: r.title,
    classId: r.class_id,
    closesAt: r.closes_at,
    slots: r.slots,
    settings,
  };
}

/** The students who have to hand in a written part. */
export async function essayStudents(e: EssayExam) {
  const { data, error } = await examDb()
    .from("exam_students")
    .select("id,full_name")
    .eq("class_id", e.classId);
  if (error) throw new Error("Không đọc được danh sách học sinh");
  return assignedStudents(e.settings, (data ?? []) as { id: string; full_name: string }[])
    .map((s) => ({ id: s.id, fullName: s.full_name }))
    .sort((a, b) => compareByGivenName(a.fullName, b.fullName));
}

/** Opens the marking of this exam's written part, made the first time. */
export async function openEssay(owner: string, id: string) {
  const e = await essayExam(owner, id);
  const { openExam } = await import("@/lib/marking/marking.server");
  const [, students, text] = await Promise.all([
    openExam(owner, { id, title: `Tự luận: ${e.title}`.slice(0, 150), classId: e.classId }),
    essayStudents(e),
    readEssayText(owner, id),
  ]);
  return {
    owner,
    points: e.settings.essay!.points,
    closesAt: e.closesAt,
    students,
    text,
  };
}

/** What an approved paper is worth; null while it is not approved. */
export function markOf(job: Job, p: Paper): EssayMark | null {
  if (!p.checked || !p.studentId || (p.status !== "done" && !byHand(p))) return null;
  const items = sheetFor(job.sheets, p.code)?.items ?? [];
  const total = paperTotal(p, items);
  const by = new Map(p.results.map((r) => [r.id, r]));
  return {
    paper: p.id,
    got: total.got,
    max: total.max,
    items: items.map((i) => {
      const r = by.get(i.id);
      const notes = [
        r?.note ?? "",
        // what was praised is no mistake to put right
        ...(r?.steps ?? []).flatMap((s, n) =>
          s.score < (i.steps?.[n]?.points ?? 1e9) ? [s.note] : [],
        ),
      ]
        .map((n) => n.trim())
        .filter(Boolean);
      return { id: i.id, got: r?.score ?? 0, max: i.max, notes: [...new Set(notes)].slice(0, 24) };
    }),
    comment: p.comment,
    at: new Date().toISOString(),
  };
}

/** The student's exam is added up again, and the gradebook follows. */
async function addUp(e: EssayExam, studentId: string): Promise<void> {
  const { data } = await examDb()
    .from("exam_attempts")
    .select("*")
    .eq("assignment_id", e.id)
    .eq("student_id", studentId);
  const { regradeAttempt, syncGradebook } = await import("./regrade.server");
  const done = ((data ?? []) as AttemptRow[]).filter((r) => r.status !== "in_progress");
  for (const attempt of done) await regradeAttempt(attempt, e.slots, e.settings);
  if (done.length && (e.settings.gradebook || e.settings.bonus))
    await syncGradebook(e.id, studentId).catch(() => undefined);
}

const worth = (m: EssayMark | null) =>
  m && JSON.stringify([m.paper, m.got, m.max, m.items, m.comment]);
/** A paper was saved or removed: only an approval, or the end of one, changes the exam. */
export async function essayChanged(
  owner: string,
  id: string,
  job: Job,
  before: Paper | null,
  after: Paper | null,
): Promise<void> {
  const [was, is] = [before && markOf(job, before), after && markOf(job, after)];
  if (!was && !is) return;
  // the exam may have been changed to one without a written part, or be gone
  const e = await essayExam(owner, id).catch(() => null);
  if (!e) return;
  if (was && before!.studentId !== (is ? after!.studentId : null)) {
    const kept = await readEssayMark(owner, id, before!.studentId!);
    // another paper of this student may have been approved since
    if (kept?.paper === before!.id) {
      await dropEssayMark(owner, id, before!.studentId!);
      await addUp(e, before!.studentId!);
    }
  }
  if (!is) return;
  const student = after!.studentId!;
  if (worth(await readEssayMark(owner, id, student)) === worth(is)) return;
  await writeEssayMark(owner, id, student, is);
  await addUp(e, student);
}

/** The teacher approves several papers at once; one after another, not to press the database. */
export async function approveEssays(owner: string, id: string, papers: string[]): Promise<number> {
  const m = await import("@/lib/marking/marking.server");
  let n = 0;
  for (const pid of papers) {
    const p = await m.readPaper(owner, id, pid);
    if (!p || p.checked || p.status !== "done" || !p.studentId) continue;
    await m.savePaper(owner, id, { ...p, checked: true });
    n += 1;
  }
  return n;
}

/** Students without any photo of a written part get 0 for it. */
export async function noEssays(owner: string, id: string): Promise<number> {
  const e = await essayExam(owner, id);
  const { read } = await import("@/lib/marking/marking.server");
  const [students, { papers }, had] = await Promise.all([
    essayStudents(e),
    read(owner, id),
    approvedEssays(owner, id),
  ]);
  const has = new Set([...had, ...papers.flatMap((p) => (p.studentId ? [p.studentId] : []))]);
  let n = 0;
  for (const s of students) {
    if (has.has(s.id)) continue;
    await writeEssayMark(owner, id, s.id, {
      paper: null,
      got: 0,
      max: e.settings.essay!.points,
      items: [],
      comment: "",
      at: new Date().toISOString(),
    });
    await addUp(e, s.id);
    n += 1;
  }
  return n;
}

/** For the teacher's list of exams: how far the written parts are. */
export async function essayStates(
  owner: string,
  ids: string[],
): Promise<Record<string, EssayState>> {
  const m = await import("@/lib/marking/marking.server");
  const { markedOf, readEssayJobs } = await import("./essay-job.server");
  const [jobs, there] = await Promise.all([
    readEssayJobs(owner),
    m.listOf(owner).then((l) => new Set(l.map((r) => r.id))),
  ]);
  const { inParallel } = await import("@/lib/offline/offline");
  const out = await inParallel(ids, 4, async (id): Promise<[string, EssayState]> => {
    if (!there.has(id)) return [id, { papers: 0, approved: 0, key: false, text: "" }];
    const [{ job, papers }, approved] = await Promise.all([
      m.countOf(owner, id),
      approvedEssays(owner, id),
    ]);
    // said by the web when it last looked; the papers themselves know better
    let text = jobs[id]?.text ?? "";
    if (text && approved.length < papers && text !== essaySaid(text, papers, papers)) {
      const now = await m.read(owner, id, false).catch(() => null);
      if (now) text = essaySaid(text, markedOf(now.papers), now.papers.length);
    }
    return [id, { papers, approved: approved.length, key: !!job && !keyProblem(job), text }];
  });
  return Object.fromEntries(out);
}
