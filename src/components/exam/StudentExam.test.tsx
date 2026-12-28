import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DEFAULT_SETTINGS } from "@/lib/exam/assignment";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));

const now = new Date().toISOString();
const later = new Date(Date.now() + 10 * 60_000).toISOString();
const fns = vi.hoisted(() => ({
  assignmentRules: vi.fn(),
  startAttempt: vi.fn(),
  attemptView: vi.fn(),
  attemptQuestion: vi.fn(),
  saveAnswer: vi.fn(),
  submitAttempt: vi.fn(),
  myAssignments: vi.fn(),
  attemptPulse: vi.fn(),
  reportLeave: vi.fn(),
  skipStationStep: vi.fn(),
  prepareAttempt: vi.fn(),
  syncAttempt: vi.fn(),
}));
vi.mock("@/lib/exam/attempt.functions", () => fns);

const { ExamFlow } = await import("./StudentExam");

describe("student exam screens", () => {
  it("needs the rules accepted, opens questions one by one and hands in", async () => {
    fns.assignmentRules.mockResolvedValue({
      id: "a1",
      title: "Kiểm tra 15 phút",
      className: "11A1",
      opensAt: now,
      closesAt: later,
      durationMinutes: 15,
      questionCount: 2,
      partCounts: { mcq: 1, tf: 0, short: 1 },
      state: "open",
      serverNow: now,
      maxAttempts: 1,
      attemptsUsed: 0,
      inProgressId: null,
      settings: DEFAULT_SETTINGS,
      canStart: true,
      blocked: null,
    });
    fns.startAttempt.mockResolvedValue({ attemptId: "t1" });
    fns.attemptView.mockResolvedValue({
      id: "t1",
      title: "Kiểm tra 15 phút",
      status: "in_progress",
      serverNow: now,
      deadlineAt: later,
      kinds: ["mcq", "short"],
      points: [0.25, 0.5],
      reachedIndex: 0,
      answers: [null, null],
      settings: DEFAULT_SETTINGS,
      score: null,
      correctCount: null,
      assignmentId: "a1",
      violationCount: 0,
      disconnectCount: 0,
      editWarned: false,
      drop: null,
      retake: null,
    });
    fns.attemptQuestion.mockImplementation(({ data }: { data: { index: number } }) =>
      Promise.resolve(
        data.index === 0
          ? { kind: "mcq", stem: "Câu hỏi một", media: null, options: ["P1", "P2", "P3", "P4"] }
          : { kind: "short", stem: "Câu hỏi hai", media: null },
      ),
    );
    fns.saveAnswer.mockImplementation(({ data }: { data: { index: number } }) =>
      Promise.resolve({
        reachedIndex: data.index + 1,
        completedAll: data.index === 1,
        editWarning: false,
        status: "in_progress",
        drop: null,
      }),
    );
    fns.submitAttempt.mockResolvedValue({ status: "submitted", score: 7.5, correctCount: 1 });

    render(
      <ExamFlow
        token={"a".repeat(64)}
        assignmentId="a1"
        studentName="Nguyễn Văn An"
        studentUsername="annv0001"
        onExit={() => undefined}
      />,
    );
    const start = await screen.findByRole("button", { name: "Bắt đầu làm bài" });
    expect(screen.getByText(/Quá 3 lần cảnh báo thì bị tự động thu bài/)).toBeTruthy();
    expect((start as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/đã đọc và đồng ý/));
    expect((start as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(start);

    await screen.findByText("Câu hỏi một");
    // the next question is fetched ahead, before the first is answered
    await waitFor(() =>
      expect(fns.attemptQuestion).toHaveBeenCalledWith({
        data: expect.objectContaining({ index: 1 }),
      }),
    );
    expect(screen.queryByText("Câu hỏi hai")).toBeNull();
    expect(fns.startAttempt).toHaveBeenCalledWith({
      data: {
        token: "a".repeat(64),
        assignmentId: "a1",
        acceptRules: true,
        device: expect.stringMatching(/^[0-9a-f]{32}$/),
        local: true,
        sealed: null,
      },
    });
    const next = screen.getByRole("button", { name: /Câu tiếp/ }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "2" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: /P3/ })));
    expect(fns.saveAnswer).toHaveBeenCalledWith({
      data: {
        token: "a".repeat(64),
        attemptId: "t1",
        index: 0,
        answer: { kind: "mcq", choice: 2 },
        device: expect.stringMatching(/^[0-9a-f]{32}$/),
      },
    });
    await waitFor(() => expect(next.disabled).toBe(false));
    fireEvent.click(next);
    await screen.findByText("Câu hỏi hai");
    fireEvent.change(screen.getByPlaceholderText("Nhập đáp án"), { target: { value: "2,5" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Xác nhận" })));
    fireEvent.click(await screen.findByRole("button", { name: /Nộp bài/ }));
    await act(async () =>
      fireEvent.click(screen.getAllByRole("button", { name: "Nộp bài" }).at(-1)!),
    );
    await screen.findByText("Em đã nộp bài");
    // when each question was first on screen goes along, for the teacher's timeline
    const told = [...fns.attemptPulse.mock.calls, ...fns.submitAttempt.mock.calls].flatMap(
      ([a]) => (a as { data: { opens?: { index: number }[] } }).data.opens ?? [],
    );
    expect(told.map((o) => o.index)).toEqual([0, 1]);
    expect(screen.getByText("7,5")).toBeTruthy();
  });

  it("asks Android students to turn chat bubbles off before they can start", async () => {
    const ua = vi
      .spyOn(navigator, "userAgent", "get")
      .mockReturnValue("Mozilla/5.0 (Linux; Android 14; SM-A155F) Chrome/140 Mobile Safari/537.36");
    fns.assignmentRules.mockResolvedValue({
      id: "a1",
      title: "Kiểm tra 15 phút",
      className: "11A1",
      opensAt: now,
      closesAt: later,
      durationMinutes: 15,
      questionCount: 1,
      partCounts: { mcq: 1, tf: 0, short: 0 },
      state: "open",
      serverNow: now,
      maxAttempts: 1,
      attemptsUsed: 0,
      inProgressId: null,
      settings: DEFAULT_SETTINGS,
      canStart: true,
      blocked: null,
    });
    render(
      <ExamFlow
        token={"a".repeat(64)}
        assignmentId="a1"
        studentName="An"
        studentUsername="an0001"
        onExit={() => undefined}
      />,
    );
    const start = await screen.findByRole<HTMLButtonElement>("button", { name: "Bắt đầu làm bài" });
    fireEvent.click(screen.getByLabelText(/đồng ý với các quy tắc/));
    expect(start.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Em đã tắt bong bóng chat."));
    expect(start.disabled).toBe(false);
    ua.mockRestore();
  });

  it("covers the paper when the student leaves, warns on edits and offers a new exam when cancelled", async () => {
    const base = {
      id: "t2",
      title: "Kiểm tra",
      serverNow: now,
      deadlineAt: later,
      kinds: ["mcq"],
      points: [1],
      reachedIndex: 1,
      settings: DEFAULT_SETTINGS,
      score: null,
      correctCount: null,
      assignmentId: "a1",
      violationCount: 0,
      disconnectCount: 0,
      editWarned: false,
      drop: null,
    };
    fns.assignmentRules.mockResolvedValue({
      id: "a1",
      title: "Kiểm tra",
      className: "",
      opensAt: now,
      closesAt: later,
      durationMinutes: 15,
      questionCount: 1,
      partCounts: { mcq: 1, tf: 0, short: 0 },
      state: "open",
      serverNow: now,
      maxAttempts: 1,
      attemptsUsed: 0,
      inProgressId: "t2",
      settings: DEFAULT_SETTINGS,
      canStart: true,
      blocked: null,
    });
    fns.startAttempt.mockResolvedValueOnce({ attemptId: "t2" });
    fns.attemptView.mockResolvedValueOnce({
      ...base,
      status: "in_progress",
      answers: [{ kind: "mcq", choice: 0 }],
      retake: null,
    });
    fns.attemptQuestion.mockResolvedValue({
      kind: "mcq",
      stem: "Câu duy nhất",
      media: null,
      options: ["A1", "A2", "A3", "A4"],
    });
    fns.reportLeave.mockResolvedValue({ violationCount: 1, maxWarnings: 3, status: "in_progress" });

    render(
      <ExamFlow
        token={"a".repeat(64)}
        assignmentId="a1"
        studentName="An"
        studentUsername="an0001"
        onExit={() => undefined}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Làm tiếp" }));
    await screen.findByText("Câu duy nhất");

    // switching away covers the paper and counts once, however many events fire
    await act(async () => {
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("blur"));
    });
    expect(await screen.findByText("Em đã rời khỏi bài thi")).toBeTruthy();
    expect(fns.reportLeave).toHaveBeenCalledTimes(1);
    await screen.findByText(/lần cảnh báo thứ 1/);
    fireEvent.click(screen.getByRole("button", { name: "Tiếp tục làm bài" }));
    expect(screen.queryByText("Em đã rời khỏi bài thi")).toBeNull();

    // a chat bubble that takes the focus without any event counts too
    const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    await act(async () => void (await new Promise((r) => setTimeout(r, 400))));
    focus.mockReturnValue(false);
    await screen.findByText("Em đã rời khỏi bài thi", {}, { timeout: 2_500 });
    expect(fns.reportLeave).toHaveBeenCalledTimes(2);
    focus.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Tiếp tục làm bài" }));
    focus.mockRestore();

    // changing answers after finishing: one warning, then the attempt is cancelled
    fns.saveAnswer.mockResolvedValueOnce({
      reachedIndex: 1,
      completedAll: true,
      editWarning: true,
      status: "in_progress",
      drop: null,
    });
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: /A2/ })));
    expect(await screen.findByText("Bài thi có dấu hiệu gian lận")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tôi đã hiểu" }));

    fns.saveAnswer.mockResolvedValueOnce({
      reachedIndex: 1,
      completedAll: true,
      editWarning: false,
      status: "cancelled_edit",
      drop: null,
    });
    fns.attemptView.mockResolvedValueOnce({
      ...base,
      status: "cancelled_edit",
      answers: [],
      retake: { allowed: true, reason: null },
    });
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: /A3/ })));
    expect(await screen.findByText("Lượt làm bị hủy do sửa đáp án")).toBeTruthy();

    fns.startAttempt.mockResolvedValueOnce({ attemptId: "t3" });
    fns.attemptView.mockResolvedValueOnce({
      ...base,
      id: "t3",
      status: "in_progress",
      reachedIndex: 0,
      answers: [null],
      retake: null,
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Làm đề mới/ })));
    await screen.findByText("Câu duy nhất");
    expect(fns.attemptView).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ attemptId: "t3" }),
    });
  });

  it("shows the đúng/sai statements one at a time, a then b then c then d", async () => {
    fns.assignmentRules.mockResolvedValue({
      id: "a3",
      title: "Đúng sai",
      className: "11A1",
      opensAt: now,
      closesAt: later,
      durationMinutes: 15,
      questionCount: 1,
      partCounts: { mcq: 0, tf: 1, short: 0 },
      state: "open",
      serverNow: now,
      maxAttempts: 1,
      attemptsUsed: 0,
      inProgressId: null,
      settings: DEFAULT_SETTINGS,
      canStart: true,
      blocked: null,
    });
    fns.startAttempt.mockResolvedValue({ attemptId: "t3" });
    fns.attemptView.mockResolvedValue({
      id: "t3",
      title: "Đúng sai",
      status: "in_progress",
      serverNow: now,
      deadlineAt: later,
      kinds: ["tf"],
      points: [1],
      reachedIndex: 0,
      answers: [null],
      settings: DEFAULT_SETTINGS,
      score: null,
      correctCount: null,
      assignmentId: "a3",
      violationCount: 0,
      disconnectCount: 0,
      editWarned: false,
      drop: null,
      retake: null,
    });
    fns.attemptQuestion.mockResolvedValue({
      kind: "tf",
      stem: "Cho hàm số",
      media: null,
      statements: ["Ý một", "Ý hai", "Ý ba", "Ý bốn"],
    });
    fns.saveAnswer.mockResolvedValue({
      reachedIndex: 0,
      completedAll: false,
      editWarning: false,
      status: "in_progress",
      drop: null,
    });
    render(
      <ExamFlow
        token={"a".repeat(64)}
        assignmentId="a3"
        studentName="An"
        studentUsername="an"
        onExit={() => undefined}
      />,
    );
    fireEvent.click(await screen.findByLabelText(/đã đọc và đồng ý/));
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu làm bài" }));
    await screen.findByText("Ý một");
    expect(screen.queryByText("Ý hai")).toBeNull();
    const letter = (l: string) => screen.getByRole("button", { name: l }) as HTMLButtonElement;
    expect(letter("b").disabled).toBe(true);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Đúng" })));
    await screen.findByText("Ý hai");
    expect(screen.queryByText("Ý một")).toBeNull();
    expect(letter("b").disabled).toBe(false);
    expect(letter("c").disabled).toBe(true);
    fireEvent.click(letter("a"));
    expect(screen.getByText("Ý một")).toBeTruthy();
  });

  it("sends one save at a time per question, the newest answer last", async () => {
    vi.clearAllMocks();
    fns.assignmentRules.mockResolvedValue({
      id: "a1",
      title: "Kiểm tra",
      className: "11A1",
      opensAt: now,
      closesAt: later,
      durationMinutes: 15,
      questionCount: 1,
      partCounts: { mcq: 1, tf: 0, short: 0 },
      state: "open",
      serverNow: now,
      maxAttempts: 1,
      attemptsUsed: 0,
      inProgressId: "t1",
      settings: DEFAULT_SETTINGS,
      canStart: true,
      blocked: null,
    });
    fns.startAttempt.mockResolvedValue({ attemptId: "t1" });
    fns.attemptView.mockResolvedValue({
      id: "t1",
      title: "Kiểm tra",
      status: "in_progress",
      serverNow: now,
      deadlineAt: later,
      kinds: ["mcq"],
      points: [10],
      reachedIndex: 0,
      answers: [null],
      settings: DEFAULT_SETTINGS,
      score: null,
      correctCount: null,
      assignmentId: "a1",
      violationCount: 0,
      disconnectCount: 0,
      editWarned: false,
      drop: null,
      retake: null,
    });
    fns.attemptQuestion.mockResolvedValue({
      kind: "mcq",
      stem: "Câu một",
      media: null,
      options: ["P1", "P2", "P3", "P4"],
    });
    let running = 0;
    let most = 0;
    const release: (() => void)[] = [];
    fns.saveAnswer.mockImplementation(() => {
      running++;
      most = Math.max(most, running);
      return new Promise((res) =>
        release.push(() => {
          running--;
          res({
            reachedIndex: 1,
            completedAll: true,
            editWarning: false,
            status: "in_progress",
            drop: null,
          });
        }),
      );
    });
    render(
      <ExamFlow
        token={"a".repeat(64)}
        assignmentId="a1"
        studentName="An"
        studentUsername="an0001"
        onExit={() => undefined}
      />,
    );
    const go = await screen.findByRole("button", { name: /Làm tiếp|Bắt đầu làm bài/ });
    const agree = screen.queryByLabelText(/đã đọc và đồng ý/);
    if (agree) fireEvent.click(agree);
    fireEvent.click(go);
    await screen.findByText("Câu một");
    // A, then B, then C while the first save is still on its way
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: /P1/ })));
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: /P2/ })));
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: /P3/ })));
    expect(fns.saveAnswer).toHaveBeenCalledTimes(1);
    await act(async () => release.shift()!());
    await waitFor(() => expect(fns.saveAnswer).toHaveBeenCalledTimes(2));
    await act(async () => release.shift()!());
    const sent = fns.saveAnswer.mock.calls.map(
      (c) => (c[0] as { data: { answer: { choice: number } } }).data.answer.choice,
    );
    expect(sent).toEqual([0, 2]);
    expect(most).toBe(1);
  });
  it("shows the next question at once, before the server has stored the answer", async () => {
    fns.attemptView.mockResolvedValue({
      id: "t9",
      title: "Kiểm tra",
      status: "in_progress",
      serverNow: now,
      deadlineAt: later,
      kinds: ["mcq", "mcq", "mcq"],
      points: [1, 1, 1],
      reachedIndex: 0,
      answers: [null, null, null],
      settings: DEFAULT_SETTINGS,
      score: null,
      correctCount: null,
      assignmentId: "a1",
      violationCount: 0,
      disconnectCount: 0,
      editWarned: false,
      drop: null,
      retake: null,
    });
    fns.attemptQuestion.mockReset();
    fns.attemptQuestion.mockImplementation(({ data }: { data: { index: number } }) =>
      Promise.resolve({
        kind: "mcq",
        stem: `Đề số ${data.index + 1}`,
        media: null,
        options: ["P1", "P2", "P3", "P4"],
      }),
    );
    const saves: ((v: unknown) => void)[] = [];
    fns.saveAnswer.mockReset();
    fns.saveAnswer.mockImplementation(
      ({ data }: { data: { index: number } }) =>
        new Promise((res) =>
          saves.push(() =>
            res({
              reachedIndex: data.index + 1,
              completedAll: false,
              editWarning: false,
              status: "in_progress",
              drop: null,
            }),
          ),
        ),
    );
    fns.attemptPulse.mockResolvedValue({ status: "in_progress", serverNow: now, drop: null });
    fns.startAttempt.mockResolvedValueOnce({ attemptId: "t9" });
    fns.assignmentRules.mockResolvedValue({
      id: "a1",
      title: "Kiểm tra",
      className: "",
      opensAt: now,
      closesAt: later,
      durationMinutes: 15,
      questionCount: 3,
      partCounts: { mcq: 3, tf: 0, short: 0 },
      state: "open",
      serverNow: now,
      maxAttempts: 1,
      attemptsUsed: 0,
      inProgressId: "t9",
      settings: DEFAULT_SETTINGS,
      canStart: true,
      blocked: null,
    });
    render(
      <ExamFlow
        token={"a".repeat(64)}
        assignmentId="a1"
        studentName="An"
        studentUsername="an"
        onExit={() => undefined}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Làm tiếp|Bắt đầu làm bài/ }));
    await screen.findByText("Đề số 1");
    await waitFor(() => expect(fns.attemptQuestion).toHaveBeenCalledTimes(2));
    // only one question ahead is ever asked for
    expect(fns.attemptQuestion.mock.calls.map((c) => c[0].data.index)).toEqual([0, 1]);
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: /P2/ })));
    const next = screen.getByRole("button", { name: /Câu tiếp/ }) as HTMLButtonElement;
    expect(next.disabled).toBe(false); // the save has not come back yet
    fireEvent.click(next);
    expect(screen.getByText("Đề số 2")).toBeTruthy();
    // answering question 2 waits for question 1's save, so the server sees them in order
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: /P3/ })));
    expect(fns.saveAnswer).toHaveBeenCalledTimes(1);
    await act(async () => saves.shift()!(undefined));
    await waitFor(() => expect(fns.saveAnswer).toHaveBeenCalledTimes(2));
    expect(fns.saveAnswer.mock.calls[1]![0].data.index).toBe(1);
    // the server has opened question 2, so question 3 is fetched ahead
    await waitFor(() =>
      expect(fns.attemptQuestion.mock.calls.map((c) => c[0].data.index)).toContain(2),
    );
  });
  it("chạy trạm: shows the question the clock has reached, with its own countdown, and no way back", async () => {
    vi.clearAllMocks();
    const start = new Date(Date.now() - 12_000).toISOString();
    fns.assignmentRules.mockResolvedValue({
      id: "a1",
      title: "Chạy trạm",
      className: "11A1",
      opensAt: now,
      closesAt: later,
      durationMinutes: 1,
      stationSeconds: 30,
      questionCount: 2,
      partCounts: { mcq: 1, tf: 1, short: 0 },
      state: "open",
      serverNow: now,
      maxAttempts: 1,
      attemptsUsed: 0,
      inProgressId: "t2",
      settings: DEFAULT_SETTINGS,
      canStart: true,
      blocked: null,
    });
    fns.startAttempt.mockResolvedValue({ attemptId: "t2" });
    fns.attemptView.mockResolvedValue({
      id: "t2",
      title: "Chạy trạm",
      status: "in_progress",
      serverNow: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 18_000).toISOString(),
      kinds: ["mcq", "tf"],
      points: [0.25, 1],
      reachedIndex: 1,
      answers: [{ kind: "mcq", choice: 0 }, null],
      settings: DEFAULT_SETTINGS,
      score: null,
      correctCount: null,
      assignmentId: "a1",
      violationCount: 0,
      disconnectCount: 0,
      editWarned: false,
      drop: null,
      retake: null,
      // question 1: 10 s; question 2: statements of 5 s each → 12 s in, statement a of question 2
      station: { seconds: [[10], [5, 5, 5, 5]], startedAt: start },
    });
    fns.attemptQuestion.mockImplementation(({ data }: { data: { index: number } }) =>
      Promise.resolve(
        data.index === 0
          ? { kind: "mcq", stem: "Câu một", media: null, options: ["P1", "P2", "P3", "P4"] }
          : { kind: "tf", stem: "Câu hai", media: null, statements: ["S1", "S2", "S3", "S4"] },
      ),
    );
    fns.saveAnswer.mockResolvedValue({
      reachedIndex: 1,
      completedAll: false,
      editWarning: false,
      status: "in_progress",
      drop: null,
    });
    render(
      <ExamFlow
        token={"a".repeat(64)}
        assignmentId="a1"
        studentName="Nguyễn Văn An"
        studentUsername="annv0001"
        onExit={() => undefined}
      />,
    );
    expect(await screen.findByText(/kiểu chạy trạm/)).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Làm tiếp" }));
    await screen.findByText("Câu hai");
    expect(screen.getByText("S1")).toBeTruthy();
    expect(screen.getByText(/Câu 2\/2, ý a: tự chuyển sau/)).toBeTruthy();
    // no going back to question 1, no "next" or hand-in button: the clock moves on
    expect((screen.getByRole("button", { name: "1" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /Câu tiếp/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Quay lại/ })).toBeNull();
    // statement b is not open yet
    expect((screen.getByRole("button", { name: "b" }) as HTMLButtonElement).disabled).toBe(true);
    const skip = screen.getByRole("button", { name: /Sang ý tiếp/ }) as HTMLButtonElement;
    expect(skip.disabled).toBe(true);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Đúng" })));
    expect(fns.saveAnswer).toHaveBeenCalledWith({
      data: expect.objectContaining({
        index: 1,
        answer: { kind: "tf", choices: [true, null, null, null] },
      }),
    });
    // answered: the student may move on to statement b at once
    fns.skipStationStep.mockResolvedValue({
      status: "in_progress",
      serverNow: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 15_000).toISOString(),
      reachedIndex: 1,
      station: { seconds: [[10], [2, 5, 5, 5]], startedAt: start },
    });
    await waitFor(() => expect(skip.disabled).toBe(false));
    await act(async () => fireEvent.click(skip));
    expect(fns.skipStationStep).toHaveBeenCalledWith({
      data: expect.objectContaining({ attemptId: "t2", stepNo: 1 }),
    });
    await screen.findByText(/Câu 2\/2, ý b: tự chuyển sau/);
    expect(screen.getByText("S2")).toBeTruthy();

    // a save that never comes back (phone network) does not lock the button: the answer goes
    // with the request to move on, which is sent again when it gets lost
    fns.saveAnswer.mockImplementation(() => new Promise(() => undefined));
    fns.skipStationStep.mockReset();
    fns.skipStationStep.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fns.skipStationStep.mockResolvedValue({
      status: "in_progress",
      serverNow: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 10_000).toISOString(),
      reachedIndex: 1,
      station: { seconds: [[10], [2, 0.5, 5, 5]], startedAt: start },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sai" })));
    fireEvent.click(screen.getByRole("button", { name: /Sang ý tiếp/ }));
    await screen.findByText(/Câu 2\/2, ý c: tự chuyển sau/, {}, { timeout: 4500 });
    expect(fns.skipStationStep).toHaveBeenCalledTimes(2);
    expect(fns.skipStationStep).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        stepNo: 2,
        answer: { kind: "tf", choices: [true, false, null, null] },
      }),
    });
  });

  it("chạy trạm: a typed answer goes along with the first tap; a busy server is tried again", async () => {
    vi.clearAllMocks();
    const start = new Date(Date.now() - 1_000).toISOString();
    const station = (first: number) => ({ seconds: [[first], [60]], startedAt: start });
    fns.attemptView.mockResolvedValue({
      id: "t3",
      title: "Chạy trạm",
      status: "in_progress",
      serverNow: new Date().toISOString(),
      deadlineAt: later,
      kinds: ["short", "mcq"],
      points: [0.5, 0.25],
      reachedIndex: 0,
      answers: [null, null],
      settings: DEFAULT_SETTINGS,
      score: null,
      correctCount: null,
      assignmentId: "a1",
      violationCount: 0,
      disconnectCount: 0,
      editWarned: false,
      drop: null,
      retake: null,
      station: station(60),
    });
    fns.startAttempt.mockResolvedValue({ attemptId: "t3" });
    fns.attemptQuestion.mockImplementation(({ data }: { data: { index: number } }) =>
      Promise.resolve(
        data.index === 0
          ? { kind: "short", stem: "Câu điền số", media: null }
          : { kind: "mcq", stem: "Câu chọn", media: null, options: ["P1", "P2", "P3", "P4"] },
      ),
    );
    fns.saveAnswer.mockResolvedValue({
      reachedIndex: 0,
      completedAll: false,
      editWarning: false,
      status: "in_progress",
      drop: null,
    });
    fns.skipStationStep.mockReset();
    fns.skipStationStep.mockRejectedValueOnce(new Error("Internal Server Error"));
    fns.skipStationStep.mockImplementation(() =>
      Promise.resolve({
        status: "in_progress",
        serverNow: new Date().toISOString(),
        deadlineAt: later,
        reachedIndex: 1,
        station: station(0.5),
      }),
    );
    render(
      <ExamFlow
        token={"a".repeat(64)}
        assignmentId="a1"
        studentName="Nguyễn Văn An"
        studentUsername="annv0001"
        onExit={() => undefined}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Làm tiếp" }));
    await screen.findByText("Câu điền số");
    const skip = screen.getByRole("button", { name: /Sang câu tiếp/ }) as HTMLButtonElement;
    expect(skip.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Nhập đáp án"), { target: { value: "2,5" } });
    expect(skip.disabled).toBe(false);
    fireEvent.click(skip);
    await screen.findByText("Câu chọn", {}, { timeout: 4000 });
    expect(fns.skipStationStep).toHaveBeenCalledTimes(2);
    expect(fns.skipStationStep).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ stepNo: 0, answer: { kind: "short", text: "2,5" } }),
    });
  });

  it("chạy trạm: the question on screen is always the one whose time is running", async () => {
    vi.clearAllMocks();
    // a clock that moves on between any two looks at it: a question may open at any moment,
    // also between the drawing of the screen and what follows it
    let t = Date.now();
    const clock = vi.spyOn(Date, "now").mockImplementation(() => (t += 1));
    const begin = Date.now();
    const total = 6;
    const seconds = Array.from({ length: total }, () => [60]);
    const station = () => ({
      seconds: seconds.map((s) => [...s]),
      startedAt: new Date(begin).toISOString(),
    });
    fns.attemptView.mockResolvedValue({
      id: "t4",
      title: "Chạy trạm",
      status: "in_progress",
      serverNow: new Date(begin).toISOString(),
      deadlineAt: later,
      kinds: seconds.map(() => "mcq"),
      points: seconds.map(() => 1),
      reachedIndex: 0,
      answers: seconds.map(() => null),
      settings: DEFAULT_SETTINGS,
      score: null,
      correctCount: null,
      assignmentId: "a1",
      violationCount: 0,
      disconnectCount: 0,
      editWarned: false,
      drop: null,
      retake: null,
      station: station(),
    });
    fns.startAttempt.mockResolvedValue({ attemptId: "t4" });
    fns.attemptQuestion.mockImplementation(({ data }: { data: { index: number } }) =>
      Promise.resolve({
        kind: "mcq",
        stem: `Nội dung ${data.index + 1}`,
        media: null,
        options: ["P1", "P2", "P3", "P4"],
      }),
    );
    fns.saveAnswer.mockResolvedValue({
      reachedIndex: 0,
      completedAll: false,
      editWarning: false,
      status: "in_progress",
      drop: null,
    });
    fns.skipStationStep.mockReset();
    let step = 0;
    // as a paper running on the phone answers: at once, by the same clock as the screen
    fns.skipStationStep.mockImplementation(async () => {
      const at = Date.now();
      const before = seconds.slice(0, step).reduce((n, s) => n + s[0]! * 1000, 0);
      // the question ends a few moments ahead of the screen's own clock
      seconds[step] = [(at + step - begin - before) / 1000];
      step += 1;
      return {
        status: "in_progress",
        serverNow: new Date(at).toISOString(),
        deadlineAt: later,
        reachedIndex: step,
        station: station(),
      };
    });
    try {
      render(
        <ExamFlow
          token={"a".repeat(64)}
          assignmentId="a1"
          studentName="Nguyễn Văn An"
          studentUsername="annv0001"
          onExit={() => undefined}
        />,
      );
      fireEvent.click(await screen.findByRole("button", { name: "Làm tiếp" }));
      for (let n = 1; n < total; n++) {
        await screen.findByText(`Nội dung ${n}`);
        await act(async () => fireEvent.click(screen.getByRole("radio", { name: /P2/ })));
        await act(async () => fireEvent.click(screen.getByRole("button", { name: /Sang câu/ })));
        await screen.findByText(`Nội dung ${n + 1}`, {}, { timeout: 1500 });
        // its answer is taken
        expect(screen.getByRole("radio", { name: /P2/ }).getAttribute("aria-checked")).toBe(
          "false",
        );
      }
    } finally {
      clock.mockRestore();
    }
  }, 20_000);

  it("gets the paper by itself while the rules are read, and again when the network drops it", async () => {
    vi.clearAllMocks();
    fns.assignmentRules
      .mockReset()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue({
        id: "a9",
        title: "Bài mạng yếu",
        className: "11A1",
        opensAt: now,
        closesAt: later,
        durationMinutes: 15,
        questionCount: 1,
        partCounts: { mcq: 1, tf: 0, short: 0 },
        state: "open",
        serverNow: now,
        maxAttempts: 1,
        attemptsUsed: 0,
        inProgressId: null,
        settings: DEFAULT_SETTINGS,
        canStart: true,
        blocked: null,
        mix: "đề.1",
      });
    fns.prepareAttempt
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue({ paper: { mix: "đề.1", sealed: "s", body: "b" } });
    render(
      <ExamFlow
        token={"a".repeat(64)}
        assignmentId="a9"
        studentName="Nguyễn Văn An"
        studentUsername="annv0009"
        onExit={() => undefined}
      />,
    );
    await screen.findByText("Bài mạng yếu", {}, { timeout: 4000 });
    await screen.findByText(/Đã trộn đề xong/, {}, { timeout: 6000 });
    expect(fns.prepareAttempt).toHaveBeenCalledTimes(2);
  }, 15_000);
});
