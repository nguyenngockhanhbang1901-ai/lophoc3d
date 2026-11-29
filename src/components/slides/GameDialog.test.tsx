import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QuestionBody } from "@/lib/exam/questions";
import type { SlideGame } from "@/lib/slides/game";

// The real importer reads a .docx; here it hands back two reviewed questions at once.
vi.mock("@/components/exam/ImportWord", () => ({
  ImportWord: ({
    onSave,
    mode,
  }: {
    onSave: (q: { level: string; topic: string; body: QuestionBody }[], f: string) => void;
    mode?: string;
  }) => (
    <button
      type="button"
      data-mode={mode}
      onClick={() =>
        onSave(
          [
            {
              level: "nb",
              topic: "",
              body: {
                stem: "Chọn khẳng định đúng.",
                media: null,
                explanation: "",
                data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 2 },
              },
            },
            {
              level: "th",
              topic: "",
              body: {
                stem: "Chứng minh MN song song (SBC).",
                media: null,
                explanation: "MN là đường trung bình.",
                data: { kind: "short", mode: "text", answers: [], tolerance: null },
              },
            },
          ],
          "de.docx",
        )
      }
    >
      Nhập giả
    </button>
  ),
}));
import { GameDialog } from "./GameDialog";

afterEach(cleanup);

function setup(initial?: SlideGame) {
  const onSave = vi.fn();
  render(
    <GameDialog
      userId="u1"
      slideTitle="Luyện tập 2 · Slide 1"
      initial={initial}
      onSave={onSave}
      onClose={() => {}}
    />,
  );
  return onSave;
}

describe("GameDialog", () => {
  it("turns a slide into a team activity from a Word file", () => {
    const onSave = setup();
    fireEvent.click(screen.getByRole("switch", { name: "Bật chế độ bài tập" }));
    fireEvent.click(screen.getByRole("button", { name: /Tải đề Word/ }));
    const fake = screen.getByRole("button", { name: "Nhập giả" });
    expect(fake.dataset["mode"]).toBe("slide");
    fireEvent.click(fake);
    expect(screen.getByText("Câu hỏi (2)")).toBeTruthy();
    expect(screen.getByText("Tự luận", { selector: "span" })).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "Chụp ảnh bài làm" }));
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    const game = onSave.mock.calls[0]?.[0] as SlideGame;
    expect(game).toMatchObject({
      kind: "answer",
      grouping: "team",
      essayMode: "photo",
      seconds: 90,
    });
    expect(game.questions.map((q) => q.data.kind)).toEqual(["mcq", "essay"]);
  });

  it("flags essay questions in AI NHANH HƠN and lets individuals sign in with exam accounts", () => {
    const onSave = setup();
    fireEvent.click(screen.getByRole("switch", { name: "Bật chế độ bài tập" }));
    fireEvent.click(screen.getByRole("button", { name: /Tải đề Word/ }));
    fireEvent.click(screen.getByRole("button", { name: "Nhập giả" }));
    fireEvent.click(screen.getByRole("radio", { name: "AI NHANH HƠN" }));
    expect(screen.getByText("Cần sửa trước khi giao bài:")).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: /Câu tự luận/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Xóa câu 2" }));
    expect(screen.queryByText("Cần sửa trước khi giao bài:")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Cá nhân" }));
    fireEvent.click(screen.getByRole("radio", { name: "Tài khoản thi online" }));
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      kind: "race",
      grouping: "individual",
      entry: "exam_account",
      seconds: 30,
    });
  });

  it("removes the activity when switched off", () => {
    const onSave = setup({
      kind: "answer",
      title: "",
      cover: "figure",
      grouping: "team",
      entry: "code_name",
      seconds: null,
      essayMode: "text",
      showFigure: true,
      questions: [],
    });
    const list = screen.getByRole("radiogroup", { name: "Kiểu trò chơi" });
    expect(
      within(list).getByRole("radio", { name: "Trả lời câu hỏi" }).getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("switch", { name: "Bật chế độ bài tập" }));
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(onSave).toHaveBeenCalledWith(null);
  });
});
