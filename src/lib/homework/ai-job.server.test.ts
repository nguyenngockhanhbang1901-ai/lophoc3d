import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { AiData } from "./ai-mark";
import { applyPatch, EMPTY, type Patch } from "./ai-mark";
import { NOTHING_SAID } from "./ai-review";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000000";
const HW = "dddddddd-0000-4000-8000-000000000000";
const S = ["c1c1c1c1-0000-4000-8000-000000000000", "c2c2c2c2-0000-4000-8000-000000000000"];
let db: FakeDb;
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db, passwordKey: () => "server" }));
const kept = new Map<string, unknown>();
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async (p: string) => structuredClone(kept.get(p) ?? null),
  writeKept: async (p: string, v: unknown) => void kept.set(p, structuredClone(v)),
  dropKept: async (l: string[]) => l.forEach((p) => kept.delete(p)),
  claim: async (p: string, until: number, now: number) => {
    const held = kept.get(p) as { until: number } | undefined;
    if (held && held.until > now) return false;
    kept.set(p, { until });
    return true;
  },
}));
let data: AiData;
const patches: unknown[] = [];
vi.mock("./homework.server", () => ({
  homeworkForAi: async () => data,
  saveAiPatch: async (_: string, __: string, p: unknown) => void patches.push(p),
}));
const m = await import("./ai-job.server");
const k = await import("@/lib/ai/keys.server");

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
let gemini: () => Response;
const verdicts = (n: number) =>
  Response.json({
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify({
                cau: Array.from({ length: n }, (_, i) => ({
                  so: i + 1,
                  muc: "sai",
                  doc: "x=1",
                  ly_do: "Sai dấu",
                })),
              }),
            },
          ],
        },
      },
    ],
  });

beforeEach(async () => {
  db = new FakeDb();
  kept.clear();
  patches.length = 0;
  db.rows("hw_assignments").push({
    id: HW,
    owner_id: OWNER,
    closes_at: new Date(Date.now() + 1000).toISOString(),
  });
  const item = { questionId: "q", ref: "q", share: null, answered: true };
  data = {
    title: "",
    className: "",
    closesAt: "",
    closed: true,
    questions: { q: { label: "Câu 1", text: "", key: "2", solution: "", image: null } },
    students: S.map((id) => ({ id, name: "", teacherScore: null, items: [item] })),
    photos: S.map((id, i) => ({
      id: `p${i}`,
      studentId: id,
      questionId: "q",
      url: `https://x/${i}`,
      at: "t",
    })),
    record: EMPTY,
    say: NOTHING_SAID,
  };
  gemini = () => verdicts(2);
  vi.stubGlobal("fetch", async (url: string) =>
    url.startsWith("https://x/") ? new Response(jpeg) : gemini(),
  );
  await k.writeAiKeys(OWNER, ["AIzaSECRET", "AIzaSPARE"]);
  await m.setAuto(OWNER, HW, true);
});
const state = async () => (await m.autoState(OWNER, HW, null)).auto;
const later = () => Date.now() + 5000;

