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

  it("keeps tự luận questions apart: not in the points of the screen part, sent as the essay", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const essay = (stem: string): QuestionBody => ({
      stem,
      media: null,
      explanation: `Giải ${stem}`,
      data: { kind: "short", mode: "number", answers: [""], tolerance: null },
    });
    const questions = [
      { level: "nb" as const, body: mcq(1) },
      { level: "nb" as const, body: essay("Tìm giao tuyến."), essay: true, points: 1 },
      { level: "nb" as const, body: essay("Tính giới hạn."), essay: true, points: null },
    ];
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
    expect(screen.getByText("Phần tự luận (2 câu)")).toBeTruthy();
    expect(screen.queryByLabelText(/Phần III/)).toBeNull();
    // 1 from the file + 1 for the question that says nothing
    expect((screen.getByLabelText("Điểm phần tự luận") as HTMLInputElement).value).toBe("2");
    fireEvent.change(screen.getByLabelText("Điểm phần tự luận"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Tạo đề và giao bài" }));
    const sent = onCreate.mock.calls[0]![0] as {
      questions: unknown[];
      essay: { points: number; questions: { stem: string; solution: string }[] };
    };
    expect(sent.questions).toHaveLength(1);
    expect(sent.essay.points).toBe(3);
    expect(sent.essay.questions).toEqual([
      { stem: "(1 điểm) Tìm giao tuyến.", media: null, solution: "Giải Tìm giao tuyến." },
      { stem: "Tính giới hạn.", media: null, solution: "Giải Tính giới hạn." },
    ]);
  });
});
