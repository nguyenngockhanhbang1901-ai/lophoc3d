import { describe, expect, it } from "vitest";
import { submitStep } from "@/lib/goal-progress";
import { gameIssues, newStyledGame, type GameQuestion, type SlideGame } from "./game";
import { gameStepConfig, joinProgress } from "./game-run";
import {
  STUN_MS,
  afterAnswer,
  isOut,
  keywordMask,
  lettersOpened,
  letterOrder,
  playerPoints,
  reconcileGame,
  sideLabels,
  sideOf,
  styleBoard,
  styleFeedback,
  tugState,
  waitMs,
  wheelValue,
  WHEEL_VALUES,
} from "./game-styles";
import { appendGame, findGame, gameLessonContent, isGameLesson, withGame } from "./game-library";

const q = (id: string, correct: number): GameQuestion => ({
  id,
  stem: `Câu ${id}`,
  media: null,
  explanation: "",
  data: { kind: "mcq", options: ["a", "b", "c", "d"], correct },
});
const QS = [q("1", 0), q("2", 1), q("3", 2), q("4", 3)];
const game = (
  style: SlideGame["style"],
  grouping: SlideGame["grouping"] = "individual",
): SlideGame => ({
  ...newStyledGame(style!, grouping),
  seconds: 30,
  questions: QS,
  ...(style === "keyword" ? { keyword: "SONG SONG" } : {}),
});
const T0 = Date.parse("2026-12-28T01:00:00Z");
const START = new Date(T0).toISOString();

/** Plays answers in order, one every `gap` ms, through the same steps as the server. */
function play(g: SlideGame, answers: string[], gap = 2000) {
  const config = gameStepConfig(g);
  let p = joinProgress(g.questions.length, START, T0);
  let now = T0;
  answers.forEach((a, i) => {
    now += gap;
    p = reconcileGame(g, p, START, now);
    const wait = waitMs(p, now);
    if (wait) now += wait;
    p = afterAnswer(g, submitStep(p, i, a, now, config), i, now);
  });
  return { progress: p, now };
}

