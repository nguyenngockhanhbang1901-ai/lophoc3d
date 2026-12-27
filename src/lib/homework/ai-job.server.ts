// Marks homework on the web when the clock calls (routes/api/public/cham-bai.ts): a few minutes at
// a time, every request's result written at once, going on at the next call. Uses the teacher's own
// Gemini key, which is kept only while the teacher wants this, encrypted with the server's secret.
import { z } from "zod";
import {
  freeGemini,
  type FreeModel,
  PlaceError,
  QuotaError,
  StoppedError,
  type Tools,
} from "@/lib/ai/gemini-free";
import { examDb, passwordKey } from "@/lib/exam/db.server";
import { decryptSecret, encryptSecret } from "@/lib/exam/secrets";
import { claim, dropKept, readKept, writeKept } from "@/lib/kept/kept.server";
import {
  PHOTOS_A_REQUEST,
  applyPatch,
  openTasks,
  reportOf,
  type Patch,
  type Record_,
} from "./ai-mark";
import { readRecord } from "./ai-mark.server";
import {
  asked,
  asksSchema,
  endOf,
  jobsSchema,
  nextDue,
  NO_ASKS,
  type Asks,
  type AutoState,
  type Job,
} from "./ai-job";
import { withSay } from "./ai-review";
import { runHomeworkAi } from "./ai-run";
import { compareSome } from "./prints.server";

const OWNERS = "hw-auto-owners.json";
const BEAT = "hw-auto-beat.json";
/** One call works this long; a request on its way is still waited for. */
const WORK_MS = 200_000;
/** Told again every few seconds while a call lives: one that was cut off is soon followed. */
const LEASE_MS = 40_000;
const BEAT_MS = 5000;
/** What a request to Gemini usually takes: none is begun with less time left. */
const REQUEST_MS = 22_000;
const DAY = 86_400_000;

const settingsSchema = z.object({
  auto: z.boolean(),
  /** homework closed before then is left alone */
  since: z.string(),
  secret: z.string().nullable(),
});
type Settings = z.infer<typeof settingsSchema>;
const OFF: Settings = { auto: false, since: "", secret: null };

const files = (o: string) => ({
  settings: `${o}/hw-auto.json`,
  jobs: `${o}/hw-jobs.json`,
  asks: `${o}/hw-asks.json`,
  quota: `${o}/hw-quota.json`,
  lease: `${o}/hw-lease.json`,
  pace: `${o}/hw-pace.json`,
});
async function readSettings(o: string): Promise<Settings> {
  const v = settingsSchema.safeParse(await readKept(files(o).settings));
  return v.success ? v.data : OFF;
}
/**
 * The clock hangs up after five seconds, and how long a call goes on after that is up to the
 * host. So it is learned: a lease left behind tells when a call was cut off and whether a request
 * was on its way; the next ones ask for less at a time and begin nothing they cannot end.
 */
const leaseSchema = z.object({
  until: z.number(),
  start: z.number(),
  beat: z.number(),
  asking: z.boolean(),
});
const paceSchema = z.object({
  /** how long a call lived that was cut off; null = none was */
  ms: z.number().nullable(),
  /** photos in one request */
  size: z.number().int().min(1),
  /** even one photo took too long: the fast models */
  quick: z.boolean(),
  /** learned then; forgotten after a day */
  at: z.number(),
});
type Pace = z.infer<typeof paceSchema>;
async function paceOf(o: string, now: number): Promise<Pace> {
  const v = paceSchema.safeParse(await readKept(files(o).pace).catch(() => null));
  const pace: Pace =
    v.success && now - v.data.at < DAY
      ? v.data
      : { ms: null, size: PHOTOS_A_REQUEST, quick: false, at: now };
  const left = leaseSchema.safeParse(await readKept(files(o).lease).catch(() => null));
  if (!left.success || left.data.until > now) return pace;
  const next: Pace = {
    ms: Math.max(BEAT_MS, left.data.beat - left.data.start),
    size: left.data.asking ? Math.max(1, Math.floor(pace.size / 2)) : pace.size,
    quick: pace.quick || (left.data.asking && pace.size === 1),
    at: pace.ms === null ? now : pace.at,
  };
  await writeKept(files(o).pace, next);
  return next;
}
export async function readJobs(o: string): Promise<Record<string, Job>> {
  const v = jobsSchema.safeParse(await readKept(files(o).jobs));
  return v.success ? v.data : {};
}
async function readAsks(o: string): Promise<Asks> {
  const v = asksSchema.safeParse(await readKept(files(o).asks));
  return v.success ? v.data : NO_ASKS;
}
const owners = async () => {
  const v = z.array(z.string().uuid()).safeParse(await readKept(OWNERS));
  return v.success ? v.data : [];
};

