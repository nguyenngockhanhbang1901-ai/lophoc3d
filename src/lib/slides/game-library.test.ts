import { describe, expect, it } from "vitest";
import { newGame, gameIssues, newStyledGame, type SlideGame } from "./game";
import { findGame, gameLessonContent, isGameLesson, restored } from "./game-library";
import { parseSlideContent } from "./model";
import { sampleQuestions, simulate, SIM_START } from "./game-sim";
import { styleBoard } from "./game-styles";

let n = 0;
const id = () => `id-${++n}`;
const tf: SlideGame["questions"][number] = {
  id: "tf",
  stem: "Xét các ý sau",
  media: null,
  explanation: "",
  data: {
    kind: "tf",
    statements: ["a", "b", "c", "d"],
    correct: [true, false, true, false],
  } as never,
};

describe("a saved game", () => {
  it("stays in the list and gets its ready look back after its kind was switched", () => {
    const lost: SlideGame = {
      ...newGame("answer"),
      title: "Chạy tiếp sức",
      seconds: 120,
      questions: [...sampleQuestions(2), tf],
    };
    const content = gameLessonContent(lost, "Chạy tiếp sức", id);
    expect(findGame(content)).toBeNull();
    expect(isGameLesson(content)).toBe(true);
    const back = restored(content, "Chạy tiếp sức", id)!;
    const g = findGame(back)!;
    expect(g.game).toMatchObject({ style: "relay", kind: "race", seconds: 120 });
    expect(g.slide.id).toBe(content.activities[0]!.slides[0]!.id);
    expect(gameIssues(g.game)).toEqual([]);
    expect(parseSlideContent(back)).not.toBeNull();
    expect(restored(back, "", id)).toBeNull();
  });
  it("takes đúng/sai and short answers but no essay, and can be previewed with them", () => {
    const essay = { ...tf, id: "e", data: { kind: "essay" as const } };
    const g: SlideGame = { ...newStyledGame("relay"), seconds: 20, questions: [tf] };
    expect(gameIssues(g)).toEqual([]);
    expect(gameIssues({ ...g, questions: [essay] })[0]).toContain("tự luận");
    for (const grouping of ["team", "individual"] as const) {
      const p = simulate(g, { grouping, players: 4, accuracy: 0.7, seed: 3 }, 20 * 60_000);
      expect(p.every((x) => x.progress.completedAt)).toBe(true);
      const rows = styleBoard({ ...g, grouping, turns: grouping === "team" }, p, SIM_START, 1e15);
      expect(rows[0]!.correct).toBe(1);
    }
  });
});
