import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { paperSummary, reviewQuestion, withoutKey } from "@/lib/exam/review";
import { ReviewQuestionCard } from "./ExamReview";

const mcq = reviewQuestion(
  { kind: "mcq", points: 0.25, optionOrder: [0, 1, 2, 3] },
  {
    stem: "Chọn số lớn nhất",
    media: null,
    explanation: "Vì 4 lớn nhất",
    data: { kind: "mcq", options: ["1", "2", "3", "4"], correct: 3 },
  } as never,
  { kind: "mcq", choice: 1 },
  { share: 0, points: 0.25, earned: 0 },
);

describe("review card", () => {
  it("shows the key, points and solution when the teacher allows it", () => {
    render(<ReviewQuestionCard label="Câu 1 (Phần I)" q={mcq} />);
    expect(screen.getByLabelText("Đáp án đúng")).toBeTruthy();
    expect(screen.getByText(/điểm/)).toBeTruthy();
    expect(screen.getByText("Hướng dẫn giải")).toBeTruthy();
  });

  it("shows only the student's choice when the key is hidden", () => {
    render(<ReviewQuestionCard label="Câu 1 (Phần I)" q={withoutKey(mcq)} />);
    expect(screen.getByText("Em chọn")).toBeTruthy();
    expect(screen.queryByLabelText("Đáp án đúng")).toBeNull();
    expect(screen.queryByText(/điểm/)).toBeNull();
    expect(screen.queryByText("Hướng dẫn giải")).toBeNull();
    expect(document.querySelector(".bg-red-100, .bg-green-100")).toBeNull();
  });
});

describe("teacher's view of a paper", () => {
  it("frames a right question green and a wrong one red", () => {
    const right = { ...mcq, answer: { kind: "mcq" as const, choice: 3 }, share: 1, earned: 0.25 };
    const { container, unmount } = render(<ReviewQuestionCard framed label="Câu 1" q={right} />);
    expect(container.querySelector("article")!.className).toContain("border-green-600");
    expect(screen.getByText("Đúng")).toBeTruthy();
    unmount();
    const { container: c2 } = render(<ReviewQuestionCard framed label="Câu 2" q={mcq} />);
    expect(c2.querySelector("article")!.className).toContain("border-red-500");
    expect(screen.getByText("Sai")).toBeTruthy();
  });

  it("counts right questions and lists the others", () => {
    const right = { ...mcq, share: 1 };
    const blank = { ...mcq, answer: null };
    const part = { ...mcq, share: 0.5 };
    expect(paperSummary([right, mcq, blank, part], ["Câu 1", "Câu 2", "Câu 3", "Câu 4"])).toEqual({
      correct: 1,
      missed: [
        { index: 1, label: "Câu 2", kind: "wrong" },
        { index: 2, label: "Câu 3", kind: "blank" },
        { index: 3, label: "Câu 4", kind: "partial" },
      ],
    });
  });
});
