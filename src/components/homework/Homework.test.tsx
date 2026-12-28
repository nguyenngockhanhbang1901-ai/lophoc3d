import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/phrases/phrases.functions", () => ({ getPhrases: vi.fn(), setPhrases: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/homework/AutoMarkTick", () => ({
  AutoMarkTick: () => null,
  useAutoPicks: () => ({ picked: new Set(), set: async () => {}, error: "", reload: () => {} }),
}));
const fns = vi.hoisted(() => ({
  myHomework: vi.fn(),
  openMyHomework: vi.fn(),
  saveMyHomeworkAnswer: vi.fn(),
  addMyHomeworkPhoto: vi.fn(),
  removeMyHomeworkPhoto: vi.fn(),
  listHomework: vi.fn(),
  homeworkRoster: vi.fn(),
  saveHomework: vi.fn(),
  deleteHomework: vi.fn(),
  closeHomeworkNow: vi.fn(),
  homeworkResults: vi.fn(),
  homeworkWork: vi.fn(),
  markHomework: vi.fn(),
  homeworkForAi: vi.fn(),
  saveHomeworkAi: vi.fn(),
  homeworkPenaltyOverview: vi.fn(async () => ({ picked: [], lists: {} })),
  setHomeworkPenalty: vi.fn(async () => ({ picked: true, state: null })),
  homeworkPenalty: vi.fn(async () => ({ picked: false, state: null })),
  decideHomeworkPenalty: vi.fn(),
}));
vi.mock("@/lib/homework/homework.functions", () => fns);
vi.mock("@/lib/exam/devices.functions", () => ({
  deviceClasses: vi.fn(async () => [{ id: "11111111-1111-4111-8111-111111111111", name: "11A1" }]),
}));
import { StudentHomeworkList } from "./StudentHomework";
import { TeacherHomework } from "./TeacherHomework";

const TOKEN = "a".repeat(64);
const later = new Date(Date.now() + 86_400_000).toISOString();
const earlier = new Date(Date.now() - 86_400_000).toISOString();

beforeEach(() => vi.clearAllMocks());

describe("student homework", () => {
  it("lists the homework, saves a choice at once and offers a camera for essays", async () => {
    fns.myHomework.mockResolvedValue([
      {
        id: "h1",
        title: "BTVN Bài 11",
        opensAt: earlier,
        closesAt: later,
        state: "open",
        done: 0,
        total: 2,
        teacherScore: null,
        objectiveScore: null,
      },
    ]);
    fns.openMyHomework.mockResolvedValue({
      id: "h1",
      title: "BTVN Bài 11",
      note: "",
      opensAt: earlier,
      closesAt: later,
      state: "open",
      showKey: "after_close",
      teacherScore: null,
      teacherNote: "",
      objectiveScore: null,
      items: [
        {
          question: {
            id: "q1",
            kind: "mcq",
            stem: "Chọn đúng",
            media: null,
            options: ["một", "hai", "ba", "bốn"],
          },
          answer: null,
          photos: [],
          key: null,
          explanation: null,
          share: null,
        },
        {
          question: { id: "q2", kind: "essay", stem: "Chứng minh", media: null },
          answer: null,
          photos: [],
          key: null,
          explanation: null,
          share: null,
        },
      ],
    });
    fns.saveMyHomeworkAnswer.mockResolvedValue({ ok: true });
    render(<StudentHomeworkList token={TOKEN} />);
    fireEvent.click(await screen.findByText("BTVN Bài 11"));
    fireEvent.click(await screen.findByRole("button", { name: /hai/ }));
    await waitFor(() =>
      expect(fns.saveMyHomeworkAnswer).toHaveBeenCalledWith({
        data: { token: TOKEN, id: "h1", questionId: "q1", answer: "B" },
      }),
    );
    expect(screen.getByRole("button", { name: /Gửi bài câu 2/ })).toBeTruthy();
    const camera = document.querySelector('input[capture="environment"]');
    expect(camera).toBeTruthy();
  });

  it("shows nothing to change once closed", async () => {
    fns.myHomework.mockResolvedValue([
      {
        id: "h1",
        title: "Cũ",
        opensAt: earlier,
        closesAt: earlier,
        state: "closed",
        done: 1,
        total: 1,
        teacherScore: 9,
        objectiveScore: null,
      },
    ]);
    fns.openMyHomework.mockResolvedValue({
      id: "h1",
      title: "Cũ",
      note: "",
      opensAt: earlier,
      closesAt: earlier,
      state: "closed",
      showKey: "after_close",
      teacherScore: 9,
      teacherNote: "Tốt",
      objectiveScore: null,
      items: [
        {
          question: { id: "q2", kind: "essay", stem: "Chứng minh", media: null },
          answer: null,
          photos: [{ id: "p", url: "https://x/p.jpg" }],
          key: null,
          explanation: null,
          share: null,
        },
      ],
    });
    render(<StudentHomeworkList token={TOKEN} />);
    expect(await screen.findByText("Điểm 9")).toBeTruthy();
    fireEvent.click(screen.getByText("Cũ"));
    expect(await screen.findByText(/Đã đóng bài/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gửi/ })).toBeNull();
    expect(screen.getByText("Nhận xét: Tốt")).toBeTruthy();
  });
});

describe("teacher homework", () => {
  it("hands out to chosen students only", async () => {
    fns.listHomework.mockResolvedValue([]);
    fns.homeworkRoster.mockResolvedValue([
      { id: "22222222-2222-4222-8222-222222222222", fullName: "Nguyễn Văn An", studentCode: null },
      { id: "33333333-3333-4333-8333-333333333333", fullName: "Trần Thị Bình", studentCode: null },
    ]);
    fns.saveHomework.mockResolvedValue({ id: "new" });
    render(<TeacherHomework userId="u" />);
    await screen.findByText("Chưa có bài tập về nhà nào.");
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: /Giao bài tập mới/ }));
    fireEvent.change(await screen.findByPlaceholderText(/BTVN Bài 11/), {
      target: { value: "BTVN 1" },
    });
    fireEvent.change(screen.getByLabelText("Lớp"), {
      target: { value: "11111111-1111-4111-8111-111111111111" },
    });
    fireEvent.click(screen.getByLabelText("Chọn từng học sinh"));
    fireEvent.click(await screen.findByLabelText(/Trần Thị Bình/));
    // an essay question typed by hand
    fireEvent.click(screen.getByRole("button", { name: /Câu tự luận/ }));
    fireEvent.change(screen.getByLabelText("Đề bài tự luận"), {
      target: { value: "Chứng minh $a \\ss b$" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lưu câu" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Giao bài$/ })));
    expect(fns.saveHomework).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: "BTVN 1",
        targetAll: false,
        targetIds: ["33333333-3333-4333-8333-333333333333"],
        questions: [
          expect.objectContaining({ stem: "Chứng minh $a \\ss b$", data: { kind: "essay" } }),
        ],
      }),
    });
    // a new homework takes points off those who did not do it, unless the tick is taken off
    await waitFor(() =>
      expect(fns.setHomeworkPenalty).toHaveBeenCalledWith({ data: { id: "new", on: true } }),
    );
  });
});
