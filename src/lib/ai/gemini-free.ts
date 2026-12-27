// Gemini on the free tier, used so that a job gets through. What the free tier is like (AI Studio
// readings, autumn 2026; Google promises none of it): each model has its own allowance per Google
// project, Flash about 5 requests a minute and only about 20 a day, Flash-Lite 10–15 a minute and
// about 500 a day, starting again at midnight Pacific time. So: few and large requests, a pause
// between them, another model when one is used up, and never a request that is sure to be refused.
// Requests go from the teacher's own browser to Google: writing half an exam can take minutes,
// longer than a server function may run. The key is only sent to Google.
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
interface Saved {
  key: string;
  day: string;
  models: Partial<Record<FreeModel, Use>>;
}
const NEW_USE: Use = { used: 0, limit: null, out: false, lastAt: 0, coolUntil: 0 };
const STORE = "gemini-free.v1";

export interface Tools {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  read: () => string | null;
  write: (text: string) => void;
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
  },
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
const MAX_ROUNDS = 24;

export function freeGemini(apiKey: string, tools: Tools = BROWSER) {
  const key = apiKey.trim();
  let memory: Saved | null = null;
  function load(): Saved {
    const day = quotaDay(tools.now());
    let s: Saved | null = null;
    try {
      s = JSON.parse(tools.read() ?? "null") as Saved | null;
    } catch {
      s = null;
    }
    s ??= memory;
    if (!s || s.key !== mark(key) || s.day !== day || typeof s.models !== "object")
      s = { key: mark(key), day, models: {} };
    return s;
  }
  function change(model: FreeModel, fn: (u: Use) => Use) {
    const s = load();
    memory = { ...s, models: { ...s.models, [model]: fn({ ...NEW_USE, ...s.models[model] }) } };
    tools.write(JSON.stringify(memory));
  }
  const spent = (model: FreeModel): Use => ({ ...NEW_USE, ...load().models[model] });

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

  async function send(model: FreeModel, q: FreeQuestion): Promise<Response> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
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
    if (!key) throw new Error("Hãy nhập API key Gemini trước.");
    const usual: FreeModel[] = [...CHAIN[q.task]];
    const later = (m: FreeModel) => (q.avoid?.includes(m) ? 1 : 0);
    const chain: readonly FreeModel[] = !q.model
      ? usual.sort((a, b) => later(a) - later(b))
      : q.only
        ? [q.model]
        : [q.model, ...CHAIN[q.task].filter((m) => m !== q.model)];
    const unusable = new Set<FreeModel>();
    const refused = new Map<FreeModel, number>();
    let lost = 0;
    let last = "";
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const alive = chain.filter((m) => !unusable.has(m) && !spent(m).out);
      if (!alive.length) {
        if (chain.some((m) => spent(m).out)) throw new QuotaError(quotaReset(tools.now()));
        throw new Error(last || "Các model Gemini đều chưa dùng được với khóa này.");
      }
      const now = tools.now();
      const model = alive.find((m) => spent(m).coolUntil <= now);
      // for writing, a short wait for Flash is better than a question from Flash-Lite
      const worth =
        q.task === "write" && model && model !== q.model && !FREE[model].strong
          ? alive.filter(
              (m) =>
                FREE[m].strong &&
                (refused.get(m) ?? 0) < 3 &&
                spent(m).coolUntil - now <= COOL_MS + 5000,
            )
          : [];
      if (!model || worth.length) {
        const soonest = Math.min(...(worth.length ? worth : alive).map((m) => spent(m).coolUntil));
        await pause(soonest - now, q, "Gemini đang quá tải, chờ rồi thử lại");
        continue;
      }
      const gap = Math.ceil(60_000 / FREE[model].perMinute) + 500;
      await pause(spent(model).lastAt + gap - tools.now(), q, "Chờ đến lượt gửi tiếp");
      if (q.stopped?.()) throw new StoppedError();
      change(model, (u) => ({ ...u, used: u.used + 1, lastAt: tools.now() }));
      q.onStatus?.(`Gemini ${FREE[model].name} đang làm…`);
      let response: Response;
      let payload: unknown;
      try {
        response = await send(model, q);
        payload = await response.json().catch(() => null);
      } catch (e) {
        if ((e as Error | null)?.name === "AbortError") {
          last = "Gemini trả lời quá lâu, hãy thử lại sau ít phút.";
          unusable.add(model);
          change(model, (u) => ({ ...u, coolUntil: tools.now() + SLOW_MS }));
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
      if (refusal.kind === "fatal") throw new Error(refusal.message);
      last = geminiErrorMessage(response.status, payload);
      if (refusal.kind === "day") change(model, (u) => ({ ...u, out: true, limit: refusal.limit }));
      else if (refusal.kind === "gone") unusable.add(model);
      else {
        const wait =
          refusal.kind === "minute" && refusal.waitMs !== null
            ? Math.min(refusal.waitMs + 1000, 90_000)
            : COOL_MS;
        refused.set(model, (refused.get(model) ?? 0) + 1);
        change(model, (u) => ({ ...u, coolUntil: tools.now() + wait }));
      }
    }
    throw new Error(last || "Gemini chưa trả lời được, hãy thử lại sau ít phút.");
  }

  /** What was sent today from this browser; Google's own count may be higher. */
  function usage() {
    return FREE_MODELS.map((m) => {
      const u = spent(m);
      return {
        model: m,
        name: FREE[m].name,
        used: u.used,
        limit: u.limit ?? FREE[m].perDay,
        out: u.out,
      };
    });
  }
  return { ask, usage };
}
export type FreeGemini = ReturnType<typeof freeGemini>;
