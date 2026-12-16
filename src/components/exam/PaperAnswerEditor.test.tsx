import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const fns = vi.hoisted(() => ({
  correctPaperAnswer: vi.fn().mockResolvedValue({ score: 10, correctCount: 3 }),
}));
vi.mock("@/lib/exam/paper.functions", () => fns);

import { PaperAnswerFix } from "./PaperAnswerEditor";

describe("PaperAnswerFix (correcting a scanned paper)", () => {
  it("sets the answer the student really filled and grades the paper again", async () => {
    const onSaved = vi.fn();
    render(
      <PaperAnswerFix
        attemptId="11111111-1111-4111-8111-111111111111"
        index={2}
        label="Câu 3"
        kind="tf"
        answer={{ kind: "tf", choices: [true, false, null, null] }}
        onSaved={onSaved}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Sửa đáp án câu 3/ }));
    expect(screen.getByText(/Máy đọc phiếu/).textContent).toContain("a) Đ");
    const save = screen.getByRole("button", { name: /Lưu và chấm lại/ }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    // ý c) is Đ on the card
    const c = screen.getAllByRole("button", { name: "Đ" })[2]!;
    fireEvent.click(c);
    expect(save.disabled).toBe(false);
    await act(async () => fireEvent.click(save));
    expect(fns.correctPaperAnswer).toHaveBeenCalledWith({
      data: {
        attemptId: "11111111-1111-4111-8111-111111111111",
        index: 2,
        answer: { kind: "tf", choices: [true, false, true, null] },
      },
    });
    expect(onSaved).toHaveBeenCalledWith({ score: 10, correctCount: 3 });
    expect(screen.getByRole("button", { name: /Sửa đáp án câu 3/ })).toBeTruthy();
  });
});
