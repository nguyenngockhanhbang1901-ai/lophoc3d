import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000000";
const HW = "dddddddd-0000-4000-8000-000000000000";
const CLASS = "cccccccc-0000-4000-8000-000000000000";
const BOOK = "bbbbbbbb-0000-4000-8000-000000000000";
const A = "a1a1a1a1-0000-4000-8000-000000000000";
const B = "b2b2b2b2-0000-4000-8000-000000000000";
const C = "c3c3c3c3-0000-4000-8000-000000000000";

let db: FakeDb;
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
const kept = new Map<string, unknown>();
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async (p: string) => structuredClone(kept.get(p) ?? null),
  writeKept: async (p: string, v: unknown) => void kept.set(p, structuredClone(v)),
  dropKept: async (l: string[]) => l.forEach((p) => kept.delete(p)),
  namesKept: async (f: string) =>
    [...kept.keys()].filter((k) => k.startsWith(`${f}/`)).map((k) => k.slice(f.length + 1)),
  readMany: async (f: string, ids: string[]) =>
    new Map(
      ids.flatMap((id) => (kept.has(`${f}/${id}.json`) ? [[id, kept.get(`${f}/${id}.json`)]] : [])),
    ),
  claim: async (p: string, until: number, now: number) => {
    const held = kept.get(p) as { until: number } | undefined;
    if (held && held.until > now) return false;
    kept.set(p, { until });
    return true;
  },
}));
let work: {
  studentId: string;
  fullName: string;
  done: number;
  total: number;
  nothing?: string;
}[];
vi.mock("./homework.server", () => ({
  homeworkResults: async () => ({ homework: {}, rows: work }),
}));
const refreshed: string[][] = [];
vi.mock("@/lib/gradebook/subscores.server", () => ({
  refreshBookById: async (_: string, ids: string[]) => void refreshed.push(ids),
}));
const m = await import("./penalty.server");

const closes = "2026-12-27T16:00:00.000Z";
const now = Date.parse("2026-12-28T01:00:00Z");
const events = () => db.rows("hr_behavior_events");

beforeEach(() => {
  db = new FakeDb();
  kept.clear();
  refreshed.length = 0;
  db.rows("hw_assignments").push({
    id: HW,
    owner_id: OWNER,
    class_id: CLASS,
    title: "BTVN Bài 11",
    closes_at: closes,
  });
  db.rows("gb_books").push({
    id: BOOK,
    owner_id: OWNER,
    class_id: CLASS,
    subject: "Toán",
    updated_at: "2026-12-20T00:00:00Z",
  });
  work = [
    { studentId: A, fullName: "Lê An", done: 0, total: 6 },
    { studentId: B, fullName: "Trần Bình", done: 2, total: 6 },
    { studentId: C, fullName: "Võ Chi", done: 6, total: 6 },
  ];
});

describe("penalty.server", () => {
  it("does nothing for homework that is not ticked", async () => {
    expect(await m.penaltyTick(now)).toBe(0);
    expect(events()).toHaveLength(0);
  });

  it("lists everyone under half once it closed and takes nothing off by itself", async () => {
    await m.setPenaltyPick(OWNER, HW, true);
    expect(await m.penaltyTick(now)).toBe(1);
    expect(events()).toHaveLength(0);
    const state = await m.readPenalty(OWNER, HW);
    expect(state?.rows[A]).toMatchObject({ status: "ask", why: "none" });
    expect(state?.rows[B]).toMatchObject({ status: "ask", why: "low" });
    expect(state?.rows[C]).toBeUndefined();
    expect(state?.day).toBe("2026-12-27");
    // the clock again: the list is made once
    expect(await m.penaltyTick(now + 120_000)).toBe(0);
  });

  it("a yes writes the record on the day it closed, in the class's gradebook", async () => {
    await m.setPenaltyPick(OWNER, HW, true);
    await m.workOutPenalty(OWNER, HW, now);
    await m.decidePenalty(OWNER, HW, [B], true, now);
    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({
      student_id: B,
      kind: "khong_lam_bai",
      subject: "Toán",
      day: "2026-12-27",
      class_id: CLASS,
    });
    expect(String(events()[0]!["note"])).toContain("làm 2/6 câu");
    expect(refreshed).toEqual([[B]]);
  });

  it("the teacher's yes takes points off, their no gives them back", async () => {
    await m.setPenaltyPick(OWNER, HW, true);
    await m.workOutPenalty(OWNER, HW, now);
    let s = await m.decidePenalty(OWNER, HW, [A, B], true, now);
    expect(s.rows[A]?.status).toBe("done");
    expect(
      events()
        .map((e) => e["student_id"])
        .sort(),
    ).toEqual([A, B].sort());
    s = await m.decidePenalty(OWNER, HW, [B], false, now);
    expect(s.rows[B]).toMatchObject({ status: "no", eventId: null });
    expect(events().map((e) => e["student_id"])).toEqual([A]);
  });

  it("without a gradebook it waits, and says so on a yes", async () => {
    db.rows("gb_books").length = 0;
    await m.setPenaltyPick(OWNER, HW, true);
    const s = await m.workOutPenalty(OWNER, HW, now);
    expect(s?.subject).toBeNull();
    expect(s?.rows[B]?.status).toBe("ask");
    await expect(m.decidePenalty(OWNER, HW, [B], true, now)).rejects.toThrow(/sổ điểm/);
    expect(events()).toHaveLength(0);
  });

  it("opened again and closed later: work done since gives the points back", async () => {
    await m.setPenaltyPick(OWNER, HW, true);
    await m.workOutPenalty(OWNER, HW, now);
    await m.decidePenalty(OWNER, HW, [B], true, now);
    expect(events()).toHaveLength(1);
    db.rows("hw_assignments")[0]!["closes_at"] = "2026-12-28T00:30:00.000Z";
    work = work.map((w) => (w.studentId === B ? { ...w, done: 4 } : w));
    await m.workOutPenalty(OWNER, HW, now);
    expect(events()).toHaveLength(0);
    expect((await m.readPenalty(OWNER, HW))?.rows[B]).toBeUndefined();
  });

  it("Sửa bài: a student with no exam paper is listed; an older list is made again", async () => {
    await m.setPenaltyPick(OWNER, HW, true);
    work = [
      { studentId: A, fullName: "Lê An", done: 0, total: 0, nothing: "no_exam" },
      { studentId: C, fullName: "Võ Chi", done: 0, total: 0, nothing: "all_right" },
    ];
    // a list made before 28/12 (rules 1) without the student who had no exam paper
    kept.set(`${OWNER}/hw-penalty/${HW}.json`, {
      closesAt: closes,
      checkedAt: closes,
      day: "2026-12-27",
      subject: "Toán",
      rows: {},
    });
    expect(await m.penaltyTick(now)).toBe(1);
    const s = await m.readPenalty(OWNER, HW);
    expect(s?.v).toBe(2);
    expect(s?.rows[A]).toMatchObject({ status: "ask", why: "none", total: 0 });
    expect(s?.rows[C]).toBeUndefined();
    await m.decidePenalty(OWNER, HW, [A], true, now);
    expect(String(events()[0]!["note"])).toContain("không có bài làm");
  });

  it("the overview makes due lists and reads them all", async () => {
    await m.setPenaltyPick(OWNER, HW, true);
    const o = await m.penaltyOverview(OWNER, now);
    expect(o.picked).toEqual([HW]);
    expect(Object.keys(o.lists)).toEqual([HW]);
  });
});
