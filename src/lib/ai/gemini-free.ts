// Gemini on the free tier, used so that a job gets through. What the free tier is like (AI Studio
// readings, autumn 2026; Google promises none of it): each model has its own allowance per Google
// project, Flash about 5 requests a minute and only about 20 a day, Flash-Lite 10–15 a minute and
// about 500 a day, starting again at midnight Pacific time. So: few and large requests, a pause
// between them, another model when one is used up, and never a request that is sure to be refused.
// Requests go from the teacher's own browser to Google: writing half an exam can take minutes,
// longer than a server function may run. The keys are only sent to Google; a spare one goes on where
// the one before has nothing left.
import { cleanKeys, spareKeys, tellCounted } from "./keys";
import {
  geminiAnswer,
  geminiErrorMessage,
  geminiErrorReason,
  isLocationBlocked,
} from "@/lib/lesson-ai";

export const FREE = {
  "gemini-3.8-flash": { name: "3.8 Flash", perMinute: 5, perDay: 20, strong: true },
  "gemini-3.6-flash": { name: "3.6 Flash", perMinute: 5, perDay: 20, strong: true },
  "gemini-3.5-flash-lite": { name: "3.5 Flash-Lite", perMinute: 10, perDay: 500, strong: false },
  "gemini-3.1-flash-lite": { name: "3.1 Flash-Lite", perMinute: 10, perDay: 500, strong: false },
} as const;
export type FreeModel = keyof typeof FREE;
export const FREE_MODELS = Object.keys(FREE) as FreeModel[];

/**
 * Who does what, best first. Writing gets the best model; solving again goes to another one, so
 * the few requests of 3.8 are kept for writing and a mistake is not simply repeated; sorting is
 * easy and goes to the models with hundreds of requests.
 */
export const CHAIN = {
  write: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  check: ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"],
  /** worked solutions a teacher or student reads */
  solve: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  /** photos of handwriting: many requests, 3.8 is left for writing as long as others can */
  photo: ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  /** copying a printed page: 3.6 reads, 3.8 looks for its mistakes */
  read: ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  proof: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  sort: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"],
} as const satisfies Record<string, readonly FreeModel[]>;
export type FreeTask = keyof typeof CHAIN;

const PACIFIC = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const quotaDay = (now: number) => PACIFIC.format(now);
/** The next midnight in California: 14:00 or 15:00 in Vietnam. */
export function quotaReset(now: number): number {
  const day = quotaDay(now);
  const hour = 3_600_000;
  let t = Math.floor(now / hour) * hour;
  do t += hour;
  while (quotaDay(t) === day);
  return t;
}

export type Refusal =
  | { kind: "day"; limit: number | null }
  | { kind: "minute"; waitMs: number | null }
  | { kind: "busy" }
  | { kind: "gone" }
  | { kind: "fatal"; message: string };

/** What Google's error means for the next step. A daily refusal also names a short retryDelay: ignore it. */
export function readRefusal(status: number, body: unknown): Refusal {
  const details = (body as { error?: { details?: unknown } } | null)?.error?.details;
  const list = (Array.isArray(details) ? details : []) as Record<string, unknown>[];
  if (status === 429) {
    const quotas = list.flatMap((d) =>
      Array.isArray(d?.["violations"])
        ? (d["violations"] as { quotaId?: string; quotaValue?: string }[])
        : [],
    );
    const day = quotas.find((q) => /PerDay/i.test(q.quotaId ?? ""));
    if (day) {
      const n = Number(day.quotaValue);
      return { kind: "day", limit: day.quotaValue && Number.isFinite(n) ? n : null };
    }
    const delay = list
      .map((d) => /^([\d.]+)s$/.exec(`${d?.["retryDelay"] ?? ""}`)?.[1])
      .find(Boolean);
    return { kind: "minute", waitMs: delay ? Math.ceil(Number(delay) * 1000) : null };
  }
  if (status >= 500) return { kind: "busy" };
  if (status === 404 || geminiErrorReason(body).status === "NOT_FOUND") return { kind: "gone" };
  return { kind: "fatal", message: geminiErrorMessage(status, body) };
}

