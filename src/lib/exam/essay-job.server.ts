// The written parts of a paper exam are marked only when the teacher pressed "Bắt đầu chấm": the
// photos are looked through and turned first. The teacher's device marks at once; when it is
// switched off, the web goes on with the papers asked for: the clock (routes/api/public/cham-bai.ts)
// calls every two minutes, one paper is asked at a time and saved at once, so a call that is cut off
// loses nothing. A photo added or turned after the press waits for another press. The AI only
// suggests: a paper counts after the teacher approved it (essay-room.server.ts).
import { z } from "zod";
import { freeGemini, PlaceError, QuotaError, StoppedError, type Tools } from "@/lib/ai/gemini-free";
import { keyOwners, readAiKeys } from "@/lib/ai/keys.server";
import { claim, dropKept, readKept, writeKept } from "@/lib/kept/kept.server";
import {
  applyReply,
  essayKey,
  sheetFor,
  guessStudent,
  keyProblem,
  PAPER_SYSTEM,
  rubricText,
  type Job,
  type Paper,
} from "@/lib/marking/marking";
import { readSettings } from "./assignment";
import { examDb } from "./db.server";
import { essayLine, hasEssay } from "./essay";

const WORK_MS = 150_000;
const LEASE_MS = 40_000;
const BEAT_MS = 5000;
const DAY = 86_400_000;
const TRIES = 3;
/** Within a call, Flash is waited for this long; then Flash-Lite marks, or nothing would get done. */
const PATIENCE_MS = 60_000;
/** The teacher's device says every half minute that it marks; the web keeps out of its way so long
 * (a page in the background is woken only once a minute). */
const ELSEWHERE_MS = 120_000;

const stateSchema = z.object({
  /** why the web waits, while `hold` lasts */
  text: z.string().max(400),
  at: z.number(),
  /** not before then */
  hold: z.number().nullable(),
  /** how often a paper was asked without a usable answer, by its photos */
  tries: z.record(z.string(), z.number()),
});
const jobsSchema = z.record(z.string(), stateSchema);
type State = z.infer<typeof stateSchema>;
const jobsFile = (o: string) => `${o}/essay-jobs.json`;
const leaseFile = (o: string) => `${o}/essay-lease.json`;
const quotaFile = (o: string) => `${o}/hw-quota.json`;
/** by exam: the papers, as they were photographed, that the teacher asked to have marked */
const asksFile = (o: string) => `${o}/essay-asks.json`;
const asksSchema = z.record(z.string(), z.array(z.string()));
type Asks = z.infer<typeof asksSchema>;
/** A failed read throws: it must not look like "nothing asked" and be written over. */
async function readAsks(owner: string): Promise<Asks> {
  const v = asksSchema.safeParse(await readKept(asksFile(owner)));
  return v.success ? v.data : {};
}
async function writeAsks(owner: string, id: string, keys: readonly string[]): Promise<void> {
  const { [id]: _, ...others } = await readAsks(owner);
  await writeKept(asksFile(owner), keys.length ? { ...others, [id]: [...keys] } : others);
}
const elsewhereFile = (o: string) => `${o}/essay-here.json`;
/** Both asking with the same keys would mark papers twice and get refused by Google. */
export async function markedElsewhere(owner: string, now = Date.now()): Promise<void> {
  await writeKept(elsewhereFile(owner), { until: now + ELSEWHERE_MS });
}
async function isElsewhere(owner: string, now: number): Promise<boolean> {
  const v = (await readKept(elsewhereFile(owner)).catch(() => null)) as { until?: number } | null;
  return (v?.until ?? 0) > now;
}
const isMarked = (p: Paper) => p.status === "done" || !!p.checked;
const markedOf = (papers: readonly Paper[]) => papers.filter(isMarked).length;

export async function readEssayJobs(owner: string): Promise<Record<string, State>> {
  const v = jobsSchema.safeParse(await readKept(jobsFile(owner)).catch(() => null));
  return v.success ? v.data : {};
}

const triesKey = (p: Paper) => `${p.id}:${p.pages.map((x) => x.path.slice(-12, -4)).join("")}`;
/** Papers the AI has to mark now. */
export function essaysDue(
  papers: readonly Paper[],
  asked: readonly string[],
  tries: State["tries"],
): Paper[] {
  return papers.filter(
    (p) => !isMarked(p) && asked.includes(triesKey(p)) && (tries[triesKey(p)] ?? 0) < TRIES,
  );
}

