import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { QuestionBody } from "@/lib/exam/questions";

vi.mock("@/lib/exam/word-exam.functions", () => ({
  createExamFromWord: vi.fn(),
  fixWordExamQuestion: vi.fn(),
  getWordExamQuestions: vi.fn(),
  removeWordExam: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));

const { ExamSettings } = await import("./WordExams");
const { Dialog, DialogContent } = await import("@/components/ui/dialog");

const mcq = (i: number): QuestionBody => ({
  stem: `TN ${i}`,
  media: null,
  explanation: "",
  data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 0 },
});
const tf: QuestionBody = {
  stem: "ĐS",
  media: null,
  explanation: "",
  data: { kind: "tf", statements: ["1", "2", "3", "4"], correct: [true, true, false, false] },
};

describe("Word exam points", () => {
  it("shares part totals over questions and statements and sends them", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const questions = [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(mcq), tf].map((body) => ({
      level: "nb" as const,
      body,
    }));
    render(
      <Dialog open>
        <DialogContent>
          <ExamSettings
            picked={{ questions: questions as never, fileName: "de.docx" }}
            busy={false}
            onBack={() => undefined}
            onCreate={onCreate}
          />
        </DialogContent>
      </Dialog>,
    );
    const part1 = screen.getByLabelText(/^Tổng điểm Phần I –/) as HTMLInputElement;
    fireEvent.change(part1, { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText(/^Tổng điểm Phần II/), { target: { value: "4" } });
    expect((screen.getByLabelText(/^Điểm Phần I – .* câu 1$/) as HTMLInputElement).value).toBe(
      "0,6",
    );
    expect((screen.getByLabelText("Câu 1 ý a") as HTMLInputElement).value).toBe("1");
    expect(screen.getByText(/Tổng điểm bài/).textContent).toContain("10");
    fireEvent.change(screen.getByLabelText("Câu 1 ý d"), { target: { value: "2" } });
    expect((screen.getByLabelText(/^Điểm Phần II.* câu 1$/) as HTMLInputElement).value).toBe("5");
    fireEvent.click(screen.getByRole("button", { name: "Tạo đề và giao bài" }));
    const sent = onCreate.mock.calls[0]![0] as {
      questions: { points: number; statementPoints: number[] | null }[];
    };
    expect(sent.questions[0]!.points).toBe(0.6);
    expect(sent.questions[10]).toMatchObject({ points: 5, statementPoints: [1, 1, 1, 2] });

    fireEvent.click(screen.getByLabelText(/Tính theo THPT/));
    expect(screen.queryByLabelText("Câu 1 ý a")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tạo đề và giao bài" }));
    const thpt = onCreate.mock.calls[1]![0] as typeof sent;
    expect(thpt.questions[10]).toMatchObject({ points: 5, statementPoints: null });
  });
});