// ---------- the teacher ----------

export async function setAuto(
  owner: string,
  input: { on: boolean; apiKey: string; spare: string[]; keep: boolean },
): Promise<void> {
  const had = await readSettings(owner);
  // "keep": not by itself, but the key stays for "Chấm trên web ngay"
  const secret =
    input.on || input.keep
      ? input.apiKey
        ? await encryptSecret(JSON.stringify([input.apiKey, ...input.spare]), passwordKey())
        : had.secret
      : null;
  if ((input.on || input.keep) && !secret) throw new Error("Hãy nhập API key Gemini trước");
  await writeKept(files(owner).settings, {
    auto: input.on,
    since: input.on && had.auto ? had.since : new Date().toISOString(),
    secret,
  } satisfies Settings);
  const all = await owners();
  if (secret && !all.includes(owner)) await writeKept(OWNERS, [...all, owner]);
  if (!secret && all.includes(owner))
    await writeKept(
      OWNERS,
      all.filter((x) => x !== owner),
    );
}

async function ask(owner: string, id: string, change: (a: Asks, at: string) => Asks) {
  const { data } = await examDb()
    .from("hw_assignments")
    .select("id")
    .eq("id", id)
    .eq("owner_id", owner)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy bài tập");
  await writeKept(files(owner).asks, change(await readAsks(owner), new Date().toISOString()));
}
export async function askJob(
  owner: string,
  id: string,
  what: "now" | "stop",
  model: FreeModel | null = null,
): Promise<void> {
  await ask(owner, id, (a, at) => {
    const { [id]: _, ...others } = a.model ?? {};
    return {
      ...a,
      [what]: { ...a[what], [id]: at },
      model: what === "now" && model ? { ...others, [id]: model } : others,
    };
  });
  if (what === "now") return;
  // between two calls of the clock nobody else says that it stopped
  const jobs = await readJobs(owner);
  if (jobs[id]?.state === "running")
    await writeKept(files(owner).jobs, {
      ...jobs,
      [id]: { ...jobs[id], state: "waiting", text: "Đã dừng" },
    });
}
export const askRedo = (owner: string, id: string, until: string) =>
  ask(owner, id, (a) => ({ ...a, redo: { ...a.redo, [id]: until } }));

export async function autoState(
  owner: string,
  id: string,
  seen: string | null,
): Promise<{ auto: AutoState; record: Record_ | null }> {
  const [s, jobs, asks, beat, quota] = await Promise.all([
    readSettings(owner),
    readJobs(owner),
    readAsks(owner),
    readKept(BEAT).catch(() => null),
    readKept(files(owner).quota).catch(() => null),
  ]);
  const job = jobs[id] ?? null;
  const at = (beat as { at?: number } | null)?.at ?? 0;
  const record = seen !== null && job && job.at !== seen ? await readRecord(owner, id) : null;
  return {
    auto: {
      auto: s.auto,
      key: !!s.secret,
      alive: Date.now() - at < 20 * 60_000,
      job,
      counted: (quota as { text?: string } | null)?.text ?? null,
      asked: asked(id, job ?? undefined, asks),
    },
    record,
  };
}

// ---------- the clock ----------