/** "Bắt đầu chấm": these papers, with the photos they have now. */
export async function startEssays(owner: string, id: string, ids: readonly string[]) {
  const m = await import("@/lib/marking/marking.server");
  const { job, papers } = await m.read(owner, id, false);
  if (keyProblem(job)) throw new Error(`${keyProblem(job)}, chưa chấm được`);
  const wanted = papers.filter((p) => ids.includes(p.id) && !isMarked(p) && p.pages.length);
  if (!wanted.length) return;
  // the device that asked begins at once: the web comes in when it falls silent
  await markedElsewhere(owner);
  const keys = wanted.map(triesKey);
  const had = (await readAsks(owner))[id] ?? [];
  const still = new Set(papers.filter((p) => !isMarked(p)).map(triesKey));
  const jobs = await readEssayJobs(owner);
  const tries = Object.fromEntries(
    Object.entries(jobs[id]?.tries ?? {}).filter(([k]) => !keys.includes(k)),
  );
  await writeKept(jobsFile(owner), {
    ...jobs,
    [id]: { text: "", at: Date.now(), hold: null, tries },
  });
  await writeAsks(owner, id, [...new Set([...had.filter((k) => still.has(k)), ...keys])]);
}
/** "Dừng": what is not marked yet waits for another press. */
export const stopEssays = (owner: string, id: string) => writeAsks(owner, id, []);

/** How far each exam's marking is, told from its papers. */
export async function essayProgress(owner: string) {
  const [asks, jobs, keys, here] = await Promise.all([
    readAsks(owner).catch((): Asks => ({})),
    readEssayJobs(owner),
    readAiKeys(owner).catch(() => []),
    isElsewhere(owner, Date.now()),
  ]);
  // keys kept in one browser only: with that one closed nobody goes on
  const able = keys.length > 0 || here;
  return (id: string, job: Job, papers: readonly Paper[]) => {
    const state = jobs[id];
    const due = able ? essaysDue(papers, asks[id] ?? [], state?.tries ?? {}).length : 0;
    return essayLine({
      papers: papers.length,
      done: markedOf(papers),
      asked: due,
      lost: papers.filter((p) => !isMarked(p) && (state?.tries[triesKey(p)] ?? 0) >= TRIES).length,
      keyProblem: keyProblem(job),
      why: !here && (state?.hold ?? 0) > Date.now() ? state!.text : "",
    });
  };
}

export async function essayTick(now = () => Date.now()): Promise<string> {
  const start = now();
  let did = "";
  for (const owner of await keyOwners()) did ||= await workFor(owner, start, now);
  return did;
}

async function workFor(owner: string, start: number, now: () => number): Promise<string> {
  const asks = await readAsks(owner);
  if (!Object.keys(asks).length || (await isElsewhere(owner, now()))) return "";
  const { data } = await examDb()
    .from("exam_assignments")
    .select("id,class_id,settings")
    .eq("owner_id", owner)
    .in("id", Object.keys(asks));
  const exams = ((data ?? []) as { id: string; class_id: string; settings: unknown }[]).filter(
    (a) => hasEssay(readSettings(a.settings)),
  );
  const m = await import("@/lib/marking/marking.server");
  const there = new Set((await m.listOf(owner)).map((r) => r.id));
  const jobs = await readEssayJobs(owner);
  for (const a of exams) {
    if (!there.has(a.id)) continue;
    const { job, papers } = await m.read(owner, a.id, false);
    const due = essaysDue(papers, asks[a.id]!, jobs[a.id]?.tries ?? {});
    if (!due.length) {
      // all done, here or on the teacher's device; what was asked for meanwhile stays
      const later = (await readAsks(owner))[a.id] ?? [];
      await writeAsks(
        owner,
        a.id,
        later.filter((k) => !asks[a.id]!.includes(k)),
      );
      continue;
    }
    if (keyProblem(job) || (jobs[a.id]?.hold ?? 0) > now()) continue;
    return work(owner, a, start, now);
  }
  return "";
}

async function tell(owner: string, id: string, s: State) {
  await writeKept(jobsFile(owner), { ...(await readEssayJobs(owner)), [id]: s });
}

