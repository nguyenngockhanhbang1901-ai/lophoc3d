import { describe, expect, it } from "vitest";
import { applyPatch, EMPTY, openTasks, reportOf, type AiData, type Judged } from "./ai-mark";
import { isDue, nextDue, NO_ASKS, type Job } from "./ai-job";
import { applySay, decided, markOld, NOTHING_SAID, readyOf, withSay } from "./ai-review";

const A = "a0000000-0000-4000-8000-000000000000";
const B = "b0000000-0000-4000-8000-000000000000";
const item = { questionId: "q", ref: "q", share: null, answered: true };
const data = (): AiData => ({
  title: "",
  className: "",
  closesAt: "",
  closed: true,
  questions: { q: { label: "Câu 1", text: "", key: "2", solution: "", image: null } },
  students: [
    { id: A, name: "An", teacherScore: null, items: [item] },
    { id: B, name: "Bình", teacherScore: 7, items: [item] },
  ],
  photos: [
    { id: "p1", studentId: A, questionId: "q", url: "", at: "2026-12-01T00:00:00Z" },
    { id: "p2", studentId: B, questionId: "q", url: "", at: "2026-12-01T01:00:00Z" },
  ],
  record: EMPTY,
});
const j = (from: string, verdict: Judged["verdict"]): Judged => ({
  verdict,
  share: verdict === "right" ? 1 : 0,
  read: "x",
  result: "",
  note: verdict === "right" ? "" : "Sai dấu",
  unclear: "",
  from,
  by: "gemini-3.6-flash",
});
const twin = { a: "p1", b: "p2", how: "file" as const, like: 1, seen: null, fine: false };

describe("the teacher's word", () => {
  it("is not undone by an AI that goes on writing", () => {
    const d = data();
    const say = applySay(NOTHING_SAID, { twins: { "p1 p2": "fine" } });
    // the same pair written again by a run that began before
    const r = applyPatch(applyPatch(EMPTY, { twins: [twin] }), { twins: [twin] });
    expect(reportOf(d, r).twins).toHaveLength(1);
    expect(reportOf(d, withSay(d, r, say)).twins).toHaveLength(0);
    expect(reportOf(d, withSay(d, r, say)).settled).toHaveLength(1);
  });
  it("settles a wrong one, stays when the answer changes, and is asked again for a new photo", () => {
    const d = data();
    const [a, b] = openTasks(d, EMPTY);
    const r = applyPatch(EMPTY, {
      judged: { [A]: { q: j(a!.from, "wrong") }, [B]: { q: j(b!.from, "right") } },
    });
    expect(reportOf(d, r).review).toBe(1);
    expect(readyOf(d, r, reportOf(d, r), "score", null).send.map((l) => l.id)).toEqual([B]);
    const say = applySay(
      NOTHING_SAID,
      decided(d, r, A, "q", { verdict: "partly", share: 0.5, note: "Thiếu điều kiện" }),
    );
    const v = withSay(d, r, say);
    expect(reportOf(d, v)).toMatchObject({ review: 0, lines: [{ suggested: 5 }, {}] });
    const other = applySay(say, {
      answers: { q: { answer: "3", solution: "", by: "teacher", sure: true, note: "" } },
    });
    expect(openTasks(d, withSay(d, r, other)).map((t) => t.studentId)).toEqual([B]);
    d.photos.push({ id: "p3", studentId: A, questionId: "q", url: "", at: "2026-12-02T00:00:00Z" });
    expect(openTasks(d, withSay(d, r, say)).map((t) => t.studentId)).toEqual([A]);
  });
  it("only photos sent since are looked at after giving back", () => {
    const back = {
      at: "2026-12-01T12:00:00Z",
      mode: "tell" as const,
      score: null,
      until: null,
      q: { q: { verdict: "wrong" as const, note: "" } },
    };
    const p = data().photos;
    expect(markOld(p, { [A]: back }).some((x) => x.old)).toBe(false);
    const more = [...p, { ...p[0]!, id: "p3", at: "2026-12-02T00:00:00Z" }];
    expect(markOld(more, { [A]: back }).map((x) => !!x.old)).toEqual([true, false, false]);
  });
});

