import { describe, expect, it } from "vitest";
import type { GameQuestion } from "./game";
import {
  answerAccepted,
  answerText,
  gameRanking,
  isCorrect,
  joinProgress,
  keyText,
  photoIdOf,
  playerKeys,
  publicQuestion,
  readProgress,
} from "./game-run";

const mcq: GameQuestion = {
  id: "1",
  stem: "?",
  media: null,
  explanation: "x",
  data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 2 },
};
const tf: GameQuestion = {
  id: "2",
  stem: "?",
  media: null,
  explanation: "",
  data: { kind: "tf", statements: ["a", "b", "c", "d"], correct: [true, false, false, true] },
};
const short: GameQuestion = {
  id: "3",
  stem: "?",
  media: null,
  explanation: "",
  data: { kind: "short", mode: "number", answers: ["0,5"], tolerance: null },
};
const essay: GameQuestion = {
  id: "4",
  stem: "?",
  media: null,
  explanation: "mẫu",
  data: { kind: "essay" },
};

describe("slide game rules", () => {
  it("accepts each kind's answer form", () => {
    expect(answerAccepted(mcq, "C", "text")).toBe(true);
    expect(answerAccepted(mcq, "E", "text")).toBe(false);
    expect(answerAccepted(tf, "DSSD", "text")).toBe(true);
    expect(answerAccepted(tf, "DSS", "text")).toBe(false);
    expect(answerAccepted(essay, "Vì...", "text")).toBe(true);
    expect(answerAccepted(essay, "Vì...", "photo")).toBe(false);
    const photo = "photo:12345678-1234-4234-8234-123456789abc";
    expect(answerAccepted(essay, photo, "photo")).toBe(true);
    expect(photoIdOf(photo)).toBe("12345678-1234-4234-8234-123456789abc");
  });

  it("grades like the online exams and leaves essays to the teacher", () => {
    expect(isCorrect(mcq, "C")).toBe(true);
    expect(isCorrect(mcq, "A")).toBe(false);
    expect(isCorrect(tf, "DSSD")).toBe(true);
    expect(isCorrect(tf, "DSSS")).toBe(false);
    expect(isCorrect(short, "0.5")).toBe(true);
    expect(isCorrect(essay, "gì cũng được")).toBeNull();
    expect(keyText(tf)).toBe("Đ S S Đ");
    expect(answerText(tf, "DSSD")).toBe("Đ S S Đ");
  });

  it("never sends keys or solutions before F2", () => {
    for (const q of [mcq, tf, short, essay]) {
      const text = JSON.stringify(publicQuestion(q));
      expect(text).not.toContain("correct");
      expect(text).not.toContain("0,5");
      expect(text).not.toContain("mẫu");
    }
  });

  it("starts a late joiner's clock when it arrives", () => {
    const p = joinProgress(3, "2026-11-30T02:00:00.000Z", Date.parse("2026-11-30T02:01:00Z"));
    expect(p.timings[0]?.started_at).toBe("2026-11-30T02:01:00.000Z");
    expect(
      readProgress({ answers: ["A"], step: 9, completed_at: null, timings: [] }, 2),
    ).toMatchObject({ answers: ["A", ""], step: 1 });
    expect(playerKeys.name("  Lê   Văn A ")).toBe("name:lê văn a");
  });

  it("ranks AI NHANH HƠN by right answers, then who got there first", () => {
    const game = { questions: [mcq, { ...mcq, id: "5" }], seconds: 30, essayMode: "text" as const };
    const start = "2026-11-30T02:00:00.000Z";
    const t = (s: number) => new Date(Date.parse(start) + s * 1000).toISOString();
    const row = (answers: string[], ends: number[]) => ({
      answers,
      step: 2,
      completedAt: t(ends[1]!),
      timings: [
        { started_at: start, ended_at: t(ends[0]!) },
        { started_at: t(ends[0]!), ended_at: t(ends[1]!) },
      ],
    });
    const ranking = gameRanking(
      game,
      [
        { id: "a", label: "Tổ 1", progress: row(["C", "A"], [5, 9]) },
        { id: "b", label: "Tổ 2", progress: row(["C", "C"], [8, 20]) },
        { id: "c", label: "Tổ 3", progress: row(["C", "C"], [4, 12]) },
      ],
      start,
      Date.parse(start) + 60_000,
    );
    expect(ranking.map((r) => [r.label, r.correct])).toEqual([
      ["Tổ 3", 2],
      ["Tổ 2", 2],
      ["Tổ 1", 1],
    ]);
  });
});