async function work(
  owner: string,
  exam: { id: string; class_id: string },
  start: number,
  now: () => number,
): Promise<string> {
  if (!(await claim(leaseFile(owner), now() + LEASE_MS, now()))) return "tu-luan-dang-cham";
  let writing: Promise<void> = Promise.resolve();
  const live = () => {
    writing = writing
      .then(() => writeKept(leaseFile(owner), { until: now() + LEASE_MS }))
      .catch(() => undefined);
  };
  const pulse = setInterval(live, BEAT_MS);
  const m = await import("@/lib/marking/marking.server");
  let counted =
    ((await readKept(quotaFile(owner)).catch(() => null)) as { text?: string } | null)?.text ??
    null;
  let marked = 0;
  try {
    // read again under the lease: another call may just have ended
    const { job, papers } = await m.read(owner, exam.id, false);
    const state: State = {
      text: "",
      at: now(),
      hold: null,
      tries: (await readEssayJobs(owner))[exam.id]?.tries ?? {},
    };
    const askedNow = async () => (await readAsks(owner))[exam.id] ?? [];
    const due = essaysDue(papers, await askedNow(), state.tries);
    const { data } = await examDb()
      .from("exam_students")
      .select("id,full_name")
      .eq("class_id", exam.class_id);
    const roster = ((data ?? []) as { id: string; full_name: string }[]).map((s) => ({
      id: s.id,
      fullName: s.full_name,
    }));
    const taken = new Set(papers.flatMap((p) => (p.studentId ? [p.studentId] : [])));
    const say = (text: string, hold: number | null = null) =>
      tell(owner, exam.id, { ...state, text, at: now(), hold });
    try {
      const [key, ...spare] = await readAiKeys(owner);
      if (!key) throw new Error("Khóa Gemini trong tài khoản không đọc được, hãy nhập lại khóa.");
      const tools: Tools = {
        now,
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        fetch: (url, init) => fetch(url, init),
        read: () => counted,
        write: (t) => void (counted = t),
        spare: () => spare,
      };
      const gemini = freeGemini(key, tools);
      const prompt = rubricText(job.sheets, job.wishes, job.praise !== false);
      for (const { id } of due) {
        if (now() - start > WORK_MS || (await isElsewhere(owner, now()))) break;
        // marked on the teacher's device, turned or stopped since this call began: not asked
        const p = await m.readPaper(owner, exam.id, id);
        if (!p || !essaysDue([p], await askedNow(), state.tries).length) continue;
        const images = await m.photosOf(p.pages.map((x) => x.path));
        const answer = await gemini.ask({
          task: "photo",
          system: PAPER_SYSTEM,
          prompt,
          images,
          model: job.model === "quick" ? "gemini-3.5-flash-lite" : null,
          patient: job.model !== "quick",
          patientMs: Math.max(0, start + PATIENCE_MS - now()),
          stopped: () => now() - start > WORK_MS + 30_000,
        });
        // the paper as it stands now: the teacher may have written on it or added a page
        const last = await m.readPaper(owner, exam.id, p.id);
        if (!last || isMarked(last) || triesKey(last) !== triesKey(p)) continue;
        const read = applyReply(last, job.sheets, answer.text);
        if (!read || read.status !== "done") {
          state.tries = { ...state.tries, [triesKey(p)]: (state.tries[triesKey(p)] ?? 0) + 1 };
          await say("");
          await m.savePaper(owner, exam.id, {
            ...last,
            status: "error",
            error: read?.error || "AI trả lời không đúng dạng, web sẽ chấm lại bài này.",
          });
          continue;
        }
        const studentId = last.studentId ?? guessStudent(read.name, roster, taken);
        if (studentId) taken.add(studentId);
        await m.savePaper(owner, exam.id, {
          ...read,
          studentId,
          by: answer.model,
          keyed: essayKey(sheetFor(job.sheets, read.code), job.wishes),
        });
        await keepLines(
          owner,
          `${job.title}${read.name ? ` · ${read.name}` : ""}`,
          last.pages,
          answer,
        );
        marked += 1;
      }
    } catch (e) {
      const text = (e instanceof Error ? e.message : "Có lỗi").slice(0, 300);
      // time is up: the next call goes on
      if (e instanceof StoppedError) await say("");
      else if (e instanceof QuotaError) await say(text, e.resetAt + 60_000);
      else if (e instanceof PlaceError) await say(text, now() + 5 * 60_000);
      else await say(text, now() + 20 * 60_000);
    }
    return `tu-luan ${marked}/${due.length}`;
  } finally {
    clearInterval(pulse);
    if (counted) await writeKept(quotaFile(owner), { text: counted }).catch(() => undefined);
    await writing;
    await dropKept([leaseFile(owner)]).catch(() => undefined);
  }
}

/** The lines read in the same request: training data for the teacher's own reading model. */
async function keepLines(
  owner: string,
  title: string,
  pages: readonly { path: string }[],
  answer: { text: string; model: string },
) {
  try {
    const { dongOf, linesOf } = await import("@/lib/ink/ink");
    const by = linesOf(dongOf(answer.text), pages.length);
    if (!by.size) return;
    const { saveGraded } = await import("@/lib/ink/ink.server");
    await saveGraded(
      owner,
      "mark",
      [...by].map(([n, lines]) => ({
        path: pages[n]!.path,
        title: `${title} · Trang ${n + 1}`,
        lines,
      })),
      answer.model,
    );
  } catch {
    // the marks matter, the lines can wait for another paper
  }
}