async function bytesOf(url: string): Promise<Uint8Array | null> {
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (r?.ok) return new Uint8Array(await r.arrayBuffer());
    if (r && r.status < 500) return null;
  }
  return null;
}
/** What Gemini reads: JPEG, PNG or WebP. */
const picture = (b: Uint8Array | null): string | null =>
  b && ((b[0] === 0xff && b[1] === 0xd8) || b[0] === 0x89 || (b[0] === 0x52 && b[8] === 0x57))
    ? Buffer.from(b).toString("base64")
    : null;

const opened = (secret: string) => decryptSecret(secret, passwordKey()).catch(() => null);

/** One call of the clock. */
export async function tick(now = () => Date.now()): Promise<string> {
  const start = now();
  const beat = (await readKept(BEAT).catch(() => null)) as { at?: number } | null;
  if (start - (beat?.at ?? 0) > 8 * 60_000) await writeKept(BEAT, { at: start });
  let did = "";
  for (const owner of await owners()) did ||= await workFor(owner, start, now);
  return did || "ok";
}

async function workFor(owner: string, start: number, now: () => number): Promise<string> {
  const f = files(owner);
  const settings = await readSettings(owner);
  if (!settings.secret) return "";
  const pick = async () => {
    const [jobs, asks, { data }] = await Promise.all([
      readJobs(owner),
      readAsks(owner),
      examDb()
        .from("hw_assignments")
        .select("id,closes_at")
        .eq("owner_id", owner)
        .gte("closes_at", new Date(start - 60 * DAY).toISOString()),
    ]);
    const list = ((data ?? []) as { id: string; closes_at: string }[]).map((h) => ({
      id: h.id,
      closesAt: h.closes_at,
    }));
    const auto = { on: settings.auto, since: settings.since };
    return { hw: nextDue(list, jobs, asks, auto, now()), jobs, asks };
  };
  if (!(await pick()).hw) return "";
  const pace = await paceOf(owner, now());
  if (!(await claim(f.lease, now() + LEASE_MS, now()))) return "dang-cham";
  const state = { asking: false };
  let writing: Promise<void> = Promise.resolve();
  const live = () => {
    const t = now();
    writing = writing
      .then(() => writeKept(f.lease, { until: t + LEASE_MS, start, beat: t, asking: state.asking }))
      .catch(() => undefined);
    return writing;
  };
  await live();
  const pulse = setInterval(() => void live(), BEAT_MS);
  try {
    // another call may have finished it a moment ago
    const { hw, jobs, asks } = await pick();
    if (!hw) return "";
    await workOn(owner, hw, jobs[hw.id], asks, settings.secret, start, now, pace, (asking) => {
      state.asking = asking;
      return live();
    });
    return "da-cham";
  } finally {
    clearInterval(pulse);
    await writing;
    await dropKept([f.lease]).catch(() => undefined);
  }
}

