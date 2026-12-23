import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const stats = vi.fn();
vi.mock("@/lib/exam/assignments.functions", () => ({
  assignmentQuestionStats: (a: unknown) => stats(a),
}));
const { QuestionStats } = await import("./QuestionStats");

const q = (id: string, stem: string, correct: number, wrong: number) => ({
  questionId: id,
  kind: "mcq" as const,
  order: id === "q1" ? 0 : 1,
  body: {
    stem,
    media: null,
    explanation: "",
    data: { kind: "mcq" as const, options: ["1", "2", "3", "4"], correct: 0 },
  },
  seen: correct + wrong,
  answered: correct + wrong,
  correct,
  partial: 0,
  wrong,
  blank: 0,
  choices: [correct, wrong, 0, 0],
  statements: null,
  students: [
    ...Array.from({ length: correct }, (_, i) => ({
      studentId: `c${i}`,
      fullName: `Đúng ${i + 1}`,
      verdict: "correct" as const,
      answer: "A",
      share: 1,
    })),
    ...Array.from({ length: wrong }, (_, i) => ({
      studentId: `w${i}`,
      fullName: `Sai ${i + 1}`,
      verdict: "wrong" as const,
      answer: "B",
      share: 0,
    })),
  ],
});

it("lists every question with counts and rates, sorts, and opens who got it right or wrong", async () => {
  stats.mockResolvedValue({
    flags: {},
    spreads: [],
    ready: true,
    classSize: 4,
    papers: 4,
    questions: [q("q1", "Câu dễ", 3, 1), q("q2", "Câu khó", 1, 3)],
  });
  render(<QuestionStats assignmentId="a1" />);
  await waitFor(() => expect(screen.getByText("Câu dễ")).toBeTruthy());
  expect(screen.getAllByText("3 · 75%")).toHaveLength(2);
  expect(screen.getAllByText("4/4")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Sai nhiều nhất" }));
  const rows = screen.getAllByRole("row").slice(1);
  expect(rows[0]!.textContent).toContain("Câu khó");
  fireEvent.click(screen.getByText("Câu khó"));
  expect(await screen.findByText("Sai (3)")).toBeTruthy();
  expect(screen.getByText("Đúng (1)")).toBeTruthy();
  expect(screen.getByText("Sai 2")).toBeTruthy();
});

it("shows one question on the whole screen with wrong answers grouped, most common first", async () => {
  const one = q("q1", "Câu toàn màn hình", 1, 3);
  one.choices = [1, 1, 2, 0];
  one.students[1]!.answer = "C";
  one.students[2]!.answer = "C";
  stats.mockResolvedValue({
    flags: {},
    spreads: [],
    ready: true,
    classSize: 4,
    papers: 4,
    questions: [one, q("q2", "Câu hai", 2, 2)],
  });
  render(<QuestionStats assignmentId="a1" />);
  await waitFor(() => expect(screen.getByText("Câu toàn màn hình")).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Toàn màn hình" }));
  const full = screen.getByRole("dialog", { name: "Thống kê từng câu toàn màn hình" });
  expect(full.textContent).toContain("Học sinh trả lời sai (3)");
  const groups = [...full.querySelectorAll("h4")].map((h) => h.textContent);
  expect(groups).toEqual(["Chọn C2 em", "Chọn B1 em"]);
  fireEvent.click(screen.getByRole("button", { name: "Câu sau" }));
  expect(full.textContent).toContain("Câu hai");
  fireEvent.click(screen.getByRole("button", { name: /Thoát toàn màn hình/ }));
  expect(screen.queryByRole("dialog", { name: "Thống kê từng câu toàn màn hình" })).toBeNull();
});
