import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const fns = vi.hoisted(() => ({ saveScores: vi.fn() }));
vi.mock("@/lib/gradebook/gradebook.functions", () => fns);

import { ScoreGrid } from "./ScoreGrid";
import { defaultColumns } from "@/lib/gradebook/scores";
import type { BookData } from "@/lib/gradebook/gradebook.functions";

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
    columns: defaultColumns(2),
    bonusTarget: "tx2",
    bonusRule: null,
    termFrom: "2026-09-05",
    termTo: "2027-01-14",
  },
  students: [
    { id: "s1", fullName: "Trần Văn Bình", studentCode: null, status: "dang_hoc" },
    { id: "s2", fullName: "Nguyễn Thị An", studentCode: null, status: "dang_hoc" },
  ],
  scores: [
    { studentId: "s2", key: "tx1", num: 8, txt: null },
    { studentId: "s2", key: "tx2", num: 7, txt: null },
    { studentId: "s2", key: "gk", num: 6, txt: null },
    { studentId: "s2", key: "ck", num: 9, txt: null },
  ],
  bonus: [
    { studentId: "s2", plus: 1, minus: 0, autoPlus: 0, autoMinus: 0, converted: 0, note: "" },
  ],
  subs: [],
  counts: { s2: { phat_bieu: 4, khong_lam_bai: 1 } },
};

describe("ScoreGrid", () => {
  beforeEach(() => {
    fns.saveScores.mockReset();
    fns.saveScores.mockResolvedValue({ saved: 1 });
  });

  it("shows the average with the bonus applied to its column", () => {
    render(<ScoreGrid data={data} onChanged={() => {}} onBonus={() => {}} onSubs={() => {}} />);
    // An: tx2 7 + 1 = 8 → (8 + 8 + 12 + 27) / 7 = 7.857 → 7,9
    expect(screen.getByText("7,9")).toBeTruthy();
    expect(screen.getByText("+1")).toBeTruthy();
  });

  it("saves a typed score with a comma and rejects an invalid one", async () => {
    const changed = vi.fn();
    render(<ScoreGrid data={data} onChanged={changed} onBonus={() => {}} onSubs={() => {}} />);
    const cell = screen.getByLabelText("TX1 – Trần Văn Bình") as HTMLInputElement;
    fireEvent.change(cell, { target: { value: "8,5" } });
    fireEvent.keyDown(cell, { key: "Enter" });
    await waitFor(() => expect(fns.saveScores).toHaveBeenCalledTimes(1));
    expect(fns.saveScores.mock.calls[0]?.[0]).toEqual({
      data: { bookId: "b1", cells: [{ studentId: "s1", key: "tx1", num: 8.5, txt: null }] },
    });
    const gk = screen.getByLabelText("GK – Trần Văn Bình") as HTMLInputElement;
    fireEvent.change(gk, { target: { value: "10,5" } });
    fireEvent.blur(gk);
    expect(gk.className).toContain("border-red-500");
    expect(fns.saveScores).toHaveBeenCalledTimes(1);
  });

  it("shows a column made of sub-scores as one mark that opens its details", () => {
    const onSubs = vi.fn();
    const withSubs: BookData = {
      ...data,
      book: {
        ...data.book,
        columns: data.book.columns.map((c) =>
          c.key === "tx1" ? { ...c, subs: { labels: ["1.1", "1.2", "1.3"], mode: "avg" } } : c,
        ),
      },
      scores: [...data.scores, { studentId: "s1", key: "tx1", num: 6, txt: null }],
      subs: [5, 5, 8].map((num, slot) => ({
        studentId: "s1",
        key: "tx1",
        slot,
        num,
        green: false,
      })),
    };
    render(<ScoreGrid data={withSubs} onChanged={() => {}} onBonus={() => {}} onSubs={onSubs} />);
    const cell = screen.getByLabelText("TX1 – Trần Văn Bình: 3 điểm phụ");
    expect(cell.textContent).toContain("6");
    fireEvent.click(cell);
    expect(onSubs).toHaveBeenCalled();
    // TX1 1 + TX2 0 → provisional ĐTB marked *
    expect(screen.getByText("6,0*")).toBeTruthy();
  });

  it("puts the comma in and goes to the next student after two digits", async () => {
    const changed = vi.fn();
    render(<ScoreGrid data={data} onChanged={changed} onBonus={() => {}} onSubs={() => {}} />);
    const cell = screen.getByLabelText("GK – Trần Văn Bình") as HTMLInputElement;
    cell.focus();
    fireEvent.change(cell, { target: { value: "72" } });
    await waitFor(() =>
      expect(fns.saveScores).toHaveBeenLastCalledWith({
        data: { bookId: "b1", cells: [{ studentId: "s1", key: "gk", num: 7.2, txt: null }] },
      }),
    );
    await waitFor(() => expect(cell.value).toBe("7,2"));
  });

  it("saves 5,3 and never the first digit when 5 then 3 are typed (phone, 14/12/2026)", async () => {
    fns.saveScores.mockClear();
    render(<ScoreGrid data={data} onChanged={() => {}} onBonus={() => {}} onSubs={() => {}} />);
    const cell = screen.getByLabelText("GK – Nguyễn Thị An") as HTMLInputElement;
    cell.focus();
    fireEvent.change(cell, { target: { value: "5" } });
    fireEvent.change(cell, { target: { value: "53" } });
    // the move went on to the next student (Bình), blurring An's box
    expect(document.activeElement).toBe(screen.getByLabelText("GK – Trần Văn Bình"));
    await waitFor(() => expect(cell.value).toBe("5,3"));
    const sent = fns.saveScores.mock.calls.map((c) => c[0].data.cells[0].num);
    expect(sent).toEqual([5.3]);
  });
});

describe("matchesName", () => {
  it("finds a student by any part of the name, without marks or capitals", async () => {
    const { matchesName } = await import("./ScoreGrid");
    expect(matchesName("Nguyễn Thị Ngọc Ánh", "ngoc")).toBe(true);
    expect(matchesName("Nguyễn Thị Ngọc Ánh", "Ngọc  Ánh")).toBe(true);
    expect(matchesName("Đặng Văn Đức", "duc")).toBe(true);
    expect(matchesName("Đặng Văn Đức", "an")).toBe(true);
    expect(matchesName("Đặng Văn Đức", "minh")).toBe(false);
    expect(matchesName("Đặng Văn Đức", "  ")).toBe(true);
  });
});
