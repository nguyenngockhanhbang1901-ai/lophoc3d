import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const fns = vi.hoisted(() => ({
  saveSub: vi.fn().mockResolvedValue({ ok: true }),
  updateBook: vi.fn().mockResolvedValue({ ok: true }),
  saveBonus: vi.fn().mockResolvedValue({ ok: true }),
  deleteSubColumn: vi.fn().mockResolvedValue({ removed: 1 }),
  saveClassSubs: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/lib/gradebook/gradebook.functions", () => fns);

import { SubScoresDialog } from "./SubScoresDialog";
import { defaultColumns, markRank } from "@/lib/gradebook/scores";
import type { BookData } from "@/lib/gradebook/gradebook.functions";

const data: BookData = {
  book: {
    id: "b1",
    classId: "c1",
    className: "11A1",
    subject: "Toán",
    semester: 1,
    schoolYear: "2026-2027",
    studentCount: 1,
    hasSmas: false,
    updatedAt: "",
    columns: defaultColumns(2).map((c) =>
      c.key === "tx1" ? { ...c, subs: { labels: ["1.1", "1.2"], mode: "avg" as const } } : c,
    ),
    bonusTarget: "tx1",
    bonusRule: null,
    termFrom: "",
    termTo: "",
  },
  students: [{ id: "s1", fullName: "Dương Hoàng An", studentCode: null, status: "dang_hoc" }],
  scores: [{ studentId: "s1", key: "tx1", num: 8.5, txt: null }],
  bonus: [],
  subs: [
    { studentId: "s1", key: "tx1", slot: 0, num: 8, green: false },
    { studentId: "s1", key: "tx1", slot: 1, num: 9, green: false },
  ],
  counts: {},
};

describe("SubScoresDialog", () => {
  it("rates a mark with the Thông tư 22 thresholds", () => {
    expect([8, 7.9, 6.5, 6.4, 5, 4.9].map(markRank)).toEqual([
      "tot",
      "kha",
      "kha",
      "dat",
      "dat",
      "chua_dat",
    ]);
  });

  it("keeps changes as a draft until Lưu, with the average and level shown live", async () => {
    const onChanged = vi.fn().mockResolvedValue(undefined);
    render(
      <SubScoresDialog
        data={data}
        student={data.students[0]!}
        columnKey="tx1"
        onClose={() => {}}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText("8,5")).toBeTruthy();
    expect(screen.getByText("Tốt")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Thêm cột/ }));
    fireEvent.change(screen.getByLabelText("Điểm 1.3"), { target: { value: "4" } });
    // (8 + 9 + 4) / 3 = 7
    expect(screen.getByText("7,0")).toBeTruthy();
    expect(screen.getByText("Khá")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Điểm cộng"), { target: { value: "2" } });
    // (8 + 9 + 4 + 2) / 3 = 7,7
    expect(screen.getByText("7,7")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Hoàn tác/ }));
    expect(screen.getByText("8,5")).toBeTruthy();
    expect(screen.queryByLabelText("Điểm 1.3")).toBeNull();

    fireEvent.change(screen.getByLabelText("Điểm 1.2"), { target: { value: "3" } });
    expect(screen.getByText("Đạt")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Lưu/ })));
    expect(fns.saveSub).toHaveBeenCalledWith({
      data: { bookId: "b1", studentId: "s1", key: "tx1", slot: 1, num: 3 },
    });
    expect(fns.updateBook).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalled();
  });

  it("removes a sub-score column: a new one at once, a saved one for the class after asking", async () => {
    const onChanged = vi.fn().mockResolvedValue(undefined);
    const ask = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(
      <SubScoresDialog
        data={data}
        student={data.students[0]!}
        columnKey="tx1"
        onClose={() => {}}
        onChanged={onChanged}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Thêm cột/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Xóa cột 1.3/ }));
    expect(screen.queryByLabelText("Điểm 1.3")).toBeNull();
    expect(ask).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Xóa cột 1.1/ })));
    expect(ask.mock.calls[0]![0]).toMatch(/Xóa cột 1.1 của cả lớp\? 1 điểm/);
    expect(fns.deleteSubColumn).toHaveBeenCalledWith({
      data: { bookId: "b1", key: "tx1", slot: 0 },
    });
    expect(onChanged).toHaveBeenCalled();
    ask.mockRestore();
  });

  it("two tables: class marks are this student's own, online columns are the class's", async () => {
    vi.clearAllMocks();
    const ask = vi.spyOn(window, "confirm").mockReturnValue(true);
    const split: BookData = {
      ...data,
      book: {
        ...data.book,
        columns: defaultColumns(2).map((c) =>
          c.key === "tx1"
            ? { ...c, subs: { labels: ["O1", "O2"], mode: "avg" as const, split: true } }
            : c,
        ),
      },
      // A: 10, 10, 10 in class and 9, 9 online → 48/5 = 9,6
      subs: [
        { studentId: "s1", key: "tx1", slot: 0, num: 10, green: false },
        { studentId: "s1", key: "tx1", slot: 1, num: 10, green: false },
        { studentId: "s1", key: "tx1", slot: 2, num: 10, green: true },
        { studentId: "s1", key: "tx1", slot: 30, num: 9, green: false },
        { studentId: "s1", key: "tx1", slot: 31, num: 9, green: false },
      ],
      bonus: [
        {
          studentId: "s1",
          plus: 0,
          minus: 0,
          autoPlus: 13,
          autoMinus: 1,
          converted: 10,
          note: "",
        },
      ],
    };
    const onChanged = vi.fn().mockResolvedValue(undefined);
    render(
      <SubScoresDialog
        data={split}
        student={split.students[0]!}
        columnKey="tx1"
        onClose={() => {}}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText("Điểm ở lớp")).toBeTruthy();
    expect(screen.getByText("Điểm kiểm tra online")).toBeTruthy();
    // the boxes show what is left after the green 10 (13 − 10) and every penalty
    expect((screen.getByLabelText("Điểm cộng") as HTMLInputElement).value).toBe("3");
    expect((screen.getByLabelText("Điểm trừ") as HTMLInputElement).value).toBe("1");
    fireEvent.change(screen.getByLabelText("Điểm cộng"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Điểm trừ"), { target: { value: "0" } });
    expect(screen.getByText("9,6")).toBeTruthy();

    // removing a class column is this student's only: no question, nothing sent yet
    fireEvent.click(screen.getByRole("button", { name: /^Xóa cột 1.2 của Dương Hoàng An/ }));
    expect(ask).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: /Thêm cột/ })[0]!);
    fireEvent.change(screen.getByLabelText("Điểm 1.3"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Điểm O2"), { target: { value: "8" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Lưu/ })));
    expect(fns.saveClassSubs).toHaveBeenCalledWith({
      data: {
        bookId: "b1",
        studentId: "s1",
        key: "tx1",
        items: [
          { num: 10, from: 0 },
          { num: 10, from: 2 },
          { num: 7, from: null },
        ],
      },
    });
    expect(fns.saveSub).toHaveBeenCalledWith({
      data: { bookId: "b1", studentId: "s1", key: "tx1", slot: 31, num: 8 },
    });
    expect(fns.saveBonus).toHaveBeenCalledWith({
      data: { bookId: "b1", studentId: "s1", plus: 0, minus: 0, note: "" },
    });

    // an online column goes for the whole class, after asking
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: /^Xóa cột O1 của cả lớp/ })),
    );
    expect(fns.deleteSubColumn).toHaveBeenCalledWith({
      data: { bookId: "b1", key: "tx1", slot: 30 },
    });
    ask.mockRestore();
  });
  it("a whole mark typed in a box (20 → 2,0) is put in shape and the next box gets the cursor", () => {
    const split: BookData = {
      ...data,
      book: {
        ...data.book,
        columns: defaultColumns(2).map((c) =>
          c.key === "tx1"
            ? { ...c, subs: { labels: ["O1", "O2"], mode: "avg" as const, split: true } }
            : c,
        ),
      },
      subs: [],
      bonus: [],
    };
    render(
      <SubScoresDialog
        data={split}
        student={split.students[0]!}
        columnKey="tx1"
        onClose={() => {}}
        onChanged={async () => {}}
      />,
    );
    // Điểm ở lớp: two new boxes
    fireEvent.click(screen.getAllByRole("button", { name: /Thêm cột/ })[0]!);
    fireEvent.click(screen.getAllByRole("button", { name: /Thêm cột/ })[0]!);
    const first = screen.getByLabelText("Điểm 1.1") as HTMLInputElement;
    first.focus();
    fireEvent.change(first, { target: { value: "20" } });
    expect(first.value).toBe("2,0");
    expect(document.activeElement).toBe(screen.getByLabelText("Điểm 1.2"));
    // one digit waits (it may be 7,5 next), two decimals move on
    const second = screen.getByLabelText("Điểm 1.2") as HTMLInputElement;
    fireEvent.change(second, { target: { value: "7" } });
    expect(second.value).toBe("7");
    // online columns too
    const o1 = screen.getByLabelText("Điểm O1") as HTMLInputElement;
    o1.focus();
    fireEvent.change(o1, { target: { value: "7,25" } });
    expect(o1.value).toBe("7,25");
    expect(document.activeElement).toBe(screen.getByLabelText("Điểm O2"));
  });

  it("keys typed into a box that has a mark replace it, even with the caret at the end", () => {
    const one: BookData = {
      ...data,
      book: {
        ...data.book,
        columns: defaultColumns(2).map((c) =>
          c.key === "tx1" ? { ...c, subs: { labels: ["1.1", "1.2"], mode: "avg" as const } } : c,
        ),
      },
      subs: [
        { studentId: data.students[0]!.id, key: "tx1", slot: 0, num: 6, green: false },
        { studentId: data.students[0]!.id, key: "tx1", slot: 1, num: 10, green: false },
      ],
      bonus: [],
    };
    render(
      <SubScoresDialog
        data={one}
        student={one.students[0]!}
        columnKey="tx1"
        onClose={() => {}}
        onChanged={async () => {}}
      />,
    );
    const first = screen.getByLabelText("Điểm 1.1") as HTMLInputElement;
    const second = screen.getByLabelText("Điểm 1.2") as HTMLInputElement;
    expect([first.value, second.value]).toEqual(["6,0", "10,0"]);
    first.focus();
    fireEvent.change(first, { target: { value: "6,05" } });
    expect(first.value).toBe("5");
    fireEvent.change(first, { target: { value: "53" } });
    expect(first.value).toBe("5,3");
    expect(document.activeElement).toBe(second);
    fireEvent.change(second, { target: { value: "10,08" } });
    fireEvent.change(second, { target: { value: "85" } });
    expect(second.value).toBe("8,5");
  });

  it("‹ › go to the next student, saving this one's changes first", async () => {
    fns.saveSub.mockClear();
    const two: BookData = {
      ...data,
      students: [
        data.students[0]!,
        { id: "s2", fullName: "Lê Văn Bình", studentCode: null, status: "dang_hoc" },
      ],
      subs: [...data.subs, { studentId: "s2", key: "tx1", slot: 0, num: 5, green: false }],
    };
    const onChanged = vi.fn().mockResolvedValue(undefined);
    const onNext = vi.fn();
    const { rerender } = render(
      <SubScoresDialog
        data={two}
        student={two.students[0]!}
        columnKey="tx1"
        onClose={() => {}}
        onChanged={onChanged}
        onNext={onNext}
        position="1/2"
      />,
    );
    expect(screen.getByText("1/2")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Học sinh trước" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    // nothing changed: moves at once
    fireEvent.click(screen.getByRole("button", { name: "Học sinh kế tiếp" }));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(fns.saveSub).not.toHaveBeenCalled();
    // a change is saved, then the dialog moves on
    fireEvent.change(screen.getByLabelText("Điểm 1.2"), { target: { value: "10" } });
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Học sinh kế tiếp" })),
    );
    expect(fns.saveSub).toHaveBeenCalledWith({
      data: { bookId: "b1", studentId: "s1", key: "tx1", slot: 1, num: 10 },
    });
    expect(onNext).toHaveBeenCalledTimes(2);
    // ← → on the keyboard: from the dialog, and from the end of a score box
    await act(async () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" }));
    expect(onNext).toHaveBeenCalledTimes(3);
    const box = screen.getByLabelText("Điểm 1.1") as HTMLInputElement;
    box.setSelectionRange(0, 0);
    await act(async () => fireEvent.keyDown(box, { key: "ArrowRight" })); // caret at the start: no move
    expect(onNext).toHaveBeenCalledTimes(3);
    box.setSelectionRange(box.value.length, box.value.length);
    await act(async () => fireEvent.keyDown(box, { key: "ArrowRight" }));
    expect(onNext).toHaveBeenCalledTimes(4);
    // the next student's own marks are shown
    rerender(
      <SubScoresDialog
        data={two}
        student={two.students[1]!}
        columnKey="tx1"
        onClose={() => {}}
        onChanged={onChanged}
        position="2/2"
      />,
    );
    expect(screen.getByRole("heading", { name: /Lê Văn Bình/ })).toBeTruthy();
    expect((screen.getByLabelText("Điểm 1.1") as HTMLInputElement).value).toBe("5,0");
    expect((screen.getByLabelText("Điểm 1.2") as HTMLInputElement).value).toBe("");
  });
});
