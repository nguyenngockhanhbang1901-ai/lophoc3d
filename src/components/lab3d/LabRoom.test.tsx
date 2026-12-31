import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => ({ rows: [] as { key: string; title: string }[], docs: new Map() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/lab3d/store", async (original) => ({
  ...(await original<typeof import("@/lib/lab3d/store")>()),
  listLabs: async () => [...saved.rows],
  saveLab: async (_: unknown, __: string, row: { key: string; title: string }, doc: unknown) => {
    saved.rows = [row, ...saved.rows.filter((r) => r.key !== row.key)];
    saved.docs.set(row.key, doc);
  },
  loadLab: async (_: unknown, __: string, key: string) => saved.docs.get(key),
}));
vi.mock("./ProblemDialog", () => ({ ProblemDialog: () => null }));
vi.mock("./InsertDialog", () => ({ InsertDialog: () => null }));
import { LabRoom } from "./LabRoom";

const type = (text: string) => {
  const box = screen.getByLabelText("Lệnh dựng hình");
  fireEvent.change(box, { target: { value: text } });
  fireEvent.submit(box.closest("form")!);
};
const stage = () =>
  screen.getByRole("img", { name: /Hình:|Khung hình/ }).getAttribute("aria-label");

describe("Dựng hình 3D", () => {
  beforeEach(() => {
    localStorage.clear();
    saved.rows = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  it("gõ lệnh, hỏi góc, hoàn tác, làm lại", async () => {
    render(<LabRoom userId="gv" />);
    expect(stage()).toBe("Khung hình trống");
    type("Hình chóp S.ABCD đáy hình vuông cạnh a, SA vuông góc với đáy, SA = a√2");
    expect(stage()).toContain("S.ABCD");
    expect(screen.getByLabelText<HTMLInputElement>("Lệnh dựng hình").value).toBe("");
    type("Góc giữa SC và (ABCD)");
    expect(document.querySelector("[data-answer]")!.textContent).toContain("45");
    fireEvent.click(screen.getByText("Ẩn cách làm"));
    expect(document.querySelector(".lab-card-steps")).toBeNull();
    fireEvent.click(screen.getByLabelText("Hoàn tác"));
    expect(document.querySelector("[data-answer]")).toBeNull();
    fireEvent.click(screen.getByLabelText("Hoàn tác"));
    expect(stage()).toBe("Khung hình trống");
    fireEvent.click(screen.getByLabelText("Làm lại"));
    expect(stage()).toContain("S.ABCD");
  });
  it("lệnh sai thì báo và giữ lại chữ để sửa", () => {
    render(<LabRoom userId="gv" />);
    type("vẽ con mèo");
    expect(screen.getByText(/Tôi chưa hiểu/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Lệnh dựng hình").value).toBe("vẽ con mèo");
  });
  it("lưu, mở lại, và còn hình khi tải lại trang", async () => {
    const { unmount } = render(<LabRoom userId="gv" />);
    type("Hình lập phương ABCD.A'B'C'D' cạnh a");
    fireEvent.click(screen.getAllByRole("button", { name: "Lưu hình" })[0]!);
    await waitFor(() => expect(saved.rows).toHaveLength(1));
    type("Hình nón bán kính 3, chiều cao 4");
    expect(stage()).toMatch(/nón/);
    fireEvent.click(await screen.findByText(saved.rows[0]!.title));
    await waitFor(() => expect(stage()).toMatch(/lập phương/));
    unmount();
    render(<LabRoom userId="gv" />);
    expect(stage()).toMatch(/lập phương/);
  });
  it("bỏ một bước, máy không có micro thì nói rõ", () => {
    render(<LabRoom userId="gv" />);
    type("Tứ diện ABCD");
    type("M là trung điểm của AB");
    fireEvent.click(screen.getByText("Các bước"));
    fireEvent.click(screen.getByLabelText("Bỏ bước 2"));
    expect(screen.queryByLabelText("Bỏ bước 2")).toBeNull();
    fireEvent.click(screen.getByLabelText("Nói lệnh"));
    expect(screen.getByText(/không nhận được giọng nói/)).toBeTruthy();
  });
});
