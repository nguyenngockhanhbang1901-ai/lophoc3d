import { describe, expect, it } from "vitest";
import { penaltyCounts, penaltyDue, penaltyWhy, planPenalty, type PenaltyRow } from "./penalty";

const A = "a1a1a1a1-0000-4000-8000-000000000000";
const B = "b2b2b2b2-0000-4000-8000-000000000000";
const C = "c3c3c3c3-0000-4000-8000-000000000000";
const E = "e5e5e5e5-0000-4000-8000-000000000000";

describe("penaltyWhy", () => {
  it("under half is low, nothing is none, half or more is fine", () => {
    expect(penaltyWhy({ done: 0, total: 10 })).toBe("none");
    expect(penaltyWhy({ done: 4, total: 10 })).toBe("low");
    expect(penaltyWhy({ done: 2, total: 5 })).toBe("low");
    expect(penaltyWhy({ done: 5, total: 10 })).toBeNull();
    expect(penaltyWhy({ done: 3, total: 5 })).toBeNull();
  });
  it("nothing to do never loses points (Sửa bài: no exam, all right)", () => {
    expect(penaltyWhy({ done: 0, total: 0 })).toBeNull();
    expect(penaltyWhy({ done: 0, total: 3, nothing: "no_exam" })).toBeNull();
  });
});

describe("planPenalty", () => {
  const work = [
    { studentId: A, fullName: "Lê An", done: 0, total: 6 },
    { studentId: B, fullName: "Trần Bình", done: 2, total: 6 },
    { studentId: C, fullName: "Võ Chi", done: 3, total: 6 },
  ];
  it("takes under half off at once and leaves nothing at all for the teacher", () => {
    const p = planPenalty(work);
    expect(p.add).toEqual([B]);
    expect(p.rows[B]).toMatchObject({ status: "done", why: "low", auto: true });
    expect(p.rows[A]).toMatchObject({ status: "ask", why: "none" });
    expect(p.rows[C]).toBeUndefined();
    expect(p.remove).toEqual([]);
  });
  it("asks about everyone when the class has no gradebook", () => {
    const p = planPenalty(work, {}, false);
    expect(p.add).toEqual([]);
    expect(p.rows[B]?.status).toBe("ask");
  });
  it("closing again keeps the teacher's word and gives back points of work done since", () => {
    const row = (r: Partial<PenaltyRow>): PenaltyRow => ({
      name: "",
      done: 0,
      total: 6,
      why: "none",
      status: "ask",
      eventId: null,
      auto: false,
      ...r,
    });
    const ev = "f0f0f0f0-0000-4000-8000-000000000000";
    const ev2 = "f1f1f1f1-0000-4000-8000-000000000000";
    const before = {
      [A]: row({ status: "no" }),
      [B]: row({ status: "done", eventId: ev, why: "low", done: 2, auto: true }),
      [E]: row({ status: "done", eventId: ev2 }),
    };
    const p = planPenalty(
      [
        { studentId: A, fullName: "Lê An", done: 1, total: 6 },
        { studentId: B, fullName: "Trần Bình", done: 5, total: 6 },
      ],
      before,
    );
    expect(p.rows[A]).toMatchObject({ status: "no", why: "low", done: 1 });
    expect(p.rows[B]).toBeUndefined();
    expect(p.add).toEqual([]);
    expect(p.remove).toEqual([
      { studentId: B, eventId: ev },
      { studentId: E, eventId: ev2 },
    ]);
  });
});

describe("penaltyDue", () => {
  const now = Date.parse("2026-12-28T10:00:00Z");
  it("only once closed, once for each closing time", () => {
    expect(penaltyDue("2026-12-28T11:00:00Z", null, now)).toBe(false);
    expect(penaltyDue("2026-12-28T09:00:00Z", null, now)).toBe(true);
    expect(penaltyDue("2026-12-28T09:00:00Z", { closesAt: "2026-12-28T09:00:00Z" }, now)).toBe(
      false,
    );
    expect(penaltyDue("2026-12-28T09:30:00Z", { closesAt: "2026-12-28T09:00:00Z" }, now)).toBe(
      true,
    );
  });
});

it("penaltyCounts", () => {
  expect(penaltyCounts(null)).toEqual({ done: 0, ask: 0, no: 0 });
});
