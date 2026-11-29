import { describe, expect, it } from "vitest";
import {
  asExamBody,
  changeGameKind,
  fromExamBody,
  fromImported,
  gameIssues,
  gameSummary,
  newGame,
  slideGameSchema,
  type GameQuestion,
} from "./game";
import { parseSlideContent } from "./model";
import type { QuestionBody } from "@/lib/exam/questions";

const mcq: QuestionBody = {
  stem: "Hai mặt phẳng song song khi nào?",
  media: null,
  explanation: "",
  data: { kind: "mcq", options: ["A", "B", "C", "D"], correct: 1 },
};
const essay: QuestionBody = {
  stem: "Chứng minh $MN \\parallel (SBC)$.",
  media: null,
  explanation: "Vì MN // BC.",
  data: { kind: "short", mode: "text", answers: [""], tolerance: null },
};
const short: QuestionBody = {
  stem: "Có bao nhiêu cạnh?",
  media: null,
  explanation: "",
  data: { kind: "short", mode: "number", answers: ["6"], tolerance: null },
};

let n = 0;
const id = () => `q${++n}`;

describe("slide game", () => {
  it("starts as a team activity with 90 s per question, 30 s for a race", () => {
    expect(newGame()).toMatchObject({
      kind: "answer",
      grouping: "team",
      seconds: 90,
      essayMode: "text",
    });
    expect(newGame("race").seconds).toBe(30);
  });

  it("turns Word short answers without an answer into essays and keeps the rest", () => {
    const qs = fromImported([mcq, essay, short], id);
    expect(qs.map((q) => q.data.kind)).toEqual(["mcq", "essay", "short"]);
    expect(qs[1]!.explanation).toBe("Vì MN // BC.");
    expect(new Set(qs.map((q) => q.id)).size).toBe(3);
  });

  it("round-trips through the exam body used by the shared editor", () => {
    const [q] = fromImported([essay], id) as [GameQuestion];
    const body = asExamBody(q);
    expect(body.data.kind).toBe("short");
    expect(fromExamBody(q.id, body, true)).toEqual(q);
    expect(fromExamBody(q.id, body, false).data.kind).toBe("short");
  });

  it("reports what blocks handing out", () => {
    expect(gameIssues(newGame())).toEqual(["Chưa có câu hỏi nào"]);
    const answer = { ...newGame(), questions: fromImported([mcq, essay, short], id) };
    expect(gameIssues(answer)).toEqual([]);
    const race = changeGameKind(answer, "race");
    expect(gameIssues(race)).toEqual([
      "Câu 2: AI NHANH HƠN chỉ dùng câu trắc nghiệm 4 lựa chọn",
      "Câu 3: AI NHANH HƠN chỉ dùng câu trắc nghiệm 4 lựa chọn",
    ]);
    const noKey = {
      ...answer,
      questions: fromImported(
        [{ ...mcq, data: { ...mcq.data, correct: null } } as QuestionBody],
        id,
      ),
    };
    expect(gameIssues(noKey).length).toBe(1);
  });

  it("gives a race a time limit when switching from an untimed activity", () => {
    const untimed = { ...newGame(), seconds: null };
    expect(changeGameKind(untimed, "race").seconds).toBe(30);
    expect(changeGameKind(changeGameKind(untimed, "race"), "answer").seconds).toBe(90);
    expect(changeGameKind(newGame(), "race").seconds).toBe(30);
    expect(changeGameKind({ ...newGame(), seconds: 120 }, "race").seconds).toBe(120);
  });

  it("is stored on the slide and summarised in one line", () => {
    const game = {
      ...newGame(),
      grouping: "individual" as const,
      questions: fromImported([mcq], id),
    };
    const content = parseSlideContent({
      kind: "slides",
      version: 2,
      activities: [
        {
          id: "a1",
          title: "Luyện tập 2",
          slides: [
            { id: "s1", layout: "title-content", elements: [], game },
            { id: "s2", layout: "title-content", elements: [] },
          ],
        },
      ],
    });
    const [s1, s2] = content!.activities[0]!.slides;
    expect(s1!.game).toEqual(slideGameSchema.parse(game));
    expect(s2!.game).toBeUndefined();
    expect(gameSummary(game)).toBe(
      "Trả lời câu hỏi · cá nhân (mã lớp + họ tên) · 1 câu · 90 giây/câu",
    );
  });
});
