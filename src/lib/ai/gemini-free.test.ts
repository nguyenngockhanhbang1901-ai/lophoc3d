import { describe, expect, it } from "vitest";
import {
  freeGemini,
  leftToday,
  quotaDay,
  quotaReset,
  readRefusal,
  type FreeQuestion,
} from "./gemini-free";

const NOON = Date.parse("2026-12-25T05:00:00Z");
const ok = (text = '{"cau":[]}') => ({
  status: 200,
  body: { candidates: [{ content: { parts: [{ text }] } }] },
});
const perDay = {
  status: 429,
  body: {
    error: {
      status: "RESOURCE_EXHAUSTED",
      message: "quota",
      details: [
        {
          "@type": "type.googleapis.com/google.rpc.QuotaFailure",
          violations: [
            { quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "20" },
          ],
        },
        { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "1s" },
      ],
    },
  },
};
const perMinute = {
  status: 429,
  body: {
    error: {
      status: "RESOURCE_EXHAUSTED",
      details: [
        { violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] },
        { retryDelay: "17.5s" },
      ],
    },
  },
};
const bare = { status: 429, body: { error: { status: "RESOURCE_EXHAUSTED" } } };

function world(reply: (model: string, n: number) => { status: number; body: unknown } | "lost") {
  const w = {
    now: NOON,
    sent: [] as { model: string; at: number }[],
    store: null as string | null,
  };
  const tools = {
    now: () => w.now,
    sleep: async (ms: number) => void (w.now += ms),
    fetch: async (url: string) => {
      const model = /models\/([^:]+)/.exec(url)![1]!;
      w.sent.push({ model, at: w.now });
      const r = reply(model, w.sent.length);
      if (r === "lost") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(r.body), { status: r.status });
    },
    read: () => w.store,
    write: (t: string) => void (w.store = t),
  };
  return { w, tools, g: freeGemini("AIza-test", tools) };
}
const q = (p: Partial<FreeQuestion> = {}): FreeQuestion => ({
  task: "write",
  system: "s",
  prompt: "p",
  ...p,
});
it("two questions at once keep the distance, and wait for Flash rather than take Flash-Lite", async () => {
  const { w, g } = world((m, n) => (n <= 2 ? perMinute : ok()));
  const ask = () => g.ask(q({ task: "photo", patient: true }));
  const got = await Promise.all([ask(), ask(), ask()]);
  expect(got.every((a) => /flash$/.test(a.model))).toBe(true);
  const at = w.sent.filter((s) => s.model === "gemini-3.6-flash").map((s) => s.at);
  at.slice(1).forEach((t, i) => expect(t - at[i]!).toBeGreaterThanOrEqual(12_000));
});
const models = (w: { sent: { model: string }[] }) => w.sent.map((s) => s.model.slice(7));

