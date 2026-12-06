import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const fns = vi.hoisted(() => ({
  deviceClasses: vi.fn(),
  deviceLogs: vi.fn(),
  deleteDeviceLogs: vi.fn(),
  listDevices: vi.fn(),
}));
vi.mock("@/lib/exam/devices.functions", () => ({
  ...fns,
  approveDevice: vi.fn(),
  readDeviceSettings: vi.fn(() => new Promise(() => {})),
  releaseDevices: vi.fn(),
  saveDeviceSettings: vi.fn(),
  unblockDevice: vi.fn(),
}));
import { TeacherDevices } from "./TeacherDevices";

const log = (name: string, classId: string, studentId: string) => ({
  at: "2026-12-06T02:00:00.000Z",
  event: "login",
  reason: "",
  fullName: name,
  className: classId === C1 ? "11A1" : "11A2",
  deviceLabel: "Điện thoại",
  studentId,
  classId,
});

beforeEach(() => {
  window.localStorage.clear();
  fns.deviceClasses.mockResolvedValue([
    { id: C1, name: "11A1" },
    { id: C2, name: "11A2" },
  ]);
  fns.listDevices.mockResolvedValue([]);
  fns.deviceLogs.mockImplementation(({ data }: { data: { classId: string | null } }) =>
    Promise.resolve(
      [
        log("Nguyễn An", C1, "33333333-3333-4333-8333-333333333333"),
        log("Trần Bình", C2, "44444444-4444-4444-8444-444444444444"),
      ].filter((r) => !data.classId || r.classId === data.classId),
    ),
  );
  fns.deleteDeviceLogs.mockResolvedValue({ deleted: 1 });
});

async function openLog() {
  render(<TeacherDevices />);
  const tab = screen.getByRole("tab", { name: "Lịch sử đăng nhập" });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
  await screen.findByText("Trần Bình");
}

describe("Lịch sử đăng nhập", () => {
  it("shows only the chosen class and remembers it", async () => {
    await openLog();
    await waitFor(() =>
      expect(screen.getAllByRole("option", { name: "11A1" }).length).toBeGreaterThan(0),
    );
    fireEvent.change(screen.getByLabelText("Lớp"), { target: { value: C1 } });
    await waitFor(() => expect(screen.queryByText("Trần Bình")).toBeNull());
    expect(screen.getByText("Nguyễn An")).toBeTruthy();
    expect(fns.deviceLogs).toHaveBeenLastCalledWith({
      data: { studentId: null, classId: C1, from: null, to: null },
    });
    expect(window.localStorage.getItem("thiet-bi.lop")).toBe(C1);
  });

  it("deletes one day of the chosen class, or one student's whole history", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await openLog();
    await waitFor(() =>
      expect(screen.getAllByRole("option", { name: "11A2" }).length).toBeGreaterThan(0),
    );
    fireEvent.change(screen.getByLabelText("Lớp"), { target: { value: C2 } });
    await waitFor(() => expect(screen.queryByText("Nguyễn An")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /Xóa lịch sử/ }));
    fireEvent.change(screen.getByLabelText("Ngày cần xóa"), { target: { value: "2026-12-06" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Xóa" })));
    expect(fns.deleteDeviceLogs).toHaveBeenCalledWith({
      data: {
        studentId: null,
        classId: C2,
        from: "2026-12-05T17:00:00.000Z",
        to: "2026-12-06T17:00:00.000Z",
      },
    });
    expect(await screen.findByText("Đã xóa 1 dòng lịch sử đăng nhập.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Xóa lịch sử/ }));
    fireEvent.click(screen.getByLabelText("Theo tên học sinh"));
    fireEvent.change(screen.getByLabelText("Học sinh cần xóa lịch sử"), {
      target: { value: "44444444-4444-4444-8444-444444444444" },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Xóa" })));
    expect(fns.deleteDeviceLogs).toHaveBeenLastCalledWith({
      data: {
        studentId: "44444444-4444-4444-8444-444444444444",
        classId: null,
        from: null,
        to: null,
      },
    });
  });
});
