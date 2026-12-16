import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const fns = vi.hoisted(() => ({
  bulkScores: vi.fn().mockResolvedValue({ saved: 2, slot: 1, label: "1.2" }),
  clearScoreColumns: vi.fn().mockResolvedValue({ cleared: 2 }),
}));
vi.mock("@/lib/gradebook/gradebook.functions", () => fns);

import { BulkEntryDialog, bulkChoices } from "./BulkEntryDialog";
import { defaultColumns } from "@/lib/gradebook/scores";
import type { BookData } from "@/lib/gradebook/gradebook.functions";

const columns = defaultColumns(2).map((c) =>
  c.key === "tx1" ? { ...c, subs: { labels: ["1.1", "1.2"], mode: "avg" as const } } : c,
);
const data: BookData = {
  book: {
    id: "b1",
    classId: "c1",
    className: "11A1",
    subject: "Toán",
    semester: 1,
    schoolYear: "2026-2027",
    studentCount: 2,
    hasSmas: false,
    updatedAt: "",
    columns,
    bonusTarget: null,
    bonusRule: null,
    termFrom: "",
    termTo: "",
  },
  students: [
    { id: "s1", fullName: "Dương Hoàng An", studentCode: null, status: "dang_hoc" },
    { id: "s2", fullName: "Lê Thị Bình", studentCode: null, status: "dang_hoc" },
  ],
  scores: [{ studentId: "s1", key: "gk", num: 7, txt: null }],
  bonus: [],
  subs: [{ studentId: "s1", key: "tx1", slot: 1, num: 4, green: false }],
  counts: {},
};

