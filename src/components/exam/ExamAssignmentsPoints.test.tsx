import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/exam/assignment";

const fns = vi.hoisted(() => ({
  listAssignments: vi.fn(),
  saveAssignment: vi.fn(),
  setGradebookLink: vi.fn(),
  gradebookTargets: vi.fn(),
}));
vi.mock("@/lib/exam/essay.functions", () => ({ essayStates: async () => ({}) }));
vi.mock("@/lib/push/push.functions", () => ({ remindExam: vi.fn() }));
vi.mock("@/lib/homework/homework.functions", () => ({
  deleteHomework: vi.fn(),
  saveCorrection: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/components/homework/AutoMarkTick", () => ({
  AutoMarkTick: () => null,
  useAutoPicks: () => ({ picked: new Set(), set: async () => {}, error: "", reload: () => {} }),
}));
vi.mock("@/components/homework/PenaltyTick", () => ({
  PenaltyTick: () => null,
  usePenaltyPicks: () => ({
    picked: new Set(),
    lists: {},
    set: async () => {},
    error: "",
    reload: () => {},
  }),
}));
vi.mock("@/lib/exam/assignments.functions", () => ({
  ...fns,
  assignmentReport: vi.fn(),
  assignmentResults: vi.fn(),
  attemptDetail: vi.fn(),
  deleteAssignment: vi.fn(),
  closeNow: vi.fn(),
  grantRetake: vi.fn(),
  openNow: vi.fn(),
  revokeRetake: vi.fn(),
  assignmentRace: vi.fn(),
  assignmentQuestionStats: vi.fn(),
}));
const cls = vi.hoisted(() => ({
  listExamClasses: vi.fn(),
  listClassStudents: vi.fn(),
}));
vi.mock("@/lib/exam/classes.functions", () => cls);
vi.mock("@/lib/exam/matrix-store", () => ({
  listMatrices: vi.fn().mockResolvedValue([
    { id: "m1", title: "Đề Word", slots: [], purpose: "word_exam" },
    {
      id: "m2",
      title: "Ma trận 15 phút",
      purpose: "bank",
      slots: [
        { bankId: "b", kind: "mcq", level: null, points: 0.25 },
        { bankId: "b", kind: "mcq", level: null, points: 0.25 },
        { bankId: "b", kind: "tf", level: null, points: 1 },
      ],
    },
    {
      id: "m3",
      title: "Đề cuối kì có tự luận",
      purpose: "word_exam",
      slots: [{ bankId: "w", kind: "mcq", level: "nb", points: 7, questionId: "q1" }],
    },
  ]),
}));
vi.mock("./WordExams", () => ({ WordExams: () => null }));
vi.mock("./PaperExam", () => ({ PaperPrint: () => null, PaperScanner: () => null }));
vi.mock("@/lib/exam/paper.functions", () => ({ paperScanPhoto: async () => ({ url: null }) }));
vi.mock("@/lib/exam/word-exam.functions", () => ({
  getSlotQuestions: vi.fn().mockResolvedValue([]),
  getWordExamEssay: vi.fn().mockResolvedValue({ points: 3, count: 4 }),
}));

const { ExamAssignments } = await import("./ExamAssignments");

const assignment = {
  id: "a1",
  classId: "c1",
  className: "11A1",
  matrixId: "m1",
  title: "Kiểm tra 15 phút",
  opensAt: "2026-12-01T01:00:00.000Z",
  closesAt: "2026-12-01T02:00:00.000Z",
  durationMinutes: 15,
  maxAttempts: 1,
  questionCount: 3,
  settings: DEFAULT_SETTINGS,
  state: "closed",
  studentCount: 40,
  startedCount: 40,
  finishedCount: 40,
  workingCount: 0,
  locked: true,
  slots: [
    { kind: "mcq", points: 3, statementPoints: null },
    { kind: "mcq", points: 3, statementPoints: null },
    { kind: "tf", points: 4, statementPoints: null },
  ],
};

beforeEach(() => {
  cls.listExamClasses.mockResolvedValue([
    { id: "c1", name: "11A1", studentCount: 40, archived: false },
  ]);
  cls.listClassStudents.mockResolvedValue([]);
  fns.listAssignments.mockResolvedValue({ serverNow: "", assignments: [assignment] });
  fns.saveAssignment.mockResolvedValue({ id: "a1", regraded: 40 });
  fns.gradebookTargets.mockResolvedValue([
    {
      id: "b1",
      label: "Toán · HKI · 2026-2027",
      columns: [
        { key: "tx1", label: "TX1" },
        { key: "gk", label: "GK" },
        { key: "tx2", label: "TX2", subs: ["2.1", "2.2"] },
      ],
    },
  ]);
  fns.setGradebookLink.mockResolvedValue({
    written: 38,
    column: "TX3",
    addedColumn: true,
    withdrawn: { cells: 28, columns: ["O5"] },
  });
});

