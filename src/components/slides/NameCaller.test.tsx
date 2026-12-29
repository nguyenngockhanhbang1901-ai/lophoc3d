import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const students = ["An", "Bình", "Châu", "Dũng"].map((n, i) => ({ id: `s${i}`, fullName: n }));
const record = vi.fn(async () => ({ id: "ev" }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/exam/classes.functions", () => ({
  listExamClasses: async () => [{ id: "c", name: "11A1" }],
  listClassStudents: async () => students,
}));
vi.mock("@/lib/exam/insights.functions", () => ({
  getCallHints: async () => ({ means: { s0: 2, s1: 5, s2: 7, s3: 9 }, spoke: {} }),
}));
vi.mock("@/lib/gradebook/gradebook.functions", () => ({
  listBooks: async () => [{ classId: "c", subject: "Toán" }],
  recordBehavior: record,
  undoBehavior: async () => ({}),
}));
const kept: { id: string; who: { name: string }[] }[] = [];
vi.mock("@/lib/slides/call-log.functions", () => ({
  readCalls: async () => [...kept],
  addCall: async ({ data }: { data: { call: (typeof kept)[number] } }) => kept.unshift(data.call),
  dropCalls: async () => ({}),
}));
const { NameCaller } = await import("./NameCaller");
const { forgetAll } = await import("@/lib/remembered");
const { readNames } = await import("@/lib/slides/names");

const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(1200)));
beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  forgetAll();
  kept.length = 0;
});

describe("Gọi tên", () => {
  it("calls several at once, never the same again, and records who spoke", async () => {
    render(<NameCaller onClose={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByLabelText("Thêm em"));
    fireEvent.click(screen.getByText("Gọi tên"));
    await settle();
    expect(screen.getByText("đã gọi 2/4")).toBeTruthy();
    fireEvent.click(screen.getAllByText("+ Phát biểu")[0]!);
    await settle();
    expect(record).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Đã ghi")).toBeTruthy();
    fireEvent.click(screen.getByText("Gọi tiếp"));
    await settle();
    expect(screen.getByText("đã gọi 4/4")).toBeTruthy();
  });
  it("changes how it picks with a digit, without saying it on the screen", async () => {
    const { container } = render(<NameCaller onClose={() => undefined} />);
    await settle();
    fireEvent.keyDown(window, { key: "3" });
    expect(readNames().plans["c"]!.kind).toBe("weak");
    expect(container.textContent).not.toMatch(/điểm|yếu|ưu tiên/i);
  });
  it("starts the countdown with the name when asked to, and keeps the history", async () => {
    render(<NameCaller onClose={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByText("Cài đặt"));
    fireEvent.click(screen.getAllByText("15 giây").at(-1)!);
    fireEvent.click(screen.getByText("Cài đặt"));
    fireEvent.click(screen.getByText("Gọi tên"));
    await settle();
    expect(screen.getByRole("timer").textContent).toMatch(/0:1[45]/);
    expect(kept).toHaveLength(1);
    await act(async () => void (await vi.advanceTimersByTimeAsync(16_000)));
    expect(screen.getByRole("timer").textContent).toMatch(/0:00/);
    fireEvent.click(screen.getByText("Lịch sử"));
    await settle();
    expect(screen.getByText("Hôm nay")).toBeTruthy();
    expect(screen.getAllByText(new RegExp(kept[0]!.who[0]!.name)).length).toBeGreaterThan(1);
  });
  it("splits the class into groups", async () => {
    render(<NameCaller onClose={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByText("Chia nhóm…"));
    fireEvent.click(screen.getByLabelText("Bớt nhóm"));
    fireEvent.click(screen.getByLabelText("Bớt nhóm"));
    fireEvent.click(screen.getByText("Chia nhóm"));
    expect(screen.getAllByText(/^Nhóm \d$/)).toHaveLength(2);
    for (const s of students) expect(screen.getByText(s.fullName)).toBeTruthy();
  });
});
