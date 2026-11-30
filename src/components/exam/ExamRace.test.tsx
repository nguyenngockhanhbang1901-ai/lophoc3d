import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { RaceLane } from "@/lib/exam/exam-race";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const race = vi.fn();
vi.mock("@/lib/exam/assignments.functions", () => ({ assignmentRace: (a: unknown) => race(a) }));

const { ExamRace } = await import("./ExamRace");

const lane = (p: Partial<RaceLane> & { studentId: string }): RaceLane => ({
  fullName: p.studentId,
  status: "in_progress",
  finished: false,
  done: 0,
  total: 10,
  correct: null,
  pace: null,
  workMs: null,
  startedAt: new Date().toISOString(),
  ...p,
});
const board = (mode: "live" | "final", lanes: RaceLane[]) => ({
  mode,
  lanes,
  classSize: 3,
  working: lanes.filter((l) => !l.finished).length,
  finished: lanes.filter((l) => l.finished).length,
  notStarted: 3 - lanes.length,
  state: "open",
  opensAt: new Date().toISOString(),
  closesAt: new Date(Date.now() + 3600_000).toISOString(),
  serverNow: new Date().toISOString(),
});

describe("ExamRace", () => {
  it("shows the lanes in the server's order with the leader crowned, then the podium", async () => {
    race.mockResolvedValueOnce(
      board("live", [
        lane({ studentId: "An", done: 3, pace: 60_000 }),
        lane({ studentId: "Bình", done: 2, pace: 50_000 }),
      ]),
    );
    const { unmount } = render(<ExamRace assignmentId="a1" title="Kiểm tra" />);
    await waitFor(() => expect(screen.getByText("An")).toBeTruthy());
    const names = screen.getAllByRole("progressbar").map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["An: 3/10 câu", "Bình: 2/10 câu"]);
    expect(screen.getByLabelText("Dẫn đầu")).toBeTruthy();
    expect(screen.getByText(/Đường đua trực tiếp/)).toBeTruthy();
    expect(screen.getByText(/Chưa vào/).textContent).toContain("1");
    unmount();

    race.mockResolvedValueOnce(
      board("final", [
        lane({
          studentId: "Bình",
          status: "submitted",
          finished: true,
          done: 10,
          correct: 9,
          workMs: 600_000,
        }),
        lane({
          studentId: "An",
          status: "submitted",
          finished: true,
          done: 10,
          correct: 7,
          workMs: 300_000,
        }),
      ]),
    );
    render(<ExamRace assignmentId="a1" title="Kiểm tra" />);
    await waitFor(() => expect(screen.getByText(/Kết quả chung cuộc/)).toBeTruthy());
    expect(screen.getAllByText("9/10 đúng").length).toBeGreaterThan(0);
  });
});