describe("ready games (Trò chơi mẫu)", () => {
  it("are races of four-choice questions; Ô chữ needs a keyword", () => {
    expect(gameIssues(game("arena"))).toEqual([]);
    expect(gameIssues({ ...game("keyword"), keyword: "" })).toContain(
      "Ô chữ bí mật cần từ khóa có ít nhất 2 chữ cái",
    );
    expect(newStyledGame("relay").kind).toBe("race");
  });

  it("faints an individual for 5 s after a wrong answer in an animated game, not a team", () => {
    const g = game("relay");
    const config = gameStepConfig(g);
    const p0 = joinProgress(4, START, T0);
    const wrong = afterAnswer(g, submitStep(p0, 0, "B", T0 + 1000, config), 0, T0 + 1000);
    expect(waitMs(wrong, T0 + 1000)).toBe(STUN_MS);
    expect(waitMs(wrong, T0 + 1000 + STUN_MS)).toBe(0);
    const right = afterAnswer(g, submitStep(p0, 0, "A", T0 + 1000, config), 0, T0 + 1000);
    expect(waitMs(right, T0 + 1000)).toBe(0);
    const team = game("relay", "team");
    const t = afterAnswer(team, submitStep(p0, 0, "B", T0 + 1000, config), 0, T0 + 1000);
    expect(waitMs(t, T0 + 1000)).toBe(0);
    // the fainting does not eat into the next question's time
    expect(reconcileGame(g, wrong, START, T0 + 1000 + STUN_MS + 29_000).step).toBe(1);
  });

  it("puts a survival player out at the first miss, also when time runs out", () => {
    const g = game("survival");
    const { progress } = play(g, ["A", "B", "D"]);
    expect(isOut(g, progress)).toBe(true);
    expect(progress.completedAt).not.toBeNull();
    expect(playerPoints(g, "x", progress, 3).points).toBe(2);
    const idle = reconcileGame(g, joinProgress(4, START, T0), START, T0 + 31_000);
    expect(isOut(g, idle)).toBe(true);
    const all = play(g, ["A", "B", "C", "D"]).progress;
    expect(isOut(g, all)).toBe(false);
  });

  it("scores speed, streaks and the wheel from the stored answers", () => {
    const fast = play(game("arena"), ["A", "B"], 1000).progress;
    const slow = play(game("arena"), ["A", "B"], 15_000).progress;
    expect(playerPoints(game("arena"), "a", fast, 2).points).toBeGreaterThan(
      playerPoints(game("arena"), "a", slow, 2).points,
    );
    const s = play(game("streak"), ["A", "B", "A", "D"]).progress;
    expect(playerPoints(game("streak"), "a", s, 4)).toMatchObject({
      points: 10 + 20 + 10,
      streak: 1,
      best: 2,
    });
    expect(WHEEL_VALUES).toContain(wheelValue("p", 0));
    expect(wheelValue("p", 3)).toBe(wheelValue("p", 3));
  });

  it("opens keyword letters with right answers, all of them only when every answer is right", () => {
    expect(lettersOpened("SONG SONG", 0, 4)).toBe(0);
    expect(lettersOpened("SONG SONG", 2, 4)).toBe(4);
    expect(lettersOpened("SONG SONG", 4, 4)).toBe(8);
    expect(letterOrder("SONG SONG")).toHaveLength(8);
    const mask = keywordMask("SONG SONG", 3);
    expect(mask[4]).toBe(" ");
    expect(mask.filter((c) => c && c !== " ")).toHaveLength(3);
    expect(keywordMask("SONG SONG", 8).join("")).toBe("SONG SONG");
  });

  it("ranks animated games by right answers then time, and pulls the rope", () => {
    const g = game("tug", "team");
    const a = play(g, ["A", "B", "C", "D"]).progress;
    const b = play(g, ["A", "C", "C", "C"]).progress;
    const rows = styleBoard(
      g,
      [
        { id: "t1", label: "Tổ 1", teamNumber: 1, joinIndex: 0, progress: a },
        { id: "t2", label: "Tổ 2", teamNumber: 2, joinIndex: 1, progress: b },
      ],
      START,
      T0 + 60_000,
    );
    expect(rows.map((r) => r.label)).toEqual(["Tổ 1", "Tổ 2"]);
    expect(rows.map((r) => r.correct)).toEqual([4, 2]);
    const tug = tugState(rows, 4);
    expect(tug.leader).toBe(0);
    expect(tug.shift).toBeLessThan(0);
    expect(sideLabels("team", [1, 2])).toEqual(["Tổ 1", "Tổ 2"]);
    expect(sideLabels("team", [1, 2, 3, 4])).toEqual(["Tổ 1, 3", "Tổ 2, 4"]);
    expect(sideOf({ teamNumber: null, joinIndex: 3 })).toBe(1);
  });

  it("tells the student right/wrong, prize and fainting", () => {
    const g = game("wheel");
    const { progress, now } = play(g, ["A"]);
    const f = styleFeedback(g, "seed", progress, null, now)!;
    expect(f.verdicts).toEqual([true]);
    expect(f.prize).toBe(wheelValue("seed", 0));
    const r = play(game("rocket"), ["B"]);
    const fr = styleFeedback(game("rocket"), "s", r.progress, null, r.now)!;
    expect(fr.verdicts).toEqual([false]);
    expect(fr.waitMs).toBe(STUN_MS);
  });

  it("saves a game as a lesson and copies it into another lesson", () => {
    let n = 0;
    const id = () => `id${++n}`;
    const g = game("climb");
    const lesson = gameLessonContent(g, "Leo núi chương 4", id);
    expect(isGameLesson(lesson)).toBe(true);
    expect(findGame(lesson)?.game.style).toBe("climb");
    const slideId = findGame(lesson)!.slide.id;
    const edited = withGame(lesson, { ...g, style: "rocket" }, "Tên lửa", id);
    expect(findGame(edited)?.slide.id).toBe(slideId);
    expect(findGame(edited)?.game.title).toBe("Tên lửa");
    const target = { kind: "slides" as const, version: 2 as const, activities: [] };
    const merged = appendGame(target, g, "Leo núi", id);
    expect(merged.activities).toHaveLength(1);
    expect(isGameLesson(merged)).toBe(false);
  });
});
