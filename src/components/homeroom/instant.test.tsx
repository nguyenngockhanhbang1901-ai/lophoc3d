import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { forgetOutbox } from "@/lib/gradebook/outbox";
import { apply, bookSchema, emptyBook, type FeeBook, type Op } from "@/lib/homeroom/fees";

const m = vi.hoisted(() => ({
  change: vi.fn(),
  getFees: vi.fn(),
  record: vi.fn(),
  undo: vi.fn(),
  setCount: vi.fn(),
  day: vi.fn(async () => [] as unknown[]),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@/lib/homeroom/care.functions", () => ({ getFees: m.getFees, changeFees: m.change }));
vi.mock("./HomeroomFrame", () => ({ errorText: (e: Error) => e.message }));
vi.mock("@/lib/gradebook/gradebook.functions", () => ({
  behaviorOfDay: m.day,
  recordBehavior: m.record,
  undoBehavior: m.undo,
  setBehaviorCount: m.setCount,
}));
const { FeesPage } = await import("./FeesPage");
const { BehaviorPanel } = await import("@/components/gradebook/BehaviorPanel");

const AN = "00000000-0000-4000-8000-000000000001";
const BINH = "00000000-0000-4000-8000-000000000002";
const students = [
  { id: AN, fullName: "Nguyễn Văn An", status: "dang_hoc" as const },
  { id: BINH, fullName: "Lê Thị Bình", status: "dang_hoc" as const },
];
const fee = { id: "hoc-phi", name: "Học phí", amount: 300_000, due: null, note: "" };
let server: FeeBook;
const ctx = { cls: { id: "c", name: "11A1" } } as unknown as ComponentProps<typeof FeesPage>;
beforeEach(() => {
  localStorage.clear();
  forgetOutbox();
  vi.clearAllMocks();
  server = bookSchema.parse({ ...emptyBook(), rev: 1, fees: [fee] });
  m.getFees.mockImplementation(async () => ({
    book: server,
    students: students.map((s) => ({ ...s, birthDate: null, studentCode: null, guardian: null })),
  }));
  m.change.mockImplementation(async ({ data }: { data: { ops: Op[] } }) => {
    server = { ...(data.ops as Op[]).reduce<FeeBook>(apply, server), rev: server.rev + 1 };
    return server;
  });
});

describe("tick thu tiền", () => {
  const box = (n: string) => screen.getByRole("checkbox", { name: `Học phí – ${n}` });
  it("hiện ngay khi máy chủ chưa trả lời, các tick gộp một lần gửi", async () => {
    let answer = () => {};
    const go = m.change.getMockImplementation()!;
    m.change.mockImplementation(
      (x: never) => new Promise((r) => (answer = () => r((go as (y: never) => unknown)(x)))),
    );
    render(<FeesPage {...ctx} />);
    await screen.findByText("Học phí", { selector: "button" });
    fireEvent.click(box("Nguyễn Văn An"));
    expect(box("Nguyễn Văn An").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(box("Lê Thị Bình"));
    expect(box("Lê Thị Bình").getAttribute("aria-checked")).toBe("true");
    await waitFor(() => expect(m.change).toHaveBeenCalledTimes(1));
    expect(m.change.mock.calls[0]![0].data.ops).toHaveLength(2);
    // taken back while the first is on its way
    fireEvent.click(box("Lê Thị Bình"));
    expect(box("Lê Thị Bình").getAttribute("aria-checked")).toBe("false");
    await act(async () => answer());
    await waitFor(() => expect(m.change).toHaveBeenCalledTimes(2));
    await act(async () => answer());
    await screen.findByText("Đã lưu");
    expect(box("Nguyễn Văn An").getAttribute("aria-checked")).toBe("true");
    expect(server.pays["hoc-phi"]).toEqual({ [AN]: expect.objectContaining({ paid: 300_000 }) });
  });
  it("mất mạng: tick giữ trên máy, mở lại trang thì gửi tiếp", async () => {
    m.change.mockRejectedValue(new Error("mất mạng"));
    const { unmount } = render(<FeesPage {...ctx} />);
    await screen.findByText("Học phí", { selector: "button" });
    fireEvent.click(box("Nguyễn Văn An"));
    await screen.findByText(/chưa gửi được/);
    expect(box("Nguyễn Văn An").getAttribute("aria-checked")).toBe("true");
    unmount();
    m.change.mockImplementation(async ({ data }: { data: { ops: Op[] } }) => {
      server = { ...(data.ops as Op[]).reduce<FeeBook>(apply, server), rev: server.rev + 1 };
      return server;
    });
    render(<FeesPage {...ctx} />);
    await waitFor(() => expect(server.pays["hoc-phi"]?.[AN]?.paid).toBe(300_000));
    await waitFor(() => expect(localStorage.length).toBe(0));
  });
});

describe("tick phát biểu", () => {
  const count = (n: string) =>
    (screen.getByLabelText(`Số lần Phát biểu – ${n}`) as HTMLInputElement).value;
  const tap = (n: string) => fireEvent.click(screen.getByLabelText(`Phát biểu – ${n}`));
  it("đếm lên ngay từng lần bấm, tải lại sổ một lần sau cùng", async () => {
    const waits: (() => void)[] = [];
    m.undo.mockResolvedValue({ ok: true });
    m.record.mockImplementation(
      ({ data }) =>
        new Promise((r) =>
          waits.push(() =>
            r({ id: data.id, studentId: data.studentId, kind: data.kind, createdAt: "" }),
          ),
        ),
    );
    const done = vi.fn();
    render(<BehaviorPanel classId="c" subject="Toán" roster={students} onRecorded={done} />);
    await act(async () => {});
    tap("Nguyễn Văn An");
    tap("Nguyễn Văn An");
    tap("Lê Thị Bình");
    expect(count("Nguyễn Văn An")).toBe("2");
    expect(count("Lê Thị Bình")).toBe("1");
    // the undo of the last tap waits for it to be recorded, but shows at once
    fireEvent.click(screen.getByText("Hoàn tác"));
    expect(count("Lê Thị Bình")).toBe("");
    expect(done).not.toHaveBeenCalled();
    for (let i = 0; i < 4; i++) await act(async () => waits.splice(0).forEach((f) => f()));
    expect(m.record).toHaveBeenCalledTimes(3);
    expect(m.undo).toHaveBeenCalledTimes(1);
    expect(m.undo.mock.calls[0]![0].data.id).toBe(
      m.record.mock.calls.find((c) => c[0].data.studentId === BINH)![0].data.id,
    );
    expect(count("Nguyễn Văn An")).toBe("2");
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1), { timeout: 2000 });
  });
  it("mất mạng thì giữ dấu và báo đang chờ gửi, không bỏ lặng lẽ", async () => {
    m.record.mockRejectedValue(new Error("mất mạng"));
    render(<BehaviorPanel classId="c" subject="Toán" roster={students} />);
    await act(async () => {});
    tap("Nguyễn Văn An");
    expect(await screen.findByText(/đang lưu 1 lượt/)).toBeTruthy();
    expect(count("Nguyễn Văn An")).toBe("1");
  });
  it("máy chủ từ chối hẳn thì bỏ dấu và báo tên em", async () => {
    m.record.mockRejectedValue(new Error("Học sinh không thuộc lớp này"));
    render(<BehaviorPanel classId="c" subject="Toán" roster={students} />);
    await act(async () => {});
    tap("Nguyễn Văn An");
    expect(await screen.findByText(/Chưa ghi được cho Nguyễn Văn An/)).toBeTruthy();
    await waitFor(() => expect(count("Nguyễn Văn An")).toBe(""));
  });
});
