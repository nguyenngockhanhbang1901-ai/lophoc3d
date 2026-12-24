// "Phúc khảo" on the server. Files in the private bucket "app-data", under the owner:
//   appeals/<test>/<student>.json         what the student asked (only the student's side writes)
//   appeal-answers/<test>/<student>.json  what was answered (only the teacher's side writes)
//   appeals-open/<test>_<student>.json    there while something waits, so counting is one listing
//   appeal-rules/<test>.json              the teacher's own last day
import { dropKept, namesKept, readKept, readMany, writeKept } from "@/lib/kept/kept.server";
import {
  ownedPaper,
  releasedPaper,
  releasedTests,
  setPaperScore,
} from "@/lib/offline/offline.server";
import { notifyQuietly } from "@/lib/push/push.server";
import {
  MOST_ASKS,
  appealUntil,
  isOpen,
  join,
  readAnswers,
  readAsks,
  type AskView,
  type NewAsk,
} from "./appeals";

interface Student {
  id: string;
  class_id: string;
  owner_id: string;
}
const asksAt = (o: string, t: string, s: string) => `${o}/appeals/${t}/${s}.json`;
const answersAt = (o: string, t: string, s: string) => `${o}/appeal-answers/${t}/${s}.json`;
const openAt = (o: string, t: string, s: string) => `${o}/appeals-open/${t}_${s}.json`;
const ruleAt = (o: string, t: string) => `${o}/appeal-rules/${t}.json`;

async function both(owner: string, test: string, student: string): Promise<AskView[]> {
  const [a, b] = await Promise.all([
    readKept(asksAt(owner, test, student)),
    readKept(answersAt(owner, test, student)),
  ]);
  return join(readAsks(a), readAnswers(b));
}

// ---------- student ----------

export interface MyAppeals {
  until: string | null;
  open: boolean;
  asks: AskView[];
}
export async function myAppeals(s: Student, testId: string): Promise<MyAppeals> {
  const { releasedAt, hasFile } = await releasedPaper(s, testId);
  const [rule, asks] = await Promise.all([
    readKept(ruleAt(s.owner_id, testId)),
    both(s.owner_id, testId, s.id),
  ]);
  const until = appealUntil(rule, releasedAt);
  return { until, open: hasFile && isOpen(until), asks };
}
/** For the list of papers: which have questions, and how many were answered. */
export async function myAppealCounts(
  s: Student,
): Promise<Record<string, { asked: number; answered: number }>> {
  const tests = await releasedTests(s);
  const out: Record<string, { asked: number; answered: number }> = {};
  await Promise.all(
    tests.map(async (t) => {
      const asks = await both(s.owner_id, t, s.id).catch(() => []);
      if (asks.length)
        out[t] = { asked: asks.length, answered: asks.filter((a) => a.answer).length };
    }),
  );
  return out;
}

export async function ask(s: Student, testId: string, q: NewAsk): Promise<MyAppeals> {
  const paper = await releasedPaper(s, testId);
  const until = appealUntil(await readKept(ruleAt(s.owner_id, testId)), paper.releasedAt);
  if (!paper.hasFile || !isOpen(until)) throw new Error("Bài này đã hết thời gian phúc khảo");
  const path = asksAt(s.owner_id, testId, s.id);
  const had = readAsks(await readKept(path));
  if (had.length >= MOST_ASKS) throw new Error(`Mỗi bài hỏi nhiều nhất ${MOST_ASKS} chỗ`);
  await writeKept(path, {
    asks: [...had, { ...q, id: crypto.randomUUID(), at: Date.now(), score: paper.score }],
  });
  await writeKept(openAt(s.owner_id, testId, s.id), {});
  return myAppeals(s, testId);
}

/** Taken back by the student while nobody has answered. */
export async function unask(s: Student, testId: string, id: string): Promise<MyAppeals> {
  await releasedPaper(s, testId);
  const now = await both(s.owner_id, testId, s.id);
  const q = now.find((a) => a.id === id);
  if (q?.answer) throw new Error("Thầy cô đã trả lời câu này rồi");
  const left = now.filter((a) => a.id !== id);
  await writeKept(asksAt(s.owner_id, testId, s.id), {
    asks: left.map(({ answer: _a, ...rest }) => rest),
  });
  if (left.every((a) => a.answer)) await dropKept([openAt(s.owner_id, testId, s.id)]);
  return myAppeals(s, testId);
}

// ---------- teacher ----------

export interface TestAppeals {
  until: string | null;
  open: boolean;
  list: { studentId: string; asks: AskView[] }[];
}
export async function appealsOf(
  owner: string,
  test: { id: string; releasedAt: string | null },
): Promise<TestAppeals> {
  const folder = `${owner}/appeals/${test.id}`;
  const ids = (await namesKept(folder)).map((n) => n.replace(/\.json$/, ""));
  const [asks, answers, rule] = await Promise.all([
    readMany(folder, ids),
    readMany(`${owner}/appeal-answers/${test.id}`, ids),
    readKept(ruleAt(owner, test.id)),
  ]);
  const until = appealUntil(rule, test.releasedAt);
  return {
    until,
    open: isOpen(until),
    list: ids
      .map((id) => ({
        studentId: id,
        asks: join(readAsks(asks.get(id)), readAnswers(answers.get(id))),
      }))
      .filter((x) => x.asks.length),
  };
}

export async function answer(
  owner: string,
  v: {
    testId: string;
    studentId: string;
    id: string;
    text: string;
    score?: number | null | undefined;
  },
): Promise<AskView[]> {
  const paper = await ownedPaper(owner, v.testId, v.studentId);
  const asks = readAsks(await readKept(asksAt(owner, v.testId, v.studentId)));
  if (!asks.some((a) => a.id === v.id)) throw new Error("Học sinh đã rút lại câu hỏi này");
  const path = answersAt(owner, v.testId, v.studentId);
  const answers = readAnswers(await readKept(path));
  const first = !answers[v.id];
  if (v.score !== undefined && v.score !== paper.score)
    await setPaperScore(owner, v.testId, v.studentId, v.score);
  const score = v.score === undefined ? paper.score : v.score;
  answers[v.id] = { text: v.text, at: Date.now(), score };
  await writeKept(path, { answers });
  if (asks.every((a) => answers[a.id])) await dropKept([openAt(owner, v.testId, v.studentId)]);
  if (first)
    await notifyQuietly(owner, [v.studentId], {
      title: "Thầy cô đã trả lời phúc khảo",
      body: `"${paper.title}": em mở bài để xem trả lời.`,
      tag: `appeal-${v.testId}`,
      tab: "history",
    });
  return join(asks, answers);
}

export async function setRule(owner: string, testId: string, until: string | null) {
  await writeKept(ruleAt(owner, testId), { until });
}

/** Students waiting for an answer, by test. */
export async function openAppeals(owner: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const n of await namesKept(`${owner}/appeals-open`)) {
    const test = n.split("_")[0]!;
    out.set(test, (out.get(test) ?? 0) + 1);
  }
  return out;
}

export async function dropAppeals(owner: string, testId: string): Promise<void> {
  const [asks, answers] = await Promise.all([
    namesKept(`${owner}/appeals/${testId}`),
    namesKept(`${owner}/appeal-answers/${testId}`),
  ]);
  await dropKept([
    ruleAt(owner, testId),
    ...asks.flatMap((n) => [
      `${owner}/appeals/${testId}/${n}`,
      openAt(owner, testId, n.replace(/\.json$/, "")),
    ]),
    ...answers.map((n) => `${owner}/appeal-answers/${testId}/${n}`),
  ]);
}