interface Use {
  /** requests sent this quota day */
  used: number;
  limit: number | null;
  /** refused for the rest of the quota day */
  out: boolean;
  lastAt: number;
  coolUntil: number;
}
type Models = Partial<Record<FreeModel, Use>>;
/** What is kept, whoever wrote it; null when it is of another day or none. */
function readSaved(text: string | null, day: string): Saved | null {
  try {
    const v = JSON.parse(text ?? "null") as (Saved & { key?: string; models?: Models }) | null;
    // written before there were spare keys
    const s = v?.key && v.models ? { day: v.day, keys: { [v.key]: v.models } } : v;
    return s && s.day === day && s.keys && typeof s.keys === "object" ? s : null;
  } catch {
    return null;
  }
}
interface Saved {
  day: string;
  /** by the mark of a key */
  keys: Record<string, Models>;
}
const NEW_USE: Use = { used: 0, limit: null, out: false, lastAt: 0, coolUntil: 0 };
const STORE = "gemini-free.v1";

export interface Tools {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  read: () => string | null;
  write: (text: string) => void;
  /** keys to go on with when the first has nothing left */
  spare?: () => readonly string[];
}
const BROWSER: Tools = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  fetch: (url, init) => fetch(url, init),
  read: () => {
    try {
      return localStorage.getItem(STORE);
    } catch {
      return null;
    }
  },
  write: (text) => {
    try {
      localStorage.setItem(STORE, text);
    } catch {
      /* private mode: counted in this page only */
    }
    tellCounted();
  },
  spare: spareKeys,
};

/** Tells keys apart without keeping any part of one. */
function mark(key: string): string {
  let h = 5381;
  for (const c of key) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

/** Google does not serve the place the request came from: the key itself may be right. */
export class PlaceError extends Error {}
/** Every model asked has nothing left today. */
export class QuotaError extends Error {
  constructor(readonly resetAt: number) {
    const at = new Date(resetAt).toLocaleTimeString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
    });
    super(`Đã hết lượt Gemini miễn phí của hôm nay. Google mở lại lượt lúc ${at} (giờ Việt Nam).`);
    this.name = "QuotaError";
  }
}
export class StoppedError extends Error {
  constructor() {
    super("Đã dừng.");
    this.name = "StoppedError";
  }
}

export interface FreeQuestion {
  task: FreeTask;
  system: string;
  prompt: string;
  /** base64 JPEG without the data: prefix */
  images?: string[];
  /** the model the teacher chose; null: the best for the task */
  model?: FreeModel | null;
  /** with a chosen model: stop when it is used up instead of going on with another */
  only?: boolean;
  /** asked only when no other can: the second look at a text should not be its writer's */
  avoid?: readonly FreeModel[];
  /** better a short wait for Flash than Flash-Lite, as for writing */
  patient?: boolean;
  /** no longer than this in all, then Flash-Lite answers (a call on the web has little time) */
  patientMs?: number;
  /** how long an answer may take: long ones need more than usual */
  timeoutMs?: number;
  /** the answer is LaTeX or plain words, not JSON */
  plain?: boolean;
  onStatus?: (text: string) => void;
  stopped?: () => boolean;
}
export interface FreeAnswer {
  text: string;
  model: FreeModel;
}

/** By the first bytes: pictures shrunk here are JPEG, those read on the server may not be. */
const mimeOf = (base64: string) =>
  base64.startsWith("iVBOR")
    ? "image/png"
    : base64.startsWith("UklGR")
      ? "image/webp"
      : "image/jpeg";

/** A model that says nothing for this long will not answer; another one takes over. */
const TIMEOUT_MS = 150_000;
const SLOW_MS = 10 * 60_000;
/** A 429 that does not say why, or an overloaded model: leave that model alone this long. */
const COOL_MS = 60_000;
const MAX_ROUNDS = 40;

