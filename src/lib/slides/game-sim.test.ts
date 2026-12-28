import { describe, expect, it } from "vitest";
import { newStyledGame } from "./game";
import { finishMs, longestMs, sampleQuestions, simulate } from "./game-sim";
import { styleBoard } from "./game-styles";
import { SIM_START, SIM_T0 } from "./game-sim";

const game = (style: Parameters<typeof newStyledGame>[0]) => ({
  ...newStyledGame(style),
  seconds: 20,
  questions: sampleQuestions(8),
});

describe("Xem trước (simulated class)", () => {
  it("plays 40 individuals on the real rules, the same way every time", () => {
    const g = game("relay");
    const setup = { grouping: "individual" as const, players: 40, accuracy: 0.7, seed: 3 };
    const a = simulate(g, setup, 60_000);
    expect(a).toHaveLength(40);
    expect(a[0]?.label).toBe("Học sinh 01");
    expect(simulate(g, setup, 60_000)).toEqual(a);
    // later moments only add to earlier ones
    const later = simulate(g, setup, 90_000);
    a.forEach((p, i) => {
      const done = p.progress.answers.filter(Boolean).length;
      expect(later[i]!.progress.answers.slice(0, done)).toEqual(p.progress.answers.slice(0, done));
    });
    const rows = styleBoard(g, a, SIM_START, SIM_T0 + 60_000);
    expect(rows.some((r) => r.correct > 0)).toBe(true);
  });

  it("finishes within the longest time, teams too; nothing happens before F1", () => {
    const g = game("survival");
    const setup = { grouping: "team" as const, players: 4, accuracy: 0.8, seed: 1 };
    const end = finishMs(g, setup);
    expect(end).not.toBeNull();
    expect(end!).toBeLessThanOrEqual(longestMs(g, "team") + 1000);
    expect(simulate(g, setup, end!).every((p) => p.progress.completedAt)).toBe(true);
    expect(simulate(g, setup, 0).every((p) => !p.progress.answers.some(Boolean))).toBe(true);
    expect(longestMs(game("rocket"), "individual")).toBe(8 * 25_000);
  });

  it("a higher accuracy gives more right answers", () => {
    const g = game("arena");
    const right = (accuracy: number) =>
      styleBoard(
        g,
        simulate(g, { grouping: "individual", players: 30, accuracy, seed: 7 }, 10 * 60_000),
        SIM_START,
        SIM_T0 + 10 * 60_000,
      ).reduce((n, r) => n + r.correct, 0);
    expect(right(0.9)).toBeGreaterThan(right(0.3));
  });
});
