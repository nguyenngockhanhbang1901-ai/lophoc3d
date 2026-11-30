import { describe, expect, it } from "vitest";
import { clock, raceMode, standings, toLane, type RaceAttempt } from "./exam-race";

const at = (h: number, m: number, s = 0) =>
  new Date(Date.UTC(2026, 10, 30, h - 7, m, s)).toISOString();
const att = (p: Partial<RaceAttempt> & { studentId: string }): RaceAttempt => ({
  fullName: p.studentId,
  status: "in_progress",
  startedAt: at(8, 0),
  done: 0,
  reachedAt: null,
  completedAllAt: null,
  finishedAt: null,
  total: 10,
  correct: null,
  ...p,
});

describe("live ranking", () => {
  it("times each student from their own start", () => {
    // hs1 starts 8:00 and finishes câu 1 at 8:02; hs2 starts 8:02 and finishes câu 1 at 8:03
    const hs1 = toLane(att({ studentId: "hs1", done: 1, reachedAt: at(8, 2) }));
    const hs2 = toLane(
      att({ studentId: "hs2", startedAt: at(8, 2), done: 1, reachedAt: at(8, 3) }),
    );
    expect(hs1.pace).toBe(120_000);
    expect(hs2.pace).toBe(60_000);
    expect(standings([hs1, hs2], "live").map((l) => l.studentId)).toEqual(["hs2", "hs1"]);
  });

  it("puts students further along first, then the quicker ones; not started last", () => {
    const lanes = [
      toLane(att({ studentId: "a", done: 2, reachedAt: at(8, 9) })),
      toLane(att({ studentId: "b", done: 3, reachedAt: at(8, 10) })),
      toLane(att({ studentId: "c", done: 2, reachedAt: at(8, 5) })),
      toLane(att({ studentId: "d" })),
    ];
    expect(standings(lanes, "live").map((l) => l.studentId)).toEqual(["b", "c", "a", "d"]);
  });

  it("ranks by correct answers then own working time at the end, and keeps a top 15", () => {
    const done = (id: string, correct: number, start: string, end: string) =>
      toLane(
        att({
          studentId: id,
          status: "submitted",
          startedAt: start,
          done: 10,
          completedAllAt: end,
          finishedAt: end,
          correct,
        }),
      );
    const lanes = [
      done("x", 8, at(8, 0), at(8, 20)),
      done("y", 9, at(8, 5), at(8, 40)),
      done("z", 8, at(8, 10), at(8, 25)),
    ];
    expect(standings(lanes, "final").map((l) => l.studentId)).toEqual(["y", "z", "x"]);
    const many = Array.from({ length: 20 }, (_, i) => done(`s${i}`, i % 10, at(8, 0), at(8, 30)));
    expect(standings(many, "final")).toHaveLength(15);
  });

  it("switches to the final order only when everyone has handed in or the time is up", () => {
    const sub = toLane(
      att({ studentId: "a", status: "submitted", done: 10, finishedAt: at(8, 9), correct: 5 }),
    );
    const working = toLane(att({ studentId: "b", done: 3, reachedAt: at(8, 4) }));
    expect(raceMode([sub, working], 2, false)).toBe("live");
    expect(raceMode([sub], 2, false)).toBe("live");
    expect(raceMode([sub], 2, true)).toBe("final");
    expect(raceMode([sub, { ...sub, studentId: "c" }], 2, false)).toBe("final");
  });

  it("formats clocks", () => {
    expect(clock(65_000)).toBe("1:05");
    expect(clock(3_725_000)).toBe("1:02:05");
  });
});