describe("when the web marks by itself", () => {
  const hw = { id: A, closesAt: "2026-12-10T10:00:00.000Z" };
  const t = (s: string) => new Date(s).getTime();
  const on = { on: true, since: "2026-12-01T00:00:00.000Z" };
  const job = (over: Partial<Job>): Job => ({
    state: "done",
    end: hw.closesAt,
    at: "2026-12-10T10:20:00.000Z",
    text: "",
    done: 0,
    total: 0,
    review: 0,
    finished: "2026-12-10T10:20:00.000Z",
    hold: null,
    ...over,
  });
  it("after closing, once, and again when it was open again", () => {
    expect(isDue(hw, undefined, NO_ASKS, on, t("2026-12-10T09:59:00Z"))).toBe(false);
    const after = t("2026-12-10T11:00:00Z");
    expect(isDue(hw, undefined, NO_ASKS, on, after)).toBe(true);
    expect(isDue(hw, undefined, NO_ASKS, { ...on, on: false }, after)).toBe(false);
    expect(isDue(hw, undefined, NO_ASKS, { on: true, since: "2026-12-11T00:00:00Z" }, after)).toBe(
      false,
    );
    expect(isDue(hw, job({}), NO_ASKS, on, after)).toBe(false);
    const redo = { ...NO_ASKS, redo: { [A]: "2026-12-12T00:00:00.000Z" } };
    expect(isDue(hw, job({}), redo, on, after)).toBe(false);
    expect(isDue(hw, job({}), redo, on, t("2026-12-12T00:01:00Z"))).toBe(true);
  });
  it("waits when the day's requests are used up, goes when asked, stops when told", () => {
    const held = job({ state: "waiting", finished: null, hold: "2026-12-11T08:00:00.000Z" });
    expect(isDue(hw, held, NO_ASKS, on, t("2026-12-10T12:00:00Z"))).toBe(false);
    expect(isDue(hw, held, NO_ASKS, on, t("2026-12-11T08:01:00Z"))).toBe(true);
    const now = { ...NO_ASKS, now: { [A]: "2026-12-10T12:00:00.000Z" } };
    expect(isDue(hw, held, now, on, t("2026-12-10T12:01:00Z"))).toBe(true);
    const stop = { ...now, stop: { [A]: "2026-12-10T12:05:00.000Z" } };
    expect(isDue(hw, held, stop, on, t("2026-12-11T09:00:00Z"))).toBe(false);
  });
  it("two homework asked for together both go on: the one worked on least lately first", () => {
    const two = [
      { id: A, closesAt: "2026-12-10T10:00:00.000Z" },
      { id: B, closesAt: "2026-12-10T10:00:00.000Z" },
    ];
    const asks = {
      ...NO_ASKS,
      now: { [A]: "2026-12-10T11:00:00.000Z", [B]: "2026-12-10T11:00:00.000Z" },
    };
    const busy = job({ state: "running", finished: null, at: "2026-12-10T11:30:00.000Z" });
    const at = t("2026-12-10T11:31:00Z");
    expect(nextDue(two, {}, asks, () => on, at)?.id).toBe(A);
    expect(nextDue(two, { [A]: busy }, asks, () => on, at)?.id).toBe(B);
    const later = { ...busy, at: "2026-12-10T11:31:00.000Z" };
    expect(nextDue(two, { [A]: busy, [B]: later }, asks, () => on, at)?.id).toBe(A);
  });
  it("by itself only the homework that is ticked", () => {
    const two = [
      { id: A, closesAt: "2026-12-10T10:00:00.000Z" },
      { id: B, closesAt: "2026-12-10T10:00:00.000Z" },
    ];
    const picked = (id: string) => ({ on: id === B, since: "" });
    expect(nextDue(two, {}, NO_ASKS, picked, t("2026-12-10T11:00:00Z"))?.id).toBe(B);
    expect(
      nextDue(two, {}, NO_ASKS, () => ({ on: false, since: "" }), t("2026-12-10T11:00:00Z")),
    ).toBe(null);
  });
});