describe("Vào điểm hàng loạt", () => {
  it("offers each sub-score column, a new one, and turning sub-scores on for a plain TX", () => {
    const tx1 = columns.find((c) => c.key === "tx1")!;
    expect(bulkChoices(columns, tx1).map((c) => c.label)).toEqual([
      "Cột 1.1",
      "Cột 1.2",
      "Thêm cột phụ mới 1.3",
    ]);
    const tx2 = columns.find((c) => c.key === "tx2")!;
    expect(bulkChoices(columns, tx2).map((c) => c.target.kind)).toEqual(["column", "new"]);
    expect(bulkChoices(columns, tx2)[1]!.label).toContain("2.2");
    const gk = columns.find((c) => c.key === "gk")!;
    expect(bulkChoices(columns, gk)).toHaveLength(1);
    const split = { ...tx1, subs: { labels: ["O1"], mode: "avg" as const, split: true } };
    expect(bulkChoices(columns, split).map((c) => c.label)).toEqual([
      "Điểm ở lớp: tự thêm cột mới cho từng em",
      "Online O1",
      "Thêm cột online mới O2",
    ]);
  });

  it("warns before replacing a column that has marks, then saves the whole class", async () => {
    const onSaved = vi.fn();
    render(<BulkEntryDialog data={data} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("Cột phụ"), { target: { value: "slot:1" } });
    expect(screen.getByText(/đang có điểm của 1 học sinh/)).toBeTruthy();
    // a column pasted from Excel fills down
    fireEvent.paste(screen.getByLabelText("Điểm của Dương Hoàng An"), {
      clipboardData: { getData: () => "8,5\n9\n" },
    });
    expect((screen.getByLabelText("Điểm của Lê Thị Bình") as HTMLInputElement).value).toBe("9");
    fireEvent.click(screen.getByRole("button", { name: /Lưu/ }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(fns.bulkScores).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Thay thế" })));
    expect(fns.bulkScores).toHaveBeenCalledWith({
      data: {
        bookId: "b1",
        key: "tx1",
        target: { kind: "slot", slot: 1 },
        cells: [
          { studentId: "s1", num: 8.5, txt: null },
          { studentId: "s2", num: 9, txt: null },
        ],
      },
    });
    expect(onSaved).toHaveBeenCalledWith("Đã vào 2 điểm vào TX1 – cột 1.2.");
  });

  it("refuses a mark that is not 0–10 and says a blank will clear an old mark", () => {
    render(<BulkEntryDialog data={data} onClose={() => {}} onSaved={() => {}} />);
    fireEvent.change(screen.getByLabelText("Cột điểm"), { target: { value: "gk" } });
    fireEvent.change(screen.getByLabelText("Điểm của Lê Thị Bình"), { target: { value: "12,5" } });
    fireEvent.click(screen.getByRole("button", { name: /Lưu/ }));
    expect(screen.getByText(/Có 1 ô không phải điểm/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Điểm của Lê Thị Bình"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: /Lưu/ }));
    expect(screen.getByRole("alertdialog").textContent).toContain("1 học sinh để trống sẽ bị xóa");
  });

  it("clears the marks of several ticked columns after a red warning, keeping green 10s", async () => {
    const onSaved = vi.fn();
    const withGreen: BookData = {
      ...data,
      subs: [...data.subs, { studentId: "s2", key: "tx1", slot: 1, num: 10, green: true }],
    };
    render(<BulkEntryDialog data={withGreen} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: /Xóa điểm nhiều cột/ }));
    // empty columns can't be ticked
    expect((screen.getByLabelText("Xóa điểm cột TX2") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Chọn tất cả cột có điểm" }));
    fireEvent.click(screen.getByRole("button", { name: /Xóa điểm \(2\)/ }));
    const warn = screen.getByRole("alertdialog", { name: "Xác nhận xóa điểm" });
    expect(warn.textContent).toContain("TX1, GK");
    expect(warn.textContent).toContain("2 điểm");
    expect(warn.textContent).toContain("1 điểm 10 xanh");
    expect(fns.clearScoreColumns).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Xóa điểm" })));
    expect(fns.clearScoreColumns).toHaveBeenCalledWith({
      data: { bookId: "b1", targets: [{ key: "tx1" }, { key: "gk" }] },
    });
    expect(onSaved).toHaveBeenCalledWith("Đã xóa 2 điểm: TX1, GK.");
  });

  it("clears only the ticked sub-score columns of a column, or all of them", async () => {
    fns.clearScoreColumns.mockClear();
    const onSaved = vi.fn();
    const many: BookData = {
      ...data,
      subs: [
        { studentId: "s1", key: "tx1", slot: 0, num: 8, green: false },
        { studentId: "s2", key: "tx1", slot: 0, num: 6, green: false },
        { studentId: "s1", key: "tx1", slot: 1, num: 4, green: false },
      ],
    };
    render(<BulkEntryDialog data={many} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: /Xóa điểm nhiều cột/ }));
    fireEvent.click(screen.getByRole("button", { name: "Chọn cột phụ (2)" }));
    fireEvent.click(screen.getByLabelText("Xóa điểm TX1 Cột 1.2"));
    const whole = screen.getByLabelText("Xóa điểm cột TX1") as HTMLInputElement;
    expect(whole.indeterminate).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Xóa điểm \(1\)/ }));
    expect(screen.getByRole("alertdialog").textContent).toContain("TX1 (1.2)");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Xóa điểm" })));
    expect(fns.clearScoreColumns).toHaveBeenCalledWith({
      data: { bookId: "b1", targets: [{ key: "tx1", slots: [1] }] },
    });
    // ticking the column itself takes every sub-score column
    fireEvent.click(whole);
    expect(whole.checked).toBe(true);
    expect(whole.indeterminate).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Xóa điểm \(3\)/ }));
    expect(screen.getByRole("alertdialog").textContent).toContain("TX1 (tất cả cột phụ)");
  });

  it("a whole mark (two digits) goes on to the next student by itself", () => {
    render(<BulkEntryDialog data={data} onClose={() => {}} onSaved={() => {}} />);
    const an = screen.getByLabelText("Điểm của Dương Hoàng An") as HTMLInputElement;
    const binh = screen.getByLabelText("Điểm của Lê Thị Bình") as HTMLInputElement;
    an.focus();
    fireEvent.change(an, { target: { value: "2" } });
    expect(document.activeElement).toBe(an);
    fireEvent.change(an, { target: { value: "20" } });
    expect(an.value).toBe("2,0");
    expect(document.activeElement).toBe(binh);
    fireEvent.change(binh, { target: { value: "72" } });
    expect(binh.value).toBe("7,2");
  });

  it("keys typed into a box that has a mark replace it, even with the caret at the end", () => {
    render(<BulkEntryDialog data={data} onClose={() => {}} onSaved={() => {}} />);
    const an = screen.getByLabelText("Điểm của Dương Hoàng An") as HTMLInputElement;
    const binh = screen.getByLabelText("Điểm của Lê Thị Bình") as HTMLInputElement;
    an.focus();
    fireEvent.change(an, { target: { value: "53" } });
    expect(an.value).toBe("5,3");
    expect(document.activeElement).toBe(binh);
    // back to An (5,3): a phone tap leaves the caret after the mark
    an.focus();
    fireEvent.change(an, { target: { value: "5,37" } });
    expect(an.value).toBe("7");
    fireEvent.change(an, { target: { value: "72" } });
    expect(an.value).toBe("7,2");
    expect(document.activeElement).toBe(binh);
  });

  it("shows the next Điểm ở lớp column of each student when adding class marks", () => {
    const split = columns.map((c) =>
      c.key === "tx1" ? { ...c, subs: { labels: ["O1"], mode: "avg" as const, split: true } } : c,
    );
    const d: BookData = {
      ...data,
      book: { ...data.book, columns: split },
      subs: [
        { studentId: "s1", key: "tx1", slot: 0, num: 8, green: false },
        { studentId: "s1", key: "tx1", slot: 1, num: 7, green: false },
        { studentId: "s1", key: "tx1", slot: 30, num: 9, green: false },
        { studentId: "s2", key: "tx1", slot: 0, num: 6, green: false },
      ],
    };
    render(<BulkEntryDialog data={d} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByText("→ 1.3")).toBeTruthy();
    expect(screen.getByText("→ 1.2")).toBeTruthy();
  });
});
