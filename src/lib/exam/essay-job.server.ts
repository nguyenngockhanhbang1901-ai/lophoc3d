// After a paper exam closes, its written parts are marked on the web itself: the clock
// (routes/api/public/cham-bai.ts) calls every two minutes, one paper is asked at a time and saved
// at once, so a call that is cut off loses nothing. The AI only suggests: a paper counts after the
// teacher approved it (essay-room.server.ts).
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
  type Paper,
} from "@/lib/marking/marking";
import { readSettings } from "./assignment";
import { examDb } from "./db.server";
import { essayGoesOn, hasEssay } from "./essay";

const WORK_MS = 150_000;
const LEASE_MS = 40_000;
const BEAT_MS = 5000;
const DAY = 86_400_000;
/** A page added a moment later belongs to the same paper: photos are left alone this long. */
const SETTLE_MS = 3 * 60_000;
const TRIES = 3;
/** Within a call, Flash is waited for this long; then Flash-Lite marks, or nothing would get done. */
const PATIENCE_MS = 60_000;
/** The teacher's device says every half minute that it marks; the web keeps out of its way so long. */
const ELSEWHERE_MS = 75_000;

const stateSchema = z.object({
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
export const markedOf = (papers: readonly Paper[]) => papers.filter(isMarked).length;

export async function readEssayJobs(owner: string): Promise<Record<string, State>> {
  const v = jobsSchema.safeParse(await readKept(jobsFile(owner)).catch(() => null));
  return v.success ? v.data : {};
}

const triesKey = (p: Paper) => `${p.id}:${p.pages.map((x) => x.path.slice(-12, -4)).join("")}`;
/** How the marking stands once nobody is at it. */
function restOf(papers: readonly Paper[], tries: State["tries"]): string {
  const [done, n] = [markedOf(papers), papers.length];
  const lost = papers.filter((p) => !isMarked(p) && (tries[triesKey(p)] ?? 0) >= TRIES).length;
  return done + lost < n
    ? `AI đang chấm ${done}/${n} bài`
    : lost
      ? `AI đã chấm ${done}/${n} bài, còn ${lost} bài chưa đọc được`
      : `AI đã chấm xong ${n} bài`;
}
/** Papers the AI has to mark now. */
export function essaysDue(papers: readonly Paper[], tries: State["tries"], now: number): Paper[] {
  return papers.filter(
    (p) => !isMarked(p) && now - p.at > SETTLE_MS && (tries[triesKey(p)] ?? 0) < TRIES,
  );
}

export async function essayTick(now = () => Date.now()): Promise<string> {
  const start = now();
  let did = "";
  for (const owner of await keyOwners()) did ||= await workFor(owner, start, now);
  return did;
}

async function workFor(owner: string, start: number, now: () => number): Promise<string> {
  const { data } = await examDb()
    .from("exam_assignments")
    .select("id,class_id,closes_at,settings")
    .eq("owner_id", owner)
    .lte("closes_at", new Date(start).toISOString())
    .gte("closes_at", new Date(start - 30 * DAY).toISOString());
  const exams = ((data ?? []) as { id: string; class_id: string; settings: unknown }[]).filter(
    (a) => hasEssay(readSettings(a.settings)),
  );
  if (!exams.length) return "";
  const m = await import("@/lib/marking/marking.server");
  const there = new Set((await m.listOf(owner)).map((r) => r.id));
  const jobs = await readEssayJobs(owner);
  if (await isElsewhere(owner, now())) return "";
  for (const a of exams) {
    if (!there.has(a.id) || (jobs[a.id]?.hold ?? 0) > now()) continue;
    const { job, papers } = await m.read(owner, a.id, false);
    const was = jobs[a.id];
    if (!essaysDue(papers, was?.tries ?? {}, now()).length) {
      // a call that was cut off, or papers marked elsewhere since: what was said is put right
      const text = was && essayGoesOn(was.text) ? restOf(papers, was.tries) : was?.text;
      if (was && text && text !== was.text) await tell(owner, a.id, { ...was, text, at: now() });
      continue;
    }
    if (keyProblem(job)) {
      const text = `${papers.length} bài đang chờ: ${keyProblem(job).toLowerCase()}`;
      if (jobs[a.id]?.text !== text)
        await tell(owner, a.id, { text, at: now(), hold: null, tries: jobs[a.id]?.tries ?? {} });
      continue;
    }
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
    const due = essaysDue(papers, state.tries, now());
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
    let ready = markedOf(papers);
    /** at the end the papers are looked at again: others may have marked some meanwhile */
    const papersNow = async () => (await m.read(owner, exam.id, false).catch(() => null))?.papers;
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
        // marked on the teacher's device since this call began: not asked a second time
        const p = await m.readPaper(owner, exam.id, id);
        if (!p) continue;
        if (isMarked(p)) {
          ready += 1;
          continue;
        }
        await say(`AI đang chấm ${ready}/${papers.length} bài`);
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
        if (last && isMarked(last)) ready += 1;
        if (!last || isMarked(last) || triesKey(last) !== triesKey(p)) continue;
        const read = applyReply(last, job.sheets, answer.text);
        if (!read || read.status !== "done") {
          state.tries = { ...state.tries, [triesKey(p)]: (state.tries[triesKey(p)] ?? 0) + 1 };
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
        ready += 1;
      }
      await say(restOf((await papersNow()) ?? papers, state.tries));
    } catch (e) {
      const text = (e instanceof Error ? e.message : "Có lỗi").slice(0, 300);
      const last = (await papersNow()) ?? papers;
      const so = `AI đã chấm ${markedOf(last)}/${last.length} bài. `;
      if (markedOf(last) >= last.length || e instanceof StoppedError)
        await say(restOf(last, state.tries));
      else if (e instanceof QuotaError) await say(so + text, e.resetAt + 60_000);
      else if (e instanceof PlaceError) await say(so + text, now() + 5 * 60_000);
      else await say(so + text, now() + 20 * 60_000);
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