export function freeGemini(apiKey: string, tools: Tools = BROWSER) {
  const main = apiKey.trim();
  const keys = main ? [main, ...cleanKeys(tools.spare?.() ?? [], main)] : [];
  /** keys Google does not take, and why */
  const bad = new Map<string, string>();
  let memory: Saved | null = null;
  function load(): Saved {
    const day = quotaDay(tools.now());
    return (
      readSaved(tools.read(), day) ?? (memory?.day === day ? memory : null) ?? { day, keys: {} }
    );
  }
  function change(key: string, model: FreeModel, fn: (u: Use) => Use) {
    const s = load();
    const had = s.keys[mark(key)];
    memory = {
      ...s,
      keys: { ...s.keys, [mark(key)]: { ...had, [model]: fn({ ...NEW_USE, ...had?.[model] }) } },
    };
    tools.write(JSON.stringify(memory));
  }
  const spent = (key: string, model: FreeModel): Use => ({
    ...NEW_USE,
    ...load().keys[mark(key)]?.[model],
  });

  async function pause(ms: number, q: FreeQuestion, why: string) {
    const until = tools.now() + ms;
    for (;;) {
      if (q.stopped?.()) throw new StoppedError();
      const left = until - tools.now();
      if (left <= 0) return;
      if (left > 2000) q.onStatus?.(`${why} (còn ${Math.ceil(left / 1000)} giây)`);
      await tools.sleep(Math.min(left, 1000));
    }
  }

  async function send(key: string, model: FreeModel, q: FreeQuestion): Promise<Response> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), q.timeoutMs ?? TIMEOUT_MS);
    try {
      return await tools.fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          signal: stop.signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: q.system }] },
            contents: [
              {
                role: "user",
                parts: [
                  { text: q.prompt },
                  ...(q.images ?? []).flatMap((data, i) => [
                    { text: `Hình ${i + 1}:` },
                    { inlineData: { mimeType: mimeOf(data), data } },
                  ]),
                ],
              },
            ],
            ...(q.plain ? {} : { generationConfig: { responseMimeType: "application/json" } }),
          }),
        },
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async function ask(q: FreeQuestion): Promise<FreeAnswer> {
    if (!main) throw new Error("Hãy nhập API key Gemini trước.");
    const usual: FreeModel[] = [...CHAIN[q.task]];
    const later = (m: FreeModel) => (q.avoid?.includes(m) ? 1 : 0);
    const chain: readonly FreeModel[] = !q.model
      ? usual.sort((a, b) => later(a) - later(b))
      : q.only
        ? [q.model]
        : [q.model, ...CHAIN[q.task].filter((m) => m !== q.model)];
    const unusable = new Set<FreeModel>();
    // a good model on a spare key goes before a weaker one on the main key
    const seats = chain.flatMap((model) => keys.map((key) => ({ model, key })));
    type Seat = (typeof seats)[number];
    const gone = new Set<Seat>();
    const refused = new Map<Seat, number>();
    const stateOf = (s: Seat) => spent(s.key, s.model);
    const patience = tools.now() + (q.patientMs ?? Infinity);
    let lost = 0;
    let last = "";
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const open = seats.filter((s) => !unusable.has(s.model) && !gone.has(s) && !bad.has(s.key));
      const alive = open.filter((s) => !stateOf(s).out);
      if (!alive.length) {
        if (open.length) throw new QuotaError(quotaReset(tools.now()));
        throw new Error(
          (keys.length === bad.size && bad.get(main)) ||
            last ||
            "Các model Gemini đều chưa dùng được với khóa này.",
        );
      }
      const now = tools.now();
      const seat = alive.find((s) => stateOf(s).coolUntil <= now);
      // for writing, a short wait for Flash is better than a question from Flash-Lite
      const worth =
        (q.task === "write" || q.patient) &&
        seat &&
        seat.model !== q.model &&
        !FREE[seat.model].strong
          ? alive.filter(
              (s) =>
                FREE[s.model].strong &&
                (refused.get(s) ?? 0) < 3 &&
                // one that is free but was not taken is one to avoid: no use waiting for it
                stateOf(s).coolUntil > now &&
                stateOf(s).coolUntil <= patience &&
                stateOf(s).coolUntil - now <= COOL_MS + 5000,
            )
          : [];
      if (!seat || worth.length) {
        const soonest = Math.min(
          ...(worth.length ? worth : alive).map((s) => stateOf(s).coolUntil),
        );
        await pause(soonest - now, q, "Gemini đang quá tải, chờ rồi thử lại");
        continue;
      }
      const { model, key } = seat;
      const nth = keys.indexOf(key);
      const gap = Math.ceil(60_000 / FREE[model].perMinute) + 500;
      // several questions at once: whoever waited beside this one may just have gone first
      for (let left; (left = stateOf(seat).lastAt + gap - tools.now()) > 0;)
        await pause(left, q, "Chờ đến lượt gửi tiếp");
      if (q.stopped?.()) throw new StoppedError();
      change(key, model, (u) => ({ ...u, used: u.used + 1, lastAt: tools.now() }));
      q.onStatus?.(`Gemini ${FREE[model].name}${nth ? ` (khóa dự phòng ${nth})` : ""} đang làm…`);
      let response: Response;
      let payload: unknown;
      try {
        response = await send(key, model, q);
        payload = await response.json().catch(() => null);
      } catch (e) {
        if ((e as Error | null)?.name === "AbortError") {
          last = "Gemini trả lời quá lâu, hãy thử lại sau ít phút.";
          unusable.add(model);
          change(key, model, (u) => ({ ...u, coolUntil: tools.now() + SLOW_MS }));
          continue;
        }
        // no answer: the network
        if (++lost >= 3)
          throw new Error("Không nối được tới Gemini, hãy kiểm tra mạng rồi thử lại.");
        await pause(4000 * lost, q, "Mạng chập chờn, đang thử lại");
        continue;
      }
      if (response.ok) {
        const text = geminiAnswer(payload);
        if (text) return { text, model };
        // blocked or empty: another model often answers the same question
        last = "Gemini không trả về nội dung.";
        unusable.add(model);
        continue;
      }
      const refusal = readRefusal(response.status, payload);
      if (isLocationBlocked(payload))
        throw new PlaceError(geminiErrorMessage(response.status, payload));
      if (refusal.kind === "fatal") {
        // about the key, not the question: a spare one may do
        const { reason } = geminiErrorReason(payload);
        if (response.status !== 401 && response.status !== 403 && !/^API_KEY/.test(reason))
          throw new Error(refusal.message);
        bad.set(key, refusal.message);
        continue;
      }
      last = geminiErrorMessage(response.status, payload);
      if (refusal.kind === "day")
        change(key, model, (u) => ({ ...u, out: true, limit: refusal.limit }));
      else if (refusal.kind === "gone") gone.add(seat);
      else {
        const wait =
          refusal.kind === "minute" && refusal.waitMs !== null
            ? Math.min(refusal.waitMs + 1000, 90_000)
            : COOL_MS;
        refused.set(seat, (refused.get(seat) ?? 0) + 1);
        change(key, model, (u) => ({ ...u, coolUntil: tools.now() + wait }));
      }
    }
    throw new Error(last || "Gemini chưa trả lời được, hãy thử lại sau ít phút.");
  }

  /** What was sent today from this browser; Google's own count may be higher. */
  function usage() {
    const have = keys.length ? keys : [""];
    return FREE_MODELS.map((m) => {
      const all = have.map((k) => spent(k, m));
      return {
        model: m,
        name: FREE[m].name,
        used: all.reduce((n, u) => n + u.used, 0),
        limit: all.reduce((n, u) => n + (u.limit ?? FREE[m].perDay), 0),
        out: all.every((u) => u.out),
      };
    });
  }
  return { ask, usage };
}
export type FreeGemini = ReturnType<typeof freeGemini>;