describe("Gemini on the free tier", () => {
  it("the day starts again at midnight in California", () => {
    expect(quotaDay(Date.parse("2026-12-25T07:59:00Z"))).toBe("2026-12-24");
    expect(new Date(quotaReset(NOON)).toISOString()).toBe("2026-12-25T08:00:00.000Z");
    expect(new Date(quotaReset(Date.parse("2026-07-01T12:00:00Z"))).toISOString()).toBe(
      "2026-07-02T07:00:00.000Z",
    );
  });
  it("tells a used-up day from a busy minute, whatever retryDelay says", () => {
    expect(readRefusal(429, perDay.body)).toEqual({ kind: "day", limit: 20 });
    expect(readRefusal(429, perMinute.body)).toEqual({ kind: "minute", waitMs: 17500 });
    expect(readRefusal(429, bare.body)).toEqual({ kind: "minute", waitMs: null });
    expect(readRefusal(503, null).kind).toBe("busy");
    expect(readRefusal(404, null).kind).toBe("gone");
    expect(readRefusal(400, null).kind).toBe("fatal");
  });
  it("never sends faster than five a minute to Flash", async () => {
    const { w, g } = world(() => ok());
    for (let i = 0; i < 6; i++) await g.ask(q());
    expect(new Set(models(w))).toEqual(new Set(["3.8-flash"]));
    expect(w.sent.slice(1).every((s, i) => s.at - w.sent[i]!.at >= 12_000)).toBe(true);
  });
  it("a model whose day is over is not asked again, also after a reload, until the next day", async () => {
    const { w, tools, g } = world((m) => (m === "gemini-3.8-flash" ? perDay : ok()));
    expect((await g.ask(q())).model).toBe("gemini-3.6-flash");
    await freeGemini("AIza-test", tools).ask(q());
    expect(models(w)).toEqual(["3.8-flash", "3.6-flash", "3.6-flash"]);
    expect(g.usage()[0]).toMatchObject({ out: true, used: 1, limit: 20 });
    w.now += 4 * 3_600_000;
    await g.ask(q()).catch(() => undefined);
    expect(models(w).at(3)).toBe("3.8-flash");
    // another key is another project
    expect(freeGemini("AIza-other", tools).usage()[0]!.out).toBe(false);
  });
  it("writing waits a short while for Flash rather than taking Flash-Lite", async () => {
    let refusals = 0;
    const { w, g } = world((m) => (m.includes("lite") ? ok() : refusals++ < 2 ? perMinute : ok()));
    expect((await g.ask(q())).model).toBe("gemini-3.8-flash");
    expect(w.now - NOON).toBeGreaterThanOrEqual(17_500);
    expect(models(w).some((m) => m.includes("lite"))).toBe(false);
  });
  it("Flash that keeps refusing gives way to Flash-Lite", async () => {
    const { g } = world((m) => (m.includes("lite") ? ok() : bare));
    expect((await g.ask(q())).model).toBe("gemini-3.5-flash-lite");
  });
  it("waits for Flash no longer than it was given", async () => {
    const { w, g } = world((m) => (m.includes("lite") ? ok() : bare));
    const long = await g.ask(q({ task: "photo", patient: true, patientMs: 30_000 }));
    expect(long.model).toBe("gemini-3.5-flash-lite");
    expect(w.now).toBe(NOON);
    // some time left: a wait that ends within it is still taken
    const busy = world((m, n) => (m.includes("lite") || n > 2 ? ok() : perMinute));
    const a = await busy.g.ask(q({ task: "photo", patient: true, patientMs: 30_000 }));
    expect(a.model).toBe("gemini-3.6-flash");
  });
  it("a model to avoid is not waited for when it is the only strong one left", async () => {
    const { w, g } = world((m) => (m === "gemini-3.8-flash" ? perDay : ok()));
    const a = await g.ask(q({ task: "photo", patient: true, avoid: ["gemini-3.6-flash"] }));
    expect(a.model).toBe("gemini-3.5-flash-lite");
    expect(w.sent).toHaveLength(2);
  });
  it("a chosen model goes first; alone it stops the job with the hour it comes back", async () => {
    const lite = world(() => ok());
    expect((await lite.g.ask(q({ model: "gemini-3.1-flash-lite" }))).model).toBe(
      "gemini-3.1-flash-lite",
    );
    expect(lite.w.now).toBe(NOON);
    const day = world((m) => (m === "gemini-3.6-flash" ? perDay : ok()));
    expect((await day.g.ask(q({ model: "gemini-3.6-flash" }))).model).toBe("gemini-3.8-flash");
    const alone = { model: "gemini-3.6-flash", only: true } as const;
    await expect(day.g.ask(q(alone))).rejects.toThrow(/hết lượt.*15:00/);
    // and nothing is sent when it is known to be refused
    expect(models(day.w)).toEqual(["3.6-flash", "3.8-flash"]);
  });
  it("sorting and checking spare 3.8 Flash", async () => {
    const { w, g } = world(() => ok());
    await g.ask(q({ task: "sort" }));
    await g.ask(q({ task: "check" }));
    expect(models(w)).toEqual(["3.5-flash-lite", "3.6-flash"]);
  });
  it("a lost connection is tried again, a wrong key is not", async () => {
    const { w, g } = world((_, n) => (n === 1 ? "lost" : ok()));
    await g.ask(q());
    expect(w.sent).toHaveLength(2);
    const bad = world(() => ({
      status: 400,
      body: { error: { message: "x", details: [{ reason: "API_KEY_INVALID" }] } },
    }));
    await expect(bad.g.ask(q())).rejects.toThrow(/khóa Gemini không đúng/);
    expect(bad.w.sent).toHaveLength(1);
  });
  it("a model that is gone or answers nothing gives way to the next", async () => {
    const { w, g } = world((m) =>
      m === "gemini-3.8-flash"
        ? { status: 404, body: {} }
        : m === "gemini-3.6-flash"
          ? { status: 200, body: { candidates: [{ finishReason: "SAFETY" }] } }
          : ok(),
    );
    expect((await g.ask(q())).model).toBe("gemini-3.5-flash-lite");
    expect(w.sent).toHaveLength(3);
  });
  it("stops while it waits", async () => {
    let stopped = false;
    const { g } = world(() => ok());
    await g.ask(q());
    stopped = true;
    await expect(g.ask(q({ stopped: () => stopped }))).rejects.toThrow(/dừng/);
  });
  it("spare keys: the same model on the next key first, a refused key is passed over", async () => {
    const seen: string[] = [];
    const { w, tools } = world(() => ok());
    const g = freeGemini("A", {
      ...tools,
      spare: () => ["B", "A", "C"],
      fetch: async (url, init) => {
        const key = new Headers(init.headers).get("x-goog-api-key")!;
        seen.push(`${key} ${/gemini-([\d.]+)/.exec(url)![1]}`);
        const r = key === "A" ? perDay : key === "B" ? { status: 403, body: {} } : ok();
        return new Response(JSON.stringify(r.body), { status: r.status });
      },
    });
    const told: string[] = [];
    await g.ask(q({ task: "photo", onStatus: (t) => told.push(t) }));
    expect(seen).toEqual(["A 3.6", "B 3.6", "C 3.6"]);
    expect(told.at(-1)).toContain("khóa dự phòng 2");
    // remembered: not asked again today
    await g.ask(q({ task: "photo" }));
    expect(seen.at(-1)).toBe("C 3.6");
    expect(seen).toHaveLength(4);
    expect(w.store).not.toMatch(/"[ABC]"/);
  });
  it("counts written before there were spare keys still hold", async () => {
    const { w, tools, g } = world(() => ok());
    await g.ask(q());
    const now = JSON.parse(w.store!) as { day: string; keys: Record<string, unknown> };
    const [key, models] = Object.entries(now.keys)[0]!;
    w.store = JSON.stringify({ day: now.day, key, models });
    expect(freeGemini("AIza-test", tools).usage()[0]!.used).toBe(1);
  });
  it("tells what is left, by key, with what the web sent, 0 once refused, whole again next day", async () => {
    const { w, tools, g } = world((m) => (m.includes("3.8") ? perDay : ok()));
    await g.ask(q({ task: "solve" }));
    const at = (also: string | null, now = w.now) =>
      Object.fromEntries(
        leftToday(["AIza-test", "B"], also, tools.read, now).map((m) => [m.name, m.each]),
      );
    expect(at(null)).toMatchObject({ "3.8 Flash": [0, 20], "3.6 Flash": [19, 20] });
    // the same book kept by the web: counted together
    expect(at(w.store)["3.6 Flash"]).toEqual([18, 20]);
    expect(at("not json")["3.6 Flash"]).toEqual([19, 20]);
    expect(at(w.store, w.now + 86_400_000)["3.8 Flash"]).toEqual([20, 20]);
  });
});
