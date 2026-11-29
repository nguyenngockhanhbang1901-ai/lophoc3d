import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("./ModelView", () => ({ ModelView: () => <div data-testid="model" /> }));
const fns = vi.hoisted(() => ({
  listRoomGames: vi.fn(),
  openGameRun: vi.fn(),
  hideGameRuns: vi.fn(),
  startGameRun: vi.fn(),
  showGameAnswers: vi.fn(),
  resetGameRun: vi.fn(),
  readTeacherGame: vi.fn(),
  readGamePhoto: vi.fn(),
  readStudentGame: vi.fn(),
  joinStudentGame: vi.fn(),
  answerStudentGame: vi.fn(),
}));
vi.mock("@/lib/slides/game-run.functions", () => fns);
vi.mock("@/lib/exam/student.functions", () => ({ studentLogin: vi.fn() }));

import { GameHost } from "./GameHost";
import { StudentGame } from "./StudentGame";
import { newGame, type SlideGame } from "@/lib/slides/game";
import type { Slide } from "@/lib/slides/types";
import type { StudentGameView, TeacherRunView } from "@/lib/slides/game-run.server";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const slide: Slide = {
  id: "s-game",
  layout: "title-content",
  order: ["t1"],
  elements: [
    {
      id: "t1",
      type: "title",
      text: "Hình hộp ABCD.A'B'C'D'",
      x: 0,
      y: 0,
      w: 100,
      h: 10,
      anim: "immediate",
    },
  ],
} as unknown as Slide;
const game: SlideGame = {
  ...newGame(),
  title: "Thi đua giữa các tổ",
  cover: "title",
  seconds: 60,
  questions: [
    {
      id: "q1",
      stem: "Hai đường thẳng chéo nhau là",
      media: null,
      explanation: "",
      data: {
        kind: "mcq",
        options: ["AB và CD", "AB và C'D'", "AA' và CD", "AB và A'B'"],
        correct: 2,
      },
    },
  ],
};
const T0 = Date.parse("2026-11-30T02:00:00Z");

function teacherView(
  patch: Partial<TeacherRunView["run"]>,
  answers: string[] = [""],
): TeacherRunView {
  return {
    run: {
      id: "run-1",
      slideId: "s-game",
      startedAt: null,
      answersShown: false,
      phase: "cover",
      ...patch,
    },
    game,
    players: [1, 2].map((n) => ({
      id: `p${n}`,
      label: `Tổ ${n}`,
      teamNumber: n,
      progress: {
        answers: n === 1 ? answers : [""],
        step: 0,
        completedAt: n === 1 && answers[0] ? "2026-11-30T02:00:10.000Z" : null,
        timings: [
          {
            started_at: "2026-11-30T02:00:00.000Z",
            ended_at: n === 1 && answers[0] ? "2026-11-30T02:00:10.000Z" : null,
          },
        ],
      },
      photos: {},
    })),
    teamNumbers: [1, 2],
    serverNow: T0 + 20_000,
  };
}

describe("GameHost (teacher)", () => {
  it("opens the activity on arrival, shows only the title, hands out with F1 and reveals with F2", async () => {
    fns.openGameRun.mockResolvedValue({ runId: "run-1" });
    fns.hideGameRuns.mockResolvedValue({ ok: true });
    fns.readTeacherGame.mockResolvedValue(teacherView({}));
    fns.startGameRun.mockResolvedValue({ startedAt: "x" });
    fns.showGameAnswers.mockResolvedValue({ ok: true });
    const { unmount } = render(
      <GameHost
        roomId="r1"
        slide={slide}
        game={game}
        activityTitle="Luyện tập 2"
        canvas={<div data-testid="canvas" />}
      />,
    );
    await waitFor(() =>
      expect(fns.openGameRun).toHaveBeenCalledWith({ data: { roomId: "r1", slideId: "s-game" } }),
    );
    await screen.findByText("Bấm F1 để giao bài");
    expect(screen.getByTestId("game-cover").dataset["cover"]).toBe("title");
    expect(screen.queryByTestId("canvas")).toBeNull();
    expect(screen.queryByText("Hai đường thẳng chéo nhau là")).toBeNull();

    fireEvent.keyDown(window, { key: "F1" });
    await waitFor(() =>
      expect(fns.startGameRun).toHaveBeenCalledWith({ data: { runId: "run-1" } }),
    );

    fns.readTeacherGame.mockResolvedValue(
      teacherView({ startedAt: "2026-11-30T02:00:00.000Z", phase: "running" }, ["C"]),
    );
    await act(async () => {
      fireEvent.keyDown(window, { key: "F5" });
    });
    await screen.findByText("Hai đường thẳng chéo nhau là", {}, { timeout: 3000 });
    expect(screen.getByText("Đã trả lời")).toBeTruthy();
    expect(screen.queryByLabelText("Đúng")).toBeNull();

    fireEvent.keyDown(window, { key: "F2" });
    await waitFor(() =>
      expect(fns.showGameAnswers).toHaveBeenCalledWith({ data: { runId: "run-1", shown: true } }),
    );

    unmount();
    await waitFor(() => expect(fns.hideGameRuns).toHaveBeenCalledWith({ data: { roomId: "r1" } }));
  });

  it("shows the slide's own picture before F1 when the cover is the figure", async () => {
    fns.openGameRun.mockResolvedValue({ runId: "run-1" });
    fns.readTeacherGame.mockResolvedValue({
      ...teacherView({}),
      game: { ...game, cover: "figure" },
    });
    render(
      <GameHost
        roomId="r1"
        slide={slide}
        game={{ ...game, cover: "figure" }}
        activityTitle=""
        canvas={<div data-testid="canvas" />}
      />,
    );
    expect(await screen.findByTestId("canvas")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Giao bài \(F1\)/ })).toBeTruthy();
  });
});

