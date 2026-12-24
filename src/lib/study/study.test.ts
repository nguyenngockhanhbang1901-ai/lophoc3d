import katex from "katex";
import { describe, expect, it } from "vitest";
import { CARDS, CHAPTERS } from "./cards";
import {
  badges,
  countOne,
  dueCards,
  emptyStudy,
  goalMet,
  mondayOf,
  reviewCard,
  setGoal,
  weekCount,
} from "./study";

const THU = "2026-12-24";

describe("the cards", () => {
  it("have their own ids, a chapter and formulas that can be typeset", () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    for (const c of CARDS) {
      expect(CHAPTERS[c.chapter], c.id).toBeTruthy();
      for (const side of [c.front, c.back]) {
        expect(side.split("$").length % 2, c.id).toBe(1);
        side
          .split("$")
          .filter((_, i) => i % 2)
          .forEach((t) => expect(() => katex.renderToString(t, { strict: false })).not.toThrow());
      }
    }
  });

  it("come back later each time they are known, and the same day when forgotten", () => {
    let s = reviewCard(emptyStudy(), "1-1", true, THU);
    expect(s.cards["1-1"]).toEqual({ b: 1, d: "2026-12-25" });
    // again on the same day: no climbing
    expect(reviewCard(s, "1-1", true, THU).cards["1-1"]).toEqual({ b: 1, d: "2026-12-25" });
    s = reviewCard(s, "1-1", true, "2026-12-25");
    expect(s.cards["1-1"]).toEqual({ b: 2, d: "2026-12-28" });
    s = reviewCard(s, "1-1", false, "2026-12-28");
    expect(s.cards["1-1"]).toEqual({ b: 0, d: "2026-12-28" });
    expect(dueCards(s, "2026-12-28", 1)[0]).toBe("1-1");
    expect(dueCards(s, "2026-12-28", 2)).not.toContain("1-1");
  });
});

describe("the weekly goal", () => {
  it("runs from Monday to Sunday and counts a question once a day", () => {
    expect(mondayOf(THU)).toBe("2026-12-21");
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    expect(mondayOf("2026-12-28")).toBe("2026-12-28");
    let s = setGoal(emptyStudy(), { practice: 2, cards: 1 }, THU);
    s = countOne(s, "p", "q1", THU);
    s = countOne(s, "p", "q1", THU);
    expect(weekCount(s, THU)).toEqual({ p: 1, c: 0 });
    s = countOne(s, "p", "q1", "2026-12-25");
    expect(goalMet(s, "2026-12-25")).toBe(false);
    s = reviewCard(s, "1-1", true, "2026-12-25");
    expect(goalMet(s, "2026-12-25")).toBe(true);
    expect(s.met).toEqual(["2026-12-21"]);
    expect(weekCount(s, "2026-12-28")).toEqual({ p: 0, c: 0 });
  });
});

describe("badges", () => {
  it("come from the exams and the practice", () => {
    let s = emptyStudy();
    for (const d of ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"])
      s = countOne(s, "p", "q", d);
    const got = (scores: number[]) =>
      badges(s, scores)
        .filter((b) => b.have >= b.need)
        .map((b) => b.key);
    expect(got([])).toEqual(["run5"]);
    expect(got([5, 7.5, 8, 8, 10])).toEqual(["ten", "climb", "high3", "run5"]);
  });
});
