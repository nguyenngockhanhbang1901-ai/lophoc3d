import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { bookColumnsFrom, readSmasSheet, readSmasWorkbook } from "@/lib/gradebook/smas";

const fns = vi.hoisted(() => ({
  importSmas: vi.fn(),
  bulkScores: vi.fn(),
  smasImportTarget: vi.fn(),
  listClassStudents: vi.fn(),
  addStudents: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/gradebook/gradebook.functions", () => ({
  importSmas: fns.importSmas,
  bulkScores: fns.bulkScores,
  clearScoreColumns: vi.fn(),
  smasImportTarget: fns.smasImportTarget,
  bonusHistory: vi.fn(),
  createBook: vi.fn(),
  deleteBook: vi.fn(),
  saveBonus: vi.fn(),
  updateBook: vi.fn(),
}));
vi.mock("@/lib/exam/classes.functions", () => ({
  listClassStudents: fns.listClassStudents,
  addStudents: fns.addStudents,
}));
const { SmasImportDialog } = await import("./BookDialogs");

const fixture = () =>
  new Uint8Array(
    readFileSync(resolve(process.cwd(), "src/lib/gradebook/__fixtures__/smas-mau.xlsx")),
  );

/** the fixture with an instructions tab before the score sheet */
function twoTabs(): Uint8Array {
  const files = unzipSync(fixture());
  files["xl/worksheets/sheet2.xml"] = strToU8(
    '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Hướng dẫn</t></is></c></row></sheetData></worksheet>',
  );
  files["xl/workbook.xml"] = strToU8(
    strFromU8(files["xl/workbook.xml"]!).replace(
      /<sheets>.*<\/sheets>/,
      '<sheets><sheet name="Hướng dẫn" sheetId="2" r:id="rId9" /><sheet name="Toán 11A1" sheetId="1" r:id="rId1" /></sheets>',
    ),
  );
  files["xl/_rels/workbook.xml.rels"] = strToU8(
    strFromU8(files["xl/_rels/workbook.xml.rels"]!).replace(
      "</Relationships>",
      '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
    ),
  );
  return zipSync(files);
}

describe("SMAS import dialog", () => {
  it("picks the score-sheet tab and lets a column made of sub-scores take the file's marks", async () => {
    const cols = bookColumnsFrom(readSmasSheet(fixture()));
    fns.listClassStudents.mockResolvedValue(
      [1, 2, 3].map((n) => ({
        id: `s${n}`,
        fullName: `HS ${n}`,
        studentCode: `90000000-00-000${n}`,
      })),
    );
    fns.smasImportTarget.mockResolvedValue({
      bookId: "b1",
      columns: cols.map((c) =>
        c.key === "tx1" ? { ...c, subs: { labels: ["1.1", "1.2"], mode: "avg" } } : c,
      ),
      filled: { tx1: 3 },
      withSubs: { tx1: 3 },
      marks: {},
    });
    fns.importSmas.mockResolvedValue({ bookId: "b1", saved: 0, skipped: 0 });
    fns.bulkScores.mockResolvedValue({ saved: 3, label: "1.3" });
    const onDone = vi.fn();
    const bytes = twoTabs();
    render(
      <SmasImportDialog
        tabs={readSmasWorkbook(bytes)}
        bytes={bytes}
        classes={[
          {
            id: "c1",
            name: "11A1",
            studentCount: 3,
            archived: false,
            schoolYear: "2026-2027",
          } as never,
        ]}
        onClose={() => undefined}
        onDone={onDone}
      />,
    );
    const tab = screen.getByLabelText("Trang tính (tab) trong file") as HTMLSelectElement;
    expect(tab.value).toBe("xl/worksheets/sheet1.xml");
    expect(Array.from(tab.options).map((o) => [o.text.split(" — ")[0], o.disabled])).toEqual([
      ["Hướng dẫn", true],
      ["Toán 11A1", false],
    ]);
    const way = (await screen.findByLabelText("Cách nhập cột TX1")) as HTMLSelectElement;
    expect(way.value).toBe("skip");
    expect(Array.from(way.options).map((o) => o.value)).toEqual([
      "skip",
      "slot:0",
      "slot:1",
      "new",
    ]);
    expect(screen.getAllByText("File không có điểm").length).toBe(cols.length - 1);
    fireEvent.change(way, { target: { value: "new" } });
    expect(screen.getByText(/thành một cột phụ mới; điểm phụ đã nhập giữ nguyên/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Khớp/)).toBeTruthy());
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Nhập vào sổ" })));
    const sent = fns.importSmas.mock.calls[0]![0].data;
    expect(sent.cells.filter((c: { key: string }) => c.key === "tx1")).toEqual([]);
    expect(fns.bulkScores).toHaveBeenCalledWith({
      data: {
        bookId: "b1",
        key: "tx1",
        target: { kind: "new" },
        cells: expect.arrayContaining([expect.objectContaining({ studentId: "s1", txt: null })]),
      },
    });
    expect(fns.bulkScores.mock.calls[0]![0].data.cells).toHaveLength(3);
    expect(onDone.mock.calls[0]![1]).toMatch(/3 điểm vào TX1 \(1\.3\)/);
  });
});
