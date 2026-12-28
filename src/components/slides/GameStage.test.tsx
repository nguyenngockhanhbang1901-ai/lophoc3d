import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/exam/ImportWord", () => ({ ImportWord: () => null }));
import { GAME_STYLES, STYLE_NAME, newStyledGame, type SlideGame } from "@/lib/slides/game";
import type { TeacherRunView } from "@/lib/slides/game-run.server";
import { styleFeedback } from "@/lib/slides/game-styles";
import { GameStage } from "./GameStage";
import { StyleFeedbackPanel } from "./StyleFeedback";
import { StyleArt } from "./GameArt";

afterEach(cleanup);

const T0 = Date.parse("2026-12-28T01:00:00Z");
const at = (s: number) => new Date(T0 + s * 1000).toISOString();
const questions: SlideGame["questions"] = [0, 1, 2].map((c, i) => ({
  id: `q${i}`,
  stem: `Câu ${i + 1}`,
  media: null,
  explanation: "",
  data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: c },
}));

function view(game: SlideGame, answersShown = false): TeacherRunView {
  const players = [
    { answers: ["A", "B", "C"], done: 3 },
    { answers: ["A", "C", ""], done: 2 },
    { answers: ["", "", ""], done: 0 },
  ].map((p, i) => ({
    id: `p${i}`,
    label: game.grouping === "team" ? `Tổ ${i + 1}` : `Học sinh ${i + 1}`,
    teamNumber: game.grouping === "team" ? i + 1 : null,
    joinIndex: i,
    photos: {},
    progress: {
      answers: p.answers,
      step: Math.min(p.done, 2),
      completedAt: p.done === 3 ? at(9) : null,
      timings: [0, 1, 2].map((k) => ({
        started_at: k <= p.done ? at(k * 3) : null,
        ended_at: k < p.done ? at(k * 3 + 3) : null,
      })),
    },
  }));
  return {
    run: {
      id: "r",
      slideId: "s",
      startedAt: at(0),
      answersShown,
      phase: answersShown ? "answers" : "running",
    },
    game,
    players,
    teamNumbers: [1, 2, 3],
    serverNow: T0 + 12_000,
  };
}

describe("ready game boards", () => {
  for (const style of GAME_STYLES)
    for (const grouping of ["team", "individual"] as const)
      it(`draws ${style} (${grouping})`, () => {
        const game = { ...newStyledGame(style, grouping), questions, keyword: "SONG SONG" };
        render(<GameStage view={view(game)} now={T0 + 12_000} />);
        expect(screen.getByTestId("game-stage").dataset["style"]).toBe(style);
        expect(screen.getByRole("heading", { name: STYLE_NAME[style] })).toBeTruthy();
        expect(screen.getAllByText(/1/).length).toBeGreaterThan(0);
        cleanup();
        render(<GameStage view={view(game, true)} now={T0 + 12_000} />);
        if (style !== "tug") expect(screen.getByLabelText("Kết quả chung cuộc")).toBeTruthy();
        render(<StyleArt style={style} />);
      });

  it("shows a student fainting, then right/wrong and progress", () => {
    const game = { ...newStyledGame("relay", "individual"), questions };
    const progress = {
      answers: ["B", "", ""],
      step: 1,
      completedAt: null,
      timings: [
        { started_at: at(0), ended_at: at(2) },
        { started_at: at(7), ended_at: null },
        { started_at: null, ended_at: null },
      ],
    };
    const fainted = styleFeedback(game, "p", progress, null, T0 + 3000)!;
    render(<StyleFeedbackPanel feedback={fainted} count={3} onWaitOver={() => undefined} />);
    expect(screen.getByText("Sai rồi! Đang xỉu…")).toBeTruthy();
    cleanup();
    const later = styleFeedback(game, "p", progress, null, T0 + 8000)!;
    render(<StyleFeedbackPanel feedback={later} count={3} onWaitOver={() => undefined} />);
    expect(screen.getByText(/Câu 1: Chưa đúng/)).toBeTruthy();
    expect(screen.getByText(/Đã tiến/)).toBeTruthy();
  });

  it("tells a survival player they are out", () => {
    const game = { ...newStyledGame("survival", "team"), questions };
    const f = styleFeedback(
      game,
      "p",
      {
        answers: ["D", "", ""],
        step: 0,
        completedAt: at(2),
        timings: [
          { started_at: at(0), ended_at: at(2) },
          { started_at: null, ended_at: null },
          { started_at: null, ended_at: null },
        ],
      },
      null,
      T0 + 5000,
    )!;
    render(<StyleFeedbackPanel feedback={f} count={3} onWaitOver={() => undefined} />);
    expect(screen.getByText("Em đã bị loại ở câu 1")).toBeTruthy();
  });
});

describe("Xem trước dialog", () => {
  it("draws 40 made-up students on the board and one student's device", async () => {
    const { GamePreview } = await import("./GamePreview");
    const { fireEvent } = await import("@testing-library/react");
    render(
      <GamePreview
        userId="u"
        initial={{ ...newStyledGame("relay", "individual"), questions: [] }}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByText("Đang dùng 10 câu mẫu")).toBeTruthy();
    expect((screen.getByLabelText("Số học sinh") as HTMLInputElement).value).toBe("40");
    fireEvent.change(screen.getByLabelText("Thời điểm"), { target: { value: "60000" } });
    expect(screen.getByTestId("game-stage").dataset["style"]).toBe("relay");
    expect(screen.getByLabelText("Máy của học sinh")).toBeTruthy();
    expect(screen.getByText(/Các bạn khác/)).toBeTruthy();
  });
});