describe("assignment points and Lấy điểm", () => {
  it("changes the points of an exam already taken and reports the regrade", async () => {
    render(<ExamAssignments userId="t" />);
    fireEvent.click(await screen.findByTitle("Sửa"));
    expect(screen.getByText(/mọi bài đã nộp được chấm lại/)).toBeTruthy();
    // given with the THPT rule: untick it, then make Phần I worth 6
    fireEvent.click(screen.getByLabelText(/Tính theo THPT/));
    fireEvent.change(screen.getByLabelText(/^Tổng điểm Phần I –/), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Câu 1 ý d"), { target: { value: "2" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Lưu" })));
    const sent = fns.saveAssignment.mock.calls[0]![0].data;
    expect(sent.slotPoints).toEqual([
      { points: 3, statementPoints: null },
      { points: 3, statementPoints: null },
      { points: 5, statementPoints: [1, 1, 1, 2] },
    ]);
    expect(sent.settings.scale).toBe(11);
    expect(await screen.findByText(/chấm lại 40 bài làm/)).toBeTruthy();
  });

  it("links an assignment to a gradebook column", async () => {
    render(<ExamAssignments userId="t" />);
    fireEvent.click(await screen.findByLabelText(/Lấy điểm vào sổ điểm/));
    await waitFor(() => expect(screen.getByText("Toán · HKI · 2026-2027")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Cột điểm"), { target: { value: "gk" } });
    fireEvent.click(screen.getByLabelText(/Chỉ lấy điểm cao hơn/));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Lấy điểm" })));
    expect(fns.setGradebookLink).toHaveBeenCalledWith({
      data: { id: "a1", target: { bookId: "b1", column: "gk", mode: "max", slot: null } },
    });
    expect(await screen.findByText(/ghi 38 điểm/)).toBeTruthy();
  });

  it("turns the scores into điểm cộng / trừ by steps instead of a mark", async () => {
    render(<ExamAssignments userId="t" />);
    fireEvent.click(await screen.findByLabelText(/Lấy điểm vào sổ điểm/));
    await waitFor(() => expect(screen.getByText("Toán · HKI · 2026-2027")).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/Đổi thành điểm cộng/));
    expect(screen.queryByLabelText("Cột điểm")).toBeNull();
    fireEvent.change(screen.getByLabelText("Khoảng 1: số điểm"), { target: { value: "1.5" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Lưu cộng/trừ" })));
    const sent = fns.setGradebookLink.mock.calls.at(-1)![0].data;
    expect(sent.target).toBeNull();
    expect(sent.bonus.bookId).toBe("b1");
    expect(sent.bonus.tiers.map((t: { points: number }) => t.points)).toEqual([1.5, -1]);
    expect(await screen.findByText(/Đã tính cho 38 em có điểm/)).toBeTruthy();
    expect(screen.getByText(/Đã gỡ 28 điểm của bài này khỏi cột O5/)).toBeTruthy();
  });

  it("chooses the TX column automatically by default", async () => {
    render(<ExamAssignments userId="t" />);
    fireEvent.click(await screen.findByLabelText(/Lấy điểm vào sổ điểm/));
    await waitFor(() => expect(screen.getByText("Toán · HKI · 2026-2027")).toBeTruthy());
    expect((screen.getByLabelText("Cột điểm") as HTMLSelectElement).value).toBe("auto");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Lấy điểm" })));
    expect(fns.setGradebookLink).toHaveBeenCalledWith({
      data: { id: "a1", target: { bookId: "b1", column: "auto", mode: "replace", slot: null } },
    });
    expect(await screen.findByText(/vào cột TX3 \(cột mới vừa thêm vào sổ\)/)).toBeTruthy();
  });

  it("opens a new assignment of a matrix from “Tạo đề thi” with its points editable", async () => {
    window.history.replaceState(null, "", "/giao-bai?taoDe=m2");
    render(<ExamAssignments userId="t" />);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(window.location.search).toBe("");
    fireEvent.change(screen.getByLabelText(/^Tổng điểm Phần I –/), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText(/^Tổng điểm Phần II/), { target: { value: "4" } });
    fireEvent.click(screen.getByLabelText(/Tính theo THPT/));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Giao bài" })));
    const sent = fns.saveAssignment.mock.calls.at(-1)![0].data;
    expect(sent.matrixId).toBe("m2");
    expect(sent.slotPoints).toEqual([
      { points: 3, statementPoints: null },
      { points: 3, statementPoints: null },
      { points: 4, statementPoints: [1, 1, 1, 1] },
    ]);
    expect(sent.settings.scale).toBe(10);
  });

  it("gives a Word exam with tự luận on paper with the file's written part", async () => {
    window.history.replaceState(null, "", "/giao-bai?taoDe=m3");
    render(<ExamAssignments userId="t" />);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(await screen.findByText(/4 câu tự luận lấy sẵn từ file Word/)).toBeTruthy();
    expect((screen.getByLabelText("Hình thức") as HTMLSelectElement).value).toBe("paper");
    // online instead: only the part answered on screen, and the teacher is told so
    fireEvent.change(screen.getByLabelText("Hình thức"), { target: { value: "online" } });
    expect(screen.getByText(/Đề này có 4 câu tự luận/)).toBeTruthy();
    // back to paper: ticking the written part takes the file's points
    fireEvent.change(screen.getByLabelText("Hình thức"), { target: { value: "paper" } });
    fireEvent.click(screen.getByLabelText("Có thêm phần tự luận"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Giao bài" })));
    const sent = fns.saveAssignment.mock.calls.at(-1)![0].data;
    expect(sent.matrixId).toBe("m3");
    expect(sent.settings).toMatchObject({ paper: true, essay: { points: 3 }, scale: 10 });
  });

  it("puts the exam into a sub-score of a column made of them", async () => {
    render(<ExamAssignments userId="t" />);
    fireEvent.click(await screen.findByLabelText(/Lấy điểm vào sổ điểm/));
    await waitFor(() => expect(screen.getByText("Toán · HKI · 2026-2027")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Cột điểm"), { target: { value: "tx2" } });
    // a new sub-score column by default: nothing to merge with
    expect(screen.queryByText("Nếu ô đã có điểm")).toBeNull();
    fireEvent.change(screen.getByLabelText("Ô điểm phụ"), { target: { value: "1" } });
    fireEvent.click(screen.getByLabelText(/Lấy trung bình hai điểm/));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Lấy điểm" })));
    expect(fns.setGradebookLink).toHaveBeenLastCalledWith({
      data: { id: "a1", target: { bookId: "b1", column: "tx2", mode: "avg", slot: 1 } },
    });
  });

  it("gives one exam to students picked in two classes as one assignment per class", async () => {
    cls.listExamClasses.mockResolvedValue([
      { id: "c2", name: "11A2", studentCount: 3, archived: false },
      { id: "c3", name: "11A3", studentCount: 3, archived: false },
    ]);
    const rosters: Record<string, { id: string; fullName: string }[]> = {
      c2: [
        { id: "s21", fullName: "Lê Văn An" },
        { id: "s22", fullName: "Trần Thị Bình" },
      ],
      c3: [
        { id: "s31", fullName: "Phạm Minh Châu" },
        { id: "s32", fullName: "Võ Thị Dung" },
        { id: "s33", fullName: "Đỗ Văn Em" },
      ],
    };
    cls.listClassStudents.mockImplementation(({ data }: { data: { classId: string } }) =>
      Promise.resolve(rosters[data.classId] ?? []),
    );
    window.history.replaceState(null, "", "/giao-bai?taoDe=m2");
    render(<ExamAssignments userId="t" />);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Tổng điểm Phần I –/), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText(/^Tổng điểm Phần II/), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Giao cho"), { target: { value: "students" } });
    fireEvent.change(screen.getByLabelText("Chọn học sinh của lớp"), { target: { value: "c3" } });
    fireEvent.click(await screen.findByLabelText("Giao cho Phạm Minh Châu"));
    fireEvent.click(screen.getByLabelText("Giao cho Đỗ Văn Em"));
    fireEvent.change(screen.getByLabelText("Chọn học sinh của lớp"), { target: { value: "c2" } });
    fireEvent.click(await screen.findByLabelText("Giao cho Trần Thị Bình"));
    expect(screen.getByText(/tạo 2 bài giao/)).toBeTruthy();
    fns.saveAssignment.mockClear();
    fns.saveAssignment.mockResolvedValue({ id: "new" });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Giao bài" })));
    const sent = fns.saveAssignment.mock.calls.map((c) => c[0].data);
    expect(sent.map((d) => [d.classId, d.settings.students])).toEqual([
      ["c3", ["s31", "s33"]],
      ["c2", ["s22"]],
    ]);
    expect(sent.every((d) => d.matrixId === "m2" && !("groups" in d))).toBe(true);
    expect(
      await screen.findByText(/Đã giao 2 bài \(mỗi lớp một bài\) cho 3 học sinh/),
    ).toBeTruthy();
  });

  it("refuses to hand out to picked students when none is picked", async () => {
    window.history.replaceState(null, "", "/giao-bai?taoDe=m2");
    render(<ExamAssignments userId="t" />);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Tổng điểm Phần I –/), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText(/^Tổng điểm Phần II/), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Giao cho"), { target: { value: "students" } });
    fns.saveAssignment.mockClear();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Giao bài" })));
    expect(fns.saveAssignment).not.toHaveBeenCalled();
    expect(screen.getByText("Hãy chọn ít nhất một học sinh.")).toBeTruthy();
  });
});