async function workOn(
  owner: string,
  hw: { id: string; closesAt: string },
  before: Job | undefined,
  asks: Asks,
  secret: string,
  start: number,
  now: () => number,
  pace: Pace,
  asking: (on: boolean) => Promise<void>,
): Promise<void> {
  const f = files(owner);
  const m = await import("./homework.server");
  const d = await m.homeworkForAi(owner, hw.id);
  let r = d.record;
  const all = d.students.reduce(
    (n, s) =>
      n +
      s.items.filter(
        (i) =>
          i.share === null &&
          d.photos.some((p) => p.studentId === s.id && p.questionId === i.questionId),
      ).length,
    0,
  );
  const iso = () => new Date(now()).toISOString();
  const say = async (over: Partial<Job>) => {
    const view = withSay(d, r, d.say!);
    const job: Job = {
      state: "running",
      end: endOf(hw.closesAt, asks.redo[hw.id]),
      text: "",
      total: all,
      done: all - openTasks(d, view).length,
      review: 0,
      finished: before?.finished ?? null,
      hold: null,
      ...over,
      at: iso(),
    };
    await writeKept(f.jobs, { ...(await readJobs(owner)), [hw.id]: job });
  };
  let counted = ((await readKept(f.quota)) as { text?: string } | null)?.text ?? null;
  let halted = false;
  let requests = 0;
  const short = pace.ms !== null && pace.ms < WORK_MS;
  const last = short ? Math.max(0, pace.ms! - REQUEST_MS) : WORK_MS;
  // one request is always tried, or a slow start would mean that nothing is ever done
  const over = () => halted || (requests > 0 && now() - start > last);
  const save = async (p: Patch) => {
    r = applyPatch(r, p, iso());
    await m.saveAiPatch(owner, hw.id, p);
    if (counted) await writeKept(f.quota, { text: counted }).catch(() => undefined);
    await say({ text: "Đang chấm trên web" });
    const stop = (await readAsks(owner)).stop[hw.id];
    if (stop && new Date(stop).getTime() > start) halted = true;
  };
  const end = () => ({
    state: "done" as const,
    finished: iso(),
    review: reportOf(d, withSay(d, r, d.say!)).review,
  });
  if (!d.photos.length) return say({ ...end(), text: "Không có ảnh nào để chấm" });
  await say({ text: "Đang chấm trên web" });

  const tools: Tools = {
    now,
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    fetch: (url, init) => fetch(url, init),
    read: () => counted,
    write: (t) => void (counted = t),
  };
  try {
    const kept = z.array(z.string()).safeParse(JSON.parse((await opened(secret)) ?? "null"));
    const [key, ...spare] = kept.success ? kept.data : [];
    if (!key) throw new Error("Khóa Gemini đã lưu không đọc được nữa, hãy nhập lại khóa.");
    const gemini = freeGemini(key, { ...tools, spare: () => spare });
    const compare = () => compareSome(owner, hw.id, d, r, bytesOf, save, short ? 15 : 40);
    // with little time, judging goes first and comparing has calls of its own
    const later = short && openTasks(d, withSay(d, r, d.say!)).length > 0;
    let more = later || (await compare());
    const urls = new Map(d.photos.map((p) => [p.id, p.url]));
    await runHomeworkAi(
      { ...d, record: withSay(d, r, d.say!) },
      {
        ask: async (q) => {
          const first = ++requests === 1;
          await asking(true);
          try {
            return await gemini.ask({ ...q, stopped: first ? () => halted : over });
          } finally {
            await asking(false);
          }
        },
        photo: async (id) => {
          const data = picture(await bytesOf(urls.get(id)!));
          return data ? { data } : null;
        },
        figure: async (src) => (/^(https:|data:)/.test(src) ? picture(await bytesOf(src)) : null),
        onPatch: save,
        onStatus: () => undefined,
        stopped: over,
        model: pace.quick ? "gemini-3.5-flash-lite" : (asks.model?.[hw.id] ?? null),
        photos: pace.size,
        compare: false,
        pairs: !more,
      },
    );
    if (later) more = over() || (await compare());
    if (more || later) return await say({ text: "Đã chấm xong, đang so trùng ảnh" });
    await say({ ...end(), text: "Đã chấm xong" });
  } catch (e) {
    const text = (e instanceof Error ? e.message : "Có lỗi").slice(0, 400);
    if (halted) await say({ state: "waiting", text: "Đã dừng" });
    // time is up: the next call goes on
    else if (e instanceof StoppedError) await say({ text: "Đang chấm trên web" });
    else if (e instanceof QuotaError)
      await say({
        state: "waiting",
        text,
        hold: new Date(e.resetAt + 60_000).toISOString(),
      });
    else if (e instanceof PlaceError)
      await say({ state: "waiting", text, hold: new Date(now() + 5 * 60_000).toISOString() });
    else await say({ state: "error", text, hold: new Date(now() + 30 * 60_000).toISOString() });
  } finally {
    if (counted) await writeKept(f.quota, { text: counted }).catch(() => undefined);
  }
}
