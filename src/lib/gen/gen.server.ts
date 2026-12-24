// Jobs of "Sinh đề bằng AI" (JSON in the private bucket "app-data", so one begun on a computer goes
// on at another), and the questions a class or a student got wrong most.
import { questionKey } from "@/lib/exam/insights";
import { loadPapers, loadQuestions, questionBodies } from "@/lib/exam/insights.server";
import type { QuestionBody, QuestionLevel } from "@/lib/exam/questions";
import { dropKept, namesKept, readKept, writeKept } from "@/lib/kept/kept.server";
import { jobSchema, summaryOf, type Job, type JobSummary } from "./gen";

const dir = (o: string) => `${o}/gen`;
const file = (o: string, id: string) => `${dir(o)}/${id}.json`;
const list = (o: string) => `${o}/gen-list.json`;

export async function listJobs(owner: string): Promise<JobSummary[]> {
  return ((await readKept(list(owner))) as JobSummary[] | null) ?? [];
}
export async function readJob(owner: string, id: string): Promise<Job> {
  const v = await readKept(file(owner, id));
  if (v === null) throw new Error("Không tìm thấy đề đang sinh");
  return jobSchema.parse(v);
}
export async function saveJob(owner: string, id: string, job: Job, now = new Date().toISOString()) {
  await writeKept(file(owner, id), job);
  const s = summaryOf(id, job, now);
  const all = await listJobs(owner);
  const old = all.find((j) => j.id === id);
  // ticking questions does not change the list
  if (old && old.made === s.made && old.title === s.title && old.total === s.total) return;
  await writeKept(list(owner), [s, ...all.filter((j) => j.id !== id)].slice(0, 100));
}
export async function removeJob(owner: string, id: string) {
  await writeKept(
    list(owner),
    (await listJobs(owner)).filter((j) => j.id !== id),
  );
  if ((await namesKept(dir(owner))).includes(`${id}.json`)) await dropKept([file(owner, id)]);
}

export interface Missed {
  key: string;
  level: QuestionLevel;
  lesson: string;
  body: QuestionBody;
  /** students who had it, and how many did not get it fully right */
  seen: number;
  wrong: number;
}

/**
 * The questions most often not fully right, over exams that are closed: an exam still open must
 * not be the source of new ones. For a class a question needs a few answers to say anything.
 */
export async function missedQuestions(
  owner: string,
  input: { classId: string | null; studentId: string | null; days: number; limit: number },
  now = Date.now(),
): Promise<Missed[]> {
  const [{ papers, students }, { questions }] = await Promise.all([
    loadPapers(owner, { classId: input.classId, since: now - input.days * 86_400_000 }),
    loadQuestions(owner),
  ]);
  if (input.studentId && !students.some((s) => s.id === input.studentId))
    throw new Error("Học sinh không thuộc lớp này");
  const byId = new Map(questions.map((q) => [q.id, q]));
  const groups = new Map<string, { id: string; seen: number; wrong: number }>();
  for (const p of papers) {
    if (new Date(p.exam.closesAt).getTime() > now) continue;
    if (input.studentId && p.studentId !== input.studentId) continue;
    for (const it of p.items) {
      const q = byId.get(it.questionId);
      if (!q?.data) continue;
      const key = questionKey({ stem: q.stem, data: q.data });
      const g = groups.get(key) ?? { id: q.id, seen: 0, wrong: 0 };
      g.seen++;
      if (it.share < 1) g.wrong++;
      groups.set(key, g);
    }
  }
  const enough = input.studentId ? 1 : 5;
  const worst = [...groups]
    .filter(([, g]) => g.wrong > 0 && g.seen >= enough)
    .sort(([, a], [, b]) => b.wrong / b.seen - a.wrong / a.seen || b.wrong - a.wrong)
    .slice(0, input.limit);
  const out: Missed[] = [];
  for (let i = 0; i < worst.length; i += 10) {
    const part = worst.slice(i, i + 10);
    const bodies = await questionBodies(
      owner,
      part.map(([, g]) => g.id),
    );
    for (const [key, g] of part) {
      const q = byId.get(g.id)!;
      const body = bodies.get(g.id);
      if (body)
        out.push({ key, level: q.level, lesson: q.shelf, body, seen: g.seen, wrong: g.wrong });
    }
  }
  return out;
}