const access = { code: "ABC123", number: 1, key: "k".repeat(24) };
function studentView(patch: Partial<Extract<StudentGameView, { run: object }>>): StudentGameView {
  return {
    run: {
      id: "run-1",
      slideId: "s-game",
      phase: "cover",
      title: "Thi đua giữa các tổ",
      kind: "answer",
      grouping: "team",
      entry: "code_name",
      cover: "figure",
      seconds: 60,
      essayMode: "text",
      showFigure: true,
      count: 1,
    },
    needsJoin: false,
    player: null,
    question: null,
    review: null,
    serverNow: Date.now(),
    ...patch,
  } as StudentGameView;
}

describe("StudentGame", () => {
  it("shows the lesson when nothing is open, then the picture without questions", async () => {
    fns.readStudentGame.mockResolvedValueOnce({ run: null, serverNow: Date.now() });
    const content = {
      kind: "slides",
      version: 2,
      activities: [{ id: "a", title: "LT2", slides: [slide] }],
    };
    const { rerender } = render(
      <StudentGame access={access} content={content}>
        <p>Bài giảng</p>
      </StudentGame>,
    );
    await screen.findByText("Bài giảng");
    fns.readStudentGame.mockResolvedValue(studentView({}));
    rerender(
      <StudentGame access={{ ...access }} content={content}>
        <p>Bài giảng</p>
      </StudentGame>,
    );
    await screen.findByText(/Chờ giáo viên giao bài/, {}, { timeout: 3000 });
    expect(screen.getByTestId("game-cover").dataset["cover"]).toBe("figure");
    expect(screen.getByText("Hình hộp ABCD.A'B'C'D'")).toBeTruthy();
    expect(screen.queryByText("Bài giảng")).toBeNull();
  });

  it("asks an individual for a name, then answers the question it reached", async () => {
    fns.readStudentGame.mockResolvedValue(
      studentView({
        needsJoin: true,
        run: { ...(studentView({}) as { run: object }).run, grouping: "individual" } as never,
      }),
    );
    fns.joinStudentGame.mockResolvedValue({
      playerId: "11111111-1111-4111-8111-111111111111",
      token: "t".repeat(32),
    });
    render(
      <StudentGame access={access} content={{}}>
        <p>Bài giảng</p>
      </StudentGame>,
    );
    fireEvent.change(await screen.findByLabelText("Họ và tên"), { target: { value: "Lê Văn An" } });
    fns.readStudentGame.mockResolvedValue(
      studentView({
        run: {
          ...(studentView({}) as { run: object }).run,
          phase: "running",
          showFigure: false,
        } as never,
        player: {
          label: "Lê Văn An",
          progress: {
            answers: [""],
            step: 0,
            completedAt: null,
            timings: [{ started_at: new Date().toISOString(), ended_at: null }],
          },
        },
        question: {
          step: 0,
          data: {
            kind: "mcq",
            stem: "Hai đường thẳng chéo nhau là",
            media: null,
            options: ["a", "b", "c", "d"],
          },
        },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Vào bài" }));
    await waitFor(() =>
      expect(fns.joinStudentGame).toHaveBeenCalledWith({ data: { access, name: "Lê Văn An" } }),
    );
    await screen.findByText("Hai đường thẳng chéo nhau là", {}, { timeout: 3000 });
    expect(screen.getByText("Lê Văn An")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "C" }));
    fns.answerStudentGame.mockResolvedValue({});
    fireEvent.click(screen.getByRole("button", { name: /Gửi câu trả lời/ }));
    await waitFor(() =>
      expect(fns.answerStudentGame).toHaveBeenCalledWith({
        data: {
          access,
          player: { playerId: "11111111-1111-4111-8111-111111111111", token: "t".repeat(32) },
          runId: "run-1",
          step: 0,
          answer: "C",
        },
      }),
    );
  });
});
