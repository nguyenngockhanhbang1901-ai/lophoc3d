import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { reviewQuestion, withoutKey } from "@/lib/exam/review";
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
    expect(screen.getByText("Lời giải")).toBeTruthy();
  });

  it("shows only the student's choice when the key is hidden", () => {
    render(<ReviewQuestionCard label="Câu 1 (Phần I)" q={withoutKey(mcq)} />);
    expect(screen.getByText("Em chọn")).toBeTruthy();
    expect(screen.queryByLabelText("Đáp án đúng")).toBeNull();
    expect(screen.queryByText(/điểm/)).toBeNull();
    expect(screen.queryByText("Lời giải")).toBeNull();
    expect(document.querySelector(".bg-red-100, .bg-green-100")).toBeNull();
  });
});
