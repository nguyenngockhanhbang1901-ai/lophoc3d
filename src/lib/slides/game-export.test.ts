import { describe, expect, it } from "vitest";
import { newGame, type SlideGame } from "./game";
import { gameResultSheets } from "./game-export";
import type { TeacherRunView } from "./game-run.server";

const start = "2026-11-30T02:00:00.000Z";
const t = (s: number) => new Date(Date.parse(start) + s * 1000).toISOString();
const questions: SlideGame["questions"] = [
  {
    id: "q1",
    stem: "Chọn đáp án đúng",
    media: null,
    explanation: "Vì AA' và CD chéo nhau",
    data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 2 },
  },
  { id: "q2", stem: "Chứng minh MN // (P)", media: null, explanation: "", data: { kind: "essay" } },
];
function player(id: string, label: string, answers: string[], ends: number[]) {
  return {
    id,
    label,
    teamNumber: null,
    photos: {},
    progress: {
      answers,
      step: 2,
      completedAt: t(ends[1]!),
      timings: [
        { started_at: start, ended_at: t(ends[0]!) },
        { started_at: t(ends[0]!), ended_at: t(ends[1]!) },
      ],
    },
  };
}
function view(kind: SlideGame["kind"]): TeacherRunView {
  return {
    run: { id: "r", slideId: "s", startedAt: start, answersShown: true, phase: "answers" },
    game: { ...newGame(kind), grouping: "team", questions },
    players: [
      player("a", "Tổ 1", ["A", "Vì MN là đường trung bình"], [10, 50]),
      player("b", "Tổ 2", ["C", "photo:12345678-1234-4234-8234-123456789abc"], [20, 40]),
    ],
    teamNumbers: [1, 2],
    serverNow: Date.parse(start) + 600_000,
  };
}

describe("game results export", () => {
  it("summarises, details each answer with colours and lists the key", () => {
    const [summary, detail, keys] = gameResultSheets(
      view("answer"),
      "Luyện tập 2",
      Date.parse(start) + 600_000,
    );
    expect(summary!.sheet).toBe("Tổng hợp");
    expect(summary!.data[4]).toEqual([1, "Tổ 1", 0, 1, "2/2", 50, "Đã xong"]);
    expect(summary!.data[5]).toEqual([2, "Tổ 2", 1, 1, "2/2", 40, "Đã xong"]);

    expect(detail!.data[1]).toEqual([
      { value: "Đáp án", fontWeight: "bold" },
      "",
      { value: "C", fontWeight: "bold" },
      { value: "Tự luận", fontWeight: "bold" },
    ]);
    expect(detail!.data[2]![2]).toMatchObject({ value: "A", backgroundColor: "#FBE0E0" });
    expect(detail!.data[3]![2]).toMatchObject({ value: "C", backgroundColor: "#D9F2E1" });
    expect(detail!.data[2]![3]).toEqual({ value: "Vì MN là đường trung bình", wrap: true });
    expect(detail!.data[3]![3]).toEqual({ value: "Ảnh bài làm (xem trên web)", wrap: true });

    expect(keys!.data[1]).toEqual([
      1,
      "Trắc nghiệm",
      { value: "Chọn đáp án đúng", wrap: true },
      "C",
      { value: "Vì AA' và CD chéo nhau", wrap: true },
      2,
      1,
    ]);
    expect(keys!.data[2]![6]).toBe("");
  });

  it("adds the race rank and orders teams by it", () => {
    const g = view("race");
    g.game.questions = [questions[0]!];
    g.players.forEach((p) => {
      p.progress.answers = p.progress.answers.slice(0, 1);
      p.progress.timings = p.progress.timings.slice(0, 1);
      p.progress.completedAt = p.progress.timings[0]!.ended_at;
    });
    const [summary] = gameResultSheets(g, "AI nhanh hơn", Date.parse(start) + 600_000);
    expect(summary!.data[3]!.map((c) => (typeof c === "object" && c ? c.value : c))).toContain(
      "Hạng",
    );
    expect(summary!.data[4]!.slice(0, 3)).toEqual([1, "Tổ 2", 1]);
    expect(summary!.data[5]!.slice(0, 3)).toEqual([2, "Tổ 1", 2]);
  });
});
