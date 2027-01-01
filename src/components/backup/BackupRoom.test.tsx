import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { placeOf, TABLE_NAMES, tablePlace, type StoredFile } from "@/lib/backup/backup";

const take = vi.hoisted(() => ({
  listSite: vi.fn(),
  takeDatabase: vi.fn(),
  takePart: vi.fn(),
}));
vi.mock("./take", async (real) => ({ ...(await real<object>()), ...take }));
vi.mock("@/lib/backup/backup.functions", () => ({}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/exam/classes.functions", () => ({
  listExamClasses: vi.fn(),
  listClassStudents: vi.fn(),
}));
const names = vi.hoisted(() => vi.fn());
vi.mock("@/lib/backup/backup", async (real) => ({ ...(await real<object>()), namesInZip: names }));
const { BackupRoom } = await import("./BackupRoom");

const site: StoredFile[] = (["homework-photos", "hand-marking", "app-data"] as const).map((b) => ({
  bucket: b,
  path: "o/1",
  size: 2048,
  at: "2026-12-30",
}));
beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  take.listSite.mockResolvedValue(site);
  take.takePart.mockResolvedValue([]);
  take.takeDatabase.mockResolvedValue(1);
});

it("takes the database and every part, then only what is left", async () => {
  render(<BackupRoom />);
  fireEvent.click(screen.getByRole("button", { name: "Tải tất cả về máy" }));
  await screen.findByText(/Đã tải 4 gói/, {}, { timeout: 9000 });
  expect(take.takeDatabase).toHaveBeenCalledTimes(1);
  expect(take.takePart.mock.calls.map((c) => c[1])).toEqual([
    expect.stringMatching(/^saoluu-\d{4}-\d\d-\d\d-02-anh-bai-tap\.zip$/),
    expect.stringMatching(/-03-cham-viet-tay\.zip$/),
    expect.stringMatching(/-04-tep-khac\.zip$/),
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Tải phần còn lại" }));
  await waitFor(() => expect(take.takeDatabase).toHaveBeenCalledTimes(2));
  await screen.findByText(/Đã tải 1 gói/);
  expect(take.takePart).toHaveBeenCalledTimes(3);
}, 15_000);

it("a part with files that did not come is not counted as taken", async () => {
  take.takePart.mockResolvedValue([site[0]]);
  render(<BackupRoom />);
  fireEvent.click(screen.getByRole("button", { name: "Xem trước các gói" }));
  const rows = await screen.findAllByRole("button", { name: "Tải" });
  fireEvent.click(rows[1]!);
  await screen.findByText(/1 tệp chưa tải được/);
  expect(screen.getByText(/Đã tải 0\/3/)).toBeTruthy();
});

it("says plainly whether the kept files are all there", async () => {
  const all = new Map([
    ...TABLE_NAMES.map((t) => [tablePlace(t), 1] as const),
    ...site.map((f) => [placeOf(f), f.size] as const),
  ]);
  names.mockResolvedValueOnce(all);
  render(<BackupRoom />);
  const pick = screen.getByLabelText("Chọn các gói đã tải");
  fireEvent.change(pick, { target: { files: [new File(["x"], "a.zip")] } });
  await screen.findByText("Bản sao lưu đủ.");
  names.mockRejectedValueOnce(new Error("hỏng"));
  fireEvent.change(pick, { target: { files: [new File(["x"], "b.zip")] } });
  await screen.findByText("Bản sao lưu chưa đủ.");
  expect(screen.getByText(/b\.zip/)).toBeTruthy();
});