describe("marking on the web", () => {
  it("keeps the key unreadable, starts only after closing, writes what it finds, then rests", async () => {
    expect(JSON.stringify([...kept])).not.toMatch(/AIzaSECRET|AIzaSPARE/);
    expect(await m.tick()).toBe("ok");
    expect(patches).toHaveLength(0);
    expect(await m.tick(later)).toMatch(/^da-cham/);
    expect(JSON.stringify(patches)).toContain('"verdict":"wrong"');
    expect(await state()).toMatchObject({
      auto: true,
      alive: true,
      job: { state: "done", done: 2, total: 2, review: 2 },
    });
    expect([...kept.keys()].some((k) => k.endsWith("hw-lease.json"))).toBe(false);
    expect(await m.tick(later)).toBe("ok");
  });
  it("a call cut off in the middle of a request: the next asks for less and begins no second one", async () => {
    data.photos = [...data.photos, ...data.photos.map((p) => ({ ...p, id: `${p.id}b` }))];
    const sent: number[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.startsWith("https://x/")) return new Response(jpeg);
      sent.push(String(init!.body).split("inlineData").length - 1);
      return verdicts(String(init!.body).split("bài làm ở hình").length - 1);
    });
    const at = Date.now();
    const cut = () =>
      kept.set(`${OWNER}/hw-lease.json`, {
        until: at - 1,
        start: at - 60_000,
        beat: at - 30_000,
        asking: true,
      });
    // cut off once before already: the third cut-off keeps calls short
    kept.set(`${OWNER}/hw-pace.json`, { ms: null, size: 8, quick: false, cuts: 1, at });
    cut();
    await m.tick(later);
    // 8 photos → 4: both students still fit
    expect(sent[0]).toBe(4);
    cut();
    kept.delete(`${OWNER}/hw-jobs.json`);
    let t = Date.now() + 10_000;
    // every look at the clock is ten seconds later: time for one request only
    expect(await m.tick(() => (t += 10_000))).toMatch(/^da-cham/);
    expect(sent.slice(1)).toEqual([2]);
    expect((await state()).job).toMatchObject({ state: "running", done: 1, total: 2 });
    expect(kept.has(`${OWNER}/hw-lease.json`)).toBe(false);
  });
  it("one call cut off (a new version published) does not shorten the calls after it", async () => {
    data.photos = [...data.photos, ...data.photos.map((p) => ({ ...p, id: `${p.id}b` }))];
    const sent: number[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.startsWith("https://x/")) return new Response(jpeg);
      sent.push(String(init!.body).split("inlineData").length - 1);
      return verdicts(String(init!.body).split("bài làm ở hình").length - 1);
    });
    const at = Date.now();
    kept.set(`${OWNER}/hw-lease.json`, {
      until: at - 1,
      start: at - 60_000,
      beat: at - 30_000,
      asking: true,
    });
    kept.set(`${OWNER}/hw-pace.json`, { ms: null, size: 4, quick: false, cuts: 0, at });
    let t = Date.now() + 10_000;
    expect(await m.tick(() => (t += 1000))).toMatch(/^da-cham/);
    // 4 photos → 2 a request, but not one request only: both students in the same call
    expect(sent).toEqual([2, 2]);
    expect((await state()).job).toMatchObject({ state: "done", done: 2, total: 2 });
  });
  it("tells which other homework the web is marking while this one waits", async () => {
    const OTHER = "eeeeeeee-0000-4000-8000-000000000000";
    const CLASS = "ffffffff-0000-4000-8000-000000000000";
    db.rows("hw_assignments").push({
      id: OTHER,
      owner_id: OWNER,
      title: "Bài khác",
      class_id: CLASS,
    });
    db.rows("exam_classes").push({ id: CLASS, name: "11A1" });
    const at = new Date().toISOString();
    kept.set(`${OWNER}/hw-jobs.json`, {
      [OTHER]: {
        state: "running",
        end: at,
        at,
        text: "Đang chấm trên web",
        done: 3,
        total: 10,
        review: 0,
        finished: null,
        hold: null,
      },
    });
    expect((await state()).busy).toEqual({
      title: "Bài khác",
      className: "11A1",
      done: 3,
      total: 10,
    });
  });
  it("only a ticked homework is marked by itself", async () => {
    await m.setAuto(OWNER, HW, false);
    expect(await m.autoPicks(OWNER)).toEqual([]);
    expect(await m.tick(later)).toBe("ok");
    expect(patches).toHaveLength(0);
    expect((await state()).auto).toBe(false);
  });
  it("a homework already marked is not gone over again", async () => {
    let asked = 0;
    gemini = () => {
      asked++;
      return verdicts(2);
    };
    expect(await m.tick(later)).toMatch(/^da-cham/);
    expect(asked).toBe(1);
    data.record = (patches as Patch[]).reduce<typeof EMPTY>((r, p) => applyPatch(r, p), EMPTY);
    // asked for again (or opened again) with everything judged: done at once, nothing sent
    const asks = { now: { [HW]: new Date(Date.now() + 10_000).toISOString() }, stop: {}, redo: {} };
    kept.set(`${OWNER}/hw-asks.json`, asks);
    expect(await m.tick(() => Date.now() + 20_000)).toMatch(/^da-cham/);
    expect(asked).toBe(1);
    expect((await state()).job).toMatchObject({ state: "done", text: "Đã chấm xong" });
  });
  it("questions the AI gave nothing for are tried again later, then left to the teacher", async () => {
    gemini = () => verdicts(0);
    let t = Date.now() + 5000;
    // every look at the clock is 3 s later: the wait between two requests passes quickly
    const at = () => (t += 3000);
    expect(await m.tick(at)).toMatch(/^da-cham/);
    expect((await state()).job).toMatchObject({ state: "waiting", stuck: 1, done: 0, total: 2 });
    // held: nothing until the retry time
    expect(await m.tick(at)).toBe("ok");
    for (const n of [2, 3]) {
      t += 21 * 60_000;
      expect(await m.tick(at)).toMatch(/^da-cham/);
      expect((await state()).job).toMatchObject({ stuck: n });
    }
    expect((await state()).job).toMatchObject({ state: "done", done: 0, total: 2 });
    expect((await state()).job!.text).toContain("chấm tay");
    t += 60 * 60_000;
    expect(await m.tick(at)).toBe("ok");
  }, 60_000);
  it("one at a time", async () => {
    kept.set(`${OWNER}/hw-lease.json`, { until: Date.now() + 60_000 });
    expect(await m.tick(later)).toBe("dang-cham");
    expect(patches).toHaveLength(0);
  });
  it("a refused key is told and not tried again and again", async () => {
    gemini = () =>
      Response.json(
        { error: { status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } },
        { status: 400 },
      );
    await m.tick(later);
    expect((await state()).job).toMatchObject({ state: "error" });
    expect((await state()).job!.text).toContain("khóa Gemini không đúng");
    expect(await m.tick(later)).toBe("ok");
  });
  it("goes on with the spare key when the first has nothing left", async () => {
    const used: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.startsWith("https://x/")) return new Response(jpeg);
      const key = new Headers(init!.headers).get("x-goog-api-key")!;
      used.push(key);
      return key === "AIzaSPARE"
        ? verdicts(2)
        : Response.json(
            { error: { details: [{ violations: [{ quotaId: "RequestsPerDay" }] }] } },
            { status: 429 },
          );
    });
    await m.tick(later);
    expect(used).toEqual(["AIzaSECRET", "AIzaSPARE"]);
    expect((await state()).job).toMatchObject({ state: "done", done: 2 });
  });
  it("keys kept by the first version go on, and move when new ones are saved", async () => {
    const secret = (kept.get(`${OWNER}/ai-keys.json`) as { secret: string }).secret;
    kept.delete(`${OWNER}/ai-keys.json`);
    kept.set(`${OWNER}/hw-auto.json`, { auto: true, since: "2026-01-01", secret });
    expect(await k.readAiKeys(OWNER)).toEqual(["AIzaSECRET", "AIzaSPARE"]);
    await k.writeAiKeys(OWNER, ["AIzaNEW", " AIzaNEW ", ""]);
    expect(await k.readAiKeys(OWNER)).toEqual(["AIzaNEW"]);
    expect(kept.get(`${OWNER}/hw-auto.json`)).toEqual({
      auto: true,
      since: "2026-01-01",
      secret: null,
    });
    expect(await k.keyOwners()).toEqual([OWNER]);
  });
  it("removing the last key also turns it off, and nothing is done any more", async () => {
    await k.writeAiKeys(OWNER, []);
    expect(await state()).toMatchObject({ auto: false, key: false });
    expect(await m.tick(later)).toBe("ok");
    expect(patches).toHaveLength(0);
  });
});
