import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { bookColumnsFrom, readSmasSheet, readSmasWorkbook } from "@/lib/gradebook/smas";

const fns = vi.hoisted(() => ({
  importSmas: vi.fn(),
  smasImportTarget: vi.fn(),
  listClassStudents: vi.fn(),
  addStudents: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/gradebook/gradebook.functions", () => ({
  importSmas: fns.importSmas,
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
  it("picks the score-sheet tab and says which book column each file column goes into", async () => {
    const cols = bookColumnsFrom(readSmasSheet(fixture()));
    const tx1 = cols.find((c) => c.kind === "tx")!;
    fns.listClassStudents.mockResolvedValue([]);
    fns.smasImportTarget.mockResolvedValue({
      bookId: "b1",
      columns: cols.map((c) =>
        c.key === tx1.key ? { ...c, subs: { labels: ["O1"], mode: "avg", split: true } } : c,
      ),
      filled: {},
      withSubs: {},
    });
    const bytes = twoTabs();
    render(
      <SmasImportDialog
        tabs={readSmasWorkbook(bytes)}
        bytes={bytes}
        classes={[
          {
            id: "c1",
            name: "11A1",
            studentCount: 0,
            archived: false,
            schoolYear: "2026-2027",
          } as never,
        ]}
        onClose={() => undefined}
        onDone={() => undefined}
      />,
    );
    const tab = screen.getByLabelText("Trang tính (tab) trong file") as HTMLSelectElement;
    expect(tab.value).toBe("xl/worksheets/sheet1.xml");
    const options = Array.from(tab.options);
    expect(options.map((o) => [o.text.split(" — ")[0], o.disabled])).toEqual([
      ["Hướng dẫn", true],
      ["Toán 11A1", false],
    ]);
    expect(screen.getByText(/File có 2 tab, 1 tab là sổ điểm SMAS/)).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByText("Điểm sẽ vào các cột của sổ đang có")).toBeTruthy(),
    );
    expect(fns.smasImportTarget).toHaveBeenCalledWith({
      data: { classId: "c1", subject: "Toán", semester: 1 },
    });
    expect(screen.getByText(/Cột có điểm phụ: giữ điểm web tính/)).toBeTruthy();
    expect(screen.getAllByText("Cột đang trống").length).toBe(cols.length - 1);
    fireEvent.change(tab, { target: { value: "xl/worksheets/sheet2.xml" } });
    expect(tab.value).toBe("xl/worksheets/sheet1.xml");
  });
});