export interface Left {
  model: FreeModel;
  name: string;
  strong: boolean;
  /** of all keys together */
  left: number;
  limit: number;
  /** key by key, the main one first */
  each: number[];
}
/**
 * About how many requests each model still takes today. Google tells nobody: this is its usual
 * allowance less what this browser and the web itself (`also`) have sent, and 0 once it refused.
 */
export function leftToday(
  keys: readonly string[],
  also: string | null = null,
  read: () => string | null = BROWSER.read,
  now = Date.now(),
): Left[] {
  const day = quotaDay(now);
  const books = [readSaved(read(), day), readSaved(also, day)];
  const have = keys.length ? keys : [""];
  return FREE_MODELS.map((m) => {
    const each = have.map((k) => {
      const uses = books.flatMap((b) => b?.keys[mark(k)]?.[m] ?? []);
      const limit = uses.find((u) => u.limit !== null)?.limit ?? FREE[m].perDay;
      const left = uses.some((u) => u.out) ? 0 : limit - uses.reduce((n, u) => n + u.used, 0);
      return { limit, left: Math.max(0, left) };
    });
    return {
      model: m,
      name: FREE[m].name,
      strong: FREE[m].strong,
      left: each.reduce((n, x) => n + x.left, 0),
      limit: each.reduce((n, x) => n + x.limit, 0),
      each: each.map((x) => x.left),
    };
  });
}
