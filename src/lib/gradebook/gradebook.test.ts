import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  bookColumnsFrom,
  fillSmasSheet,
  readSmasSheet,
  readSmasWorkbook,
  smasTabsOrError,
} from "./smas";
import {
  defaultWay,
  BEST,
  bestGroups,
  defaultPick,
  exportFills,
  exportSlots,
  needsExportChoice,
  pickClashes,
  pickedMap,
  importColumnPlan,
  mergeImportedColumns,
  planImport,
  splitImport,
} from "./smas-plan";
import {
  BEHAVIOR_LABEL,
  DEFAULT_POINTS,
  DEFAULT_RULE,
  adjusted,
  autoBonus,
  defaultColumns,
  effectiveValues,
  parseScore,
  round1,
  suggestBonus,
  termAverage,
  yearAverage,
} from "./scores";

const fixture = () =>
  new Uint8Array(
    readFileSync(resolve(process.cwd(), "src/lib/gradebook/__fixtures__/smas-mau.xlsx")),
  );

describe("SMAS sheet", () => {
  it("reads class, subject, term, columns and students", () => {
    const s = readSmasSheet(fixture());
    expect(s.className).toBe("11A1");
    expect(s.subject).toBe("Toán");
    expect(s.schoolYear).toBe("2026-2027");
    expect(s.semester).toBe(1);
    expect(s.columns.map((c) => `${c.col}:${c.kind}:${c.label}`)).toEqual([
      "E:tx:TX1",
      "F:tx:TX2",
      "G:tx:TX3",
      "H:tx:TX4",
      "I:gk:GK",
      "J:ck:CK",
      "L:nx:Nhận xét",
    ]);
    expect(s.rows.map((r) => [r.row, r.code, r.fullName, r.values["E"]])).toEqual([
      [14, "90000000-00-0001", "Nguyễn Văn An", 8.5],
      [15, "90000000-00-0002", "Trần Thị Bình", 6],
      [16, "90000000-00-0003", "Lê Minh Châu", 9.5],
    ]);
    expect(bookColumnsFrom(s).map((c) => c.key)).toEqual([
      "tx1",
      "tx2",
      "tx3",
      "tx4",
      "gk",
      "ck",
      "nx",
    ]);
  });

  it("fills scores into the same file without touching formulas or hidden ids", () => {
    const bytes = fixture();
    const s = readSmasSheet(bytes);
    const out = fillSmasSheet(bytes, s.sheetPath, [
      { row: 14, col: "F", value: 7.25 },
      { row: 14, col: "L", value: "Tích cực phát biểu" },
      { row: 15, col: "E", value: null },
      { row: 14, col: "K", value: 1 },
    ]);
    const again = readSmasSheet(out);
    expect(again.rows[0]?.values).toMatchObject({ E: 8.5, F: 7.25, L: "Tích cực phát biểu" });
    expect(again.rows[1]?.values["E"]).toBe(null);
    expect(again.rows[0]?.smasId).toBe(s.rows[0]?.smasId);
    const xml = new TextDecoder().decode(
      // the formula in K stays
      unzipSync(out)[s.sheetPath]!,
    );
    expect(xml).toContain("<f>IF(COUNTBLANK(E14:J14)=0");
    expect(xml).toContain('ref="A1:N16"');
  });

  it("rejects files that are not SMAS score sheets", () => {
    expect(() => readSmasSheet(new Uint8Array([1, 2, 3]))).toThrow(/SMAS/);
  });
});

describe("scores", () => {
  const cols = defaultColumns(4);
  it("parses typed scores", async () => {
    expect(parseScore("8,5")).toBe(8.5);
    expect(parseScore(" 10 ")).toBe(10);
    expect(parseScore("")).toBe(null);
    expect(parseScore("7,")).toBe(7);
    expect(parseScore("10.")).toBe(10);
    expect(parseScore(",5")).toBe("invalid");
    expect(parseScore("10.5")).toBe("invalid");
    expect(parseScore("7.255")).toBe("invalid");
    // digits alone get their comma: 6 = 6,0, 72 = 7,2, 10 = 10,0, 725 = 7,25
    expect(["6", "72", "10", "100", "725", "05", "1,0"].map(parseScore)).toEqual([
      6, 7.2, 10, 10, 7.25, 0.5, 1,
    ]);
    expect(parseScore("1000")).toBe("invalid");
    const { formatScore, formatNumber } = await import("./scores");
    expect([6, 10, 7.25, 7.2, 0].map(formatScore)).toEqual(["6,0", "10,0", "7,25", "7,2", "0,0"]);
    expect(formatNumber(3)).toBe("3");
  });
  it("computes the term average like SMAS (half away from zero)", () => {
    const v = { tx1: 8, tx2: 7, tx3: 9, tx4: 6, gk: 7, ck: 8 };
    // (8+7+9+6 + 14 + 24)/9 = 68/9 = 7.555… → 7.6
    expect(termAverage(cols, v)).toMatchObject({ average: 7.6, complete: true });
    expect(termAverage(cols, { tx1: 8, gk: 7, ck: 8 })).toMatchObject({
      average: 7.7,
      complete: false,
    });
    expect(termAverage(cols, { tx1: 8, gk: 7 }).average).toBe(null);
    expect(round1(7.25)).toBe(7.3);
    expect(round1(8.05)).toBe(8.1);
    expect(yearAverage(6.5, 7.1)).toBe(6.9);
  });
  it("applies the bonus only to the chosen column, inside 0–10", () => {
    expect(adjusted(9.5, { plus: 1, minus: 0 })).toBe(10);
    expect(adjusted(0.25, { plus: 0, minus: 0.5 })).toBe(0);
    const e = effectiveValues(cols, { tx1: 7, tx2: 6 }, { plus: 0.5, minus: 0 }, "tx2");
    expect(e).toMatchObject({ tx1: 7, tx2: 6.5, gk: null });
  });
  it("suggests a bonus from counts", () => {
    const r = { ...DEFAULT_RULE, enabled: true };
    expect(suggestBonus({ phat_bieu: 7, lam_tot: 4, khong_lam_bai: 2 }, r)).toEqual({
      plus: 1,
      minus: 0,
    });
    expect(suggestBonus({ khong_lam_bai: 3, khong_chuan_bi: 3 }, r)).toEqual({ plus: 0, minus: 1 });
  });
});

describe("SMAS import/export plan", () => {
  it("matches by code, then a unique name, and plans cells and codes", () => {
    const s = readSmasSheet(fixture());
    const cols = bookColumnsFrom(s);
    const plan = planImport(s, cols, [
      { id: "a", fullName: "Nguyễn Văn An", studentCode: "90000000-00-0001" },
      { id: "b", fullName: "Trần Thị  Bình", studentCode: null },
      { id: "x", fullName: "Người Khác", studentCode: null },
    ]);
    expect(plan.matches.map((m) => [m.studentId, m.how])).toEqual([
      ["a", "code"],
      ["b", "name"],
      [null, null],
    ]);
    expect(plan.setCodes).toEqual([{ studentId: "b", code: "90000000-00-0002" }]);
    expect(plan.cells).toEqual([
      { studentId: "a", key: "tx1", num: 8.5, txt: null },
      { studentId: "b", key: "tx1", num: 6, txt: null },
    ]);
    expect(plan.columnMap).toMatchObject({ tx1: "E", gk: "I", ck: "J", nx: "L" });
  });

  it("exports effective scores into mapped rows", () => {
    const cols = defaultColumns(2);
    const fills = exportFills(
      {
        columns: cols,
        bonusTarget: "tx2",
        scores: [
          { studentId: "a", key: "tx1", num: 8, txt: null },
          { studentId: "a", key: "tx2", num: 7, txt: null },
          { studentId: "a", key: "nx", num: null, txt: "Tốt" },
        ],
        bonus: [{ studentId: "a", plus: 1, minus: 0.5 }],
      },
      {
        columns: { tx1: "E", tx2: "F", gk: "I", nx: "L" },
        rows: [
          { row: 14, studentId: "a" },
          { row: 15, studentId: null },
        ],
      },
    );
    expect(fills).toEqual([
      { row: 14, col: "E", value: 8 },
      { row: 14, col: "F", value: 7.5 },
      { row: 14, col: "I", value: null },
      { row: 14, col: "L", value: "Tốt" },
    ]);
  });
});

describe("choosing the book's columns for the SMAS file", () => {
  // SMAS has TX1, TX2, GK, NX; the teacher added TX3 and "Miệng" on the web
  const cols = [
    { key: "tx1", kind: "tx" as const, label: "TX1", smasCode: "TX1" },
    { key: "tx2", kind: "tx" as const, label: "TX2", smasCode: "TX2" },
    { key: "gk", kind: "gk" as const, label: "GK", smasCode: "DDGgk" },
    { key: "nx", kind: "nx" as const, label: "NX", smasCode: "NX" },
    { key: "tx3", kind: "tx" as const, label: "TX3" },
    { key: "tx4", kind: "tx" as const, label: "Miệng" },
  ];
  const map = { tx2: "F", tx1: "E", nx: "L", gk: "I" };

  it("asks only when the book has more score columns of a kind than the file", () => {
    const slots = exportSlots(cols, map);
    expect(slots.map((x) => `${x.letter}:${x.key}`)).toEqual(["E:tx1", "F:tx2", "I:gk", "L:nx"]);
    expect(needsExportChoice(cols, slots)).toBe(true);
    expect(needsExportChoice(cols.slice(0, 4), exportSlots(cols.slice(0, 4), map))).toBe(false);
  });

  it("starts from the columns made from the file, keeps a remembered pick that still fits", () => {
    const slots = exportSlots(cols, map);
    expect(defaultPick(cols, slots)).toEqual({ E: "tx1", F: "tx2", I: "gk", L: "nx" });
    expect(defaultPick(cols, slots, { E: "tx3", F: "tx4", I: null, L: "nx" })).toEqual({
      E: "tx3",
      F: "tx4",
      I: null,
      L: "nx",
    });
    // a column gone, a GK column put into a TX slot, the same column twice: back to the default
    expect(defaultPick(cols, slots, { E: "tx9", F: "gk", I: "gk", L: "nx" })).toEqual({
      E: "tx1",
      F: "tx2",
      I: "gk",
      L: "nx",
    });
    expect(defaultPick(cols, slots, { E: "tx3", F: "tx3" })).toMatchObject({ E: "tx3", F: "tx2" });
  });

  it("writes the chosen columns into the file's columns and clears a column left blank", () => {
    const pick = { E: "tx4", F: "tx3", I: null, L: "nx" };
    expect(pickClashes(pick)).toEqual([]);
    expect(pickClashes({ E: "tx3", F: "tx3" })).toEqual(["tx3"]);
    const chosen = pickedMap(pick);
    expect(chosen).toEqual({ columns: { tx4: "E", tx3: "F", nx: "L" }, blank: ["I"] });
    const fills = exportFills(
      {
        columns: cols,
        bonusTarget: "tx3",
        scores: [
          { studentId: "a", key: "tx1", num: 8, txt: null },
          { studentId: "a", key: "tx3", num: 6, txt: null },
          { studentId: "a", key: "tx4", num: 9, txt: null },
          { studentId: "a", key: "gk", num: 7, txt: null },
        ],
        bonus: [{ studentId: "a", plus: 1, minus: 0 }],
      },
      { rows: [{ row: 14, studentId: "a" }], ...chosen },
    );
    expect(fills).toEqual([
      { row: 14, col: "L", value: null },
      { row: 14, col: "F", value: 7 }, // TX3 with its bonus
      { row: 14, col: "E", value: 9 },
      { row: 14, col: "I", value: null }, // GK left blank on purpose
    ]);
  });
});

describe("SMAS columns taking the highest marks", () => {
  const cols = [1, 2, 3, 4, 5, 6].map((n) => ({
    key: `tx${n}`,
    kind: "tx" as const,
    label: `TX${n}`,
  }));
  const slots = exportSlots(cols, { tx1: "E", tx2: "F", tx3: "G", tx4: "H" });
  const pick = { E: "tx1", F: BEST, G: BEST, H: BEST };
  const marks = (studentId: string, list: (number | null)[]) =>
    list.map((num, i) => ({ studentId, key: `tx${i + 1}`, num, txt: null }));
  const line = (list: (number | null)[], skip: string[] = [], bonus = 0) => {
    const fills = exportFills(
      {
        columns: cols,
        bonusTarget: "tx4",
        scores: marks("a", list),
        bonus: [{ studentId: "a", plus: bonus, minus: 0 }],
      },
      {
        rows: [{ row: 9, studentId: "a" }],
        ...pickedMap(pick),
        best: bestGroups(cols, slots, pick, skip),
      },
    );
    expect(fills).toHaveLength(4);
    return ["E", "F", "G", "H"].map((l) => fills.find((f) => f.col === l)!.value);
  };

  it("keeps the fixed column and writes the highest others in the book's order", () => {
    // the teacher's example: 1 9 5 6 8, three highest → 9 6 8
    expect(line([7, 1, 9, 5, 6, 8])).toEqual([7, 9, 6, 8]);
    // the fixed column stays even when it is the highest or the lowest
    expect(line([0, 9, 9, 9, 1, 1])).toEqual([0, 9, 9, 9]);
    expect(line([10, 0, 1, 2, 3, null])).toEqual([10, 1, 2, 3]);
  });

  it("clears what a student has no mark for, counts the bonus, leaves out skipped columns", () => {
    expect(line([null, 4, null, null, 6, null])).toEqual([null, 4, 6, null]);
    expect(line([7, 1, 9, 5, 6, 8], [], 2)).toEqual([7, 9, 7, 8]); // TX4 = 5 + 2
    expect(line([7, 1, 9, 5, 6, 8], ["tx3"])).toEqual([7, 5, 6, 8]);
  });

  it("is remembered, never a clash", () => {
    expect(defaultPick(cols, slots, pick)).toEqual(pick);
    expect(pickClashes(pick)).toEqual([]);
  });
});

describe("importing SMAS into a book again", () => {
  it("keeps the web's sub-scores and own columns, takes SMAS's columns by key", () => {
    const subs = { labels: ["O1"], mode: "avg" as const, split: true };
    const before = [
      { key: "tx1", kind: "tx" as const, label: "TX1", subs },
      { key: "tx2", kind: "tx" as const, label: "TX2" },
      { key: "gk", kind: "gk" as const, label: "GK" },
      { key: "tx9", kind: "tx" as const, label: "Miệng" },
    ];
    const imported = [
      { key: "tx1", kind: "tx" as const, label: "TX1", smasCode: "TX1" },
      { key: "tx2", kind: "tx" as const, label: "TX2", smasCode: "TX2" },
      { key: "gk", kind: "gk" as const, label: "GK", smasCode: "DDGgk" },
    ];
    expect(mergeImportedColumns(before, imported)).toEqual([
      { key: "tx1", kind: "tx", label: "TX1", smasCode: "TX1", subs },
      { key: "tx2", kind: "tx", label: "TX2", smasCode: "TX2" },
      { key: "gk", kind: "gk", label: "GK", smasCode: "DDGgk" },
      { key: "tx9", kind: "tx", label: "Miệng" },
    ]);
  });
});

describe("nextTxColumn (Lấy điểm tự động)", () => {
  it("takes the first TX column nobody has a score in, else adds TX3 after the last TX", async () => {
    const { defaultColumns, nextTxColumn } = await import("./scores");
    const cols = defaultColumns(2);
    expect(nextTxColumn(cols, new Set())).toMatchObject({ key: "tx1", columns: null });
    expect(nextTxColumn(cols, new Set(["tx1", "gk"]))).toMatchObject({ key: "tx2", columns: null });
    const added = nextTxColumn(cols, new Set(["tx1", "tx2"]));
    expect(added).toMatchObject({ key: "tx3", label: "TX3" });
    expect("columns" in added && added.columns!.map((c) => c.key)).toEqual([
      "tx1",
      "tx2",
      "tx3",
      "gk",
      "ck",
      "nx",
    ]);
  });

  it("stops at 20 columns", async () => {
    const { nextTxColumn } = await import("./scores");
    const full = Array.from({ length: 20 }, (_, i) => ({
      key: `tx${i + 1}`,
      kind: "tx" as const,
      label: `TX${i + 1}`,
    }));
    const used = new Set(full.map((c) => c.key));
    expect(nextTxColumn(full, used)).toHaveProperty("error");
  });
});

describe("điểm phụ và cộng/trừ tự động", () => {
  it("shows the average of the sub-scores, rounded to one decimal", async () => {
    const { subValue } = await import("./scores");
    const cells = (...n: number[]) => n.map((num, slot) => ({ slot, num, green: false }));
    expect(subValue(cells(5, 5, 8), "avg")).toBe(6);
    expect(subValue(cells(7, 8, 8), "avg")).toBe(7.7);
    expect(subValue(cells(2, 3), "sum")).toBe(5);
    expect(subValue(cells(6, 7), "sum")).toBe(10);
    expect(subValue([], "avg", 3)).toBeNull();
    // the leftover bonus is added to the total before dividing: (4+4+10+4−1)/3
    expect(subValue(cells(4, 4, 10), "avg", 3)).toBe(7);
    expect(subValue(cells(1), "avg", -5)).toBe(0);
  });

  it("counts every record at once with its own points", async () => {
    const { autoBonus, netBonus, greensDue } = await import("./scores");
    expect(autoBonus({ phat_bieu: 3, lam_tot: 1, khong_lam_bai: 2 }, {})).toEqual({
      plus: 5,
      minus: 2,
    });
    expect(autoBonus({ phat_bieu: 2 }, { phat_bieu: 0.5 })).toEqual({ plus: 1, minus: 0 });
    expect(netBonus({ plus: 1, minus: 0, autoPlus: 17, autoMinus: 1, converted: 0 })).toBe(17);
    expect(greensDue(17)).toBe(1);
    expect(greensDue(10)).toBe(0);
    expect(greensDue(25)).toBe(2);
    expect(greensDue(20)).toBe(1);
  });

  it("moves green 10s on when a mark is put in their slot", async () => {
    const { placeSub, addGreens, firstFreeSlot } = await import("./scores");
    const g = (slot: number) => ({ slot, num: 10, green: true });
    const n = (slot: number, num: number) => ({ slot, num, green: false });
    expect(addGreens([n(0, 5), n(1, 6)], 2)).toEqual([n(0, 5), n(1, 6), g(2), g(3)]);
    expect(placeSub([n(0, 5), g(2), g(3)], 2, 8)).toEqual([n(0, 5), n(2, 8), g(3), g(4)]);
    expect(placeSub([n(0, 5)], 0, 7)).toEqual([n(0, 7)]);
    expect(firstFreeSlot([n(0, 5), g(1), n(3, 4)])).toBe(2);
  });

  it("averages whatever is filled so far (tạm tính)", async () => {
    const { termAverage, defaultColumns } = await import("./scores");
    const cols = defaultColumns(2, false);
    expect(termAverage(cols, { tx1: 7, tx2: 8 })).toMatchObject({
      average: null,
      provisional: 7.5,
    });
    expect(termAverage(cols, { tx1: 7, gk: 8 }).provisional).toBe(7.7);
  });
});

describe("vào điểm hàng loạt: bulkCells", () => {
  it("a blank clears the typed mark of a named column but keeps a green 10", async () => {
    const { bulkCells } = await import("./scores");
    const col = {
      key: "tx1",
      kind: "tx" as const,
      label: "TX1",
      subs: { labels: ["1.1", "1.2"], mode: "avg" as const },
    };
    const before = [
      { slot: 0, num: 8, green: false },
      { slot: 1, num: 10, green: true },
    ];
    expect(bulkCells(col, before, { kind: "slot", slot: 0 }, null)).toEqual([before[1]]);
    expect(bulkCells(col, before, { kind: "slot", slot: 1 }, null)).toEqual(before);
  });
});

/** The SMAS fixture with an instructions tab first and the score sheet copied into a second tab. */
function multiTab(): Uint8Array {
  const files = unzipSync(fixture());
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]!);
  files["xl/worksheets/sheet2.xml"] = strToU8(
    '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Hướng dẫn</t></is></c></row></sheetData></worksheet>',
  );
  files["xl/worksheets/sheet3.xml"] = strToU8(sheet);
  files["xl/workbook.xml"] = strToU8(
    strFromU8(files["xl/workbook.xml"]!).replace(
      /<sheets>.*<\/sheets>/,
      '<sheets><sheet name="Hướng dẫn" sheetId="2" r:id="rId9" /><sheet name="Toán 11A1" sheetId="1" r:id="rId1" /><sheet name="Bản sao" sheetId="3" r:id="rId10" state="hidden" /></sheets>',
    ),
  );
  files["xl/_rels/workbook.xml.rels"] = strToU8(
    strFromU8(files["xl/_rels/workbook.xml.rels"]!).replace(
      "</Relationships>",
      '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/></Relationships>',
    ),
  );
  return zipSync(files);
}

describe("SMAS file with several tabs", () => {
  it("lists every tab and reads the ones that are SMAS score sheets", () => {
    const tabs = readSmasWorkbook(multiTab());
    expect(tabs.map((t) => [t.name, !!t.sheet, t.hidden])).toEqual([
      ["Hướng dẫn", false, false],
      ["Toán 11A1", true, false],
      ["Bản sao", true, true],
    ]);
    expect(tabs[0]!.error).toMatch(/SMAS/);
    expect(tabs[2]!.sheet!.sheetPath).toBe("xl/worksheets/sheet3.xml");
  });
  it("takes the first visible score sheet when no tab is named", () => {
    const s = readSmasSheet(multiTab());
    expect(s.sheetPath).toBe("xl/worksheets/sheet1.xml");
    expect(s.className).toBe("11A1");
    expect(readSmasSheet(multiTab(), "xl/worksheets/sheet3.xml").sheetPath).toBe(
      "xl/worksheets/sheet3.xml",
    );
  });
  it("says so when no tab is a score sheet", () => {
    const tabs = readSmasWorkbook(multiTab()).map((t) => ({ ...t, sheet: null }));
    expect(() => smasTabsOrError(tabs)).toThrow(/Không tab nào trong 3 tab/);
  });
  it("says which book column every file column goes into and how it starts", () => {
    const sheet = readSmasSheet(fixture());
    const cols = bookColumnsFrom(sheet);
    const fresh = importColumnPlan(sheet, cols, null);
    expect(fresh.rows.map((r) => r.to)).toEqual(cols.map((c) => c.label));
    expect(fresh.rows.every((r) => r.state === "new" && defaultWay(r) === "fill")).toBe(true);
    const tx1 = cols.find((c) => c.kind === "tx")!;
    const gk = cols.find((c) => c.kind === "gk")!;
    const ck = cols.find((c) => c.kind === "ck")!;
    const existing = {
      columns: [
        { ...tx1, subs: { labels: ["O1"], mode: "avg" as const, split: true } },
        ...cols.filter((c) => c.key !== tx1.key && c.kind !== "ck"),
        { key: "old", kind: "tx" as const, label: "TX9", smasCode: "X" },
      ],
      filled: { [gk.key]: 30 },
      marks: { [tx1.key]: { s1: 8 } },
    };
    const cells = [
      { studentId: "s1", key: tx1.key, num: 8, txt: null },
      { studentId: "s2", key: tx1.key, num: 6, txt: null },
    ];
    const plan = importColumnPlan(sheet, cols, existing, cells);
    const by = (k: string) => plan.rows.find((r) => r.key === k)!;
    expect(by(tx1.key)).toMatchObject({ state: "subs", same: 1 });
    expect(defaultWay(by(tx1.key))).toBe("skip");
    expect(by(gk.key)).toMatchObject({ state: "marks", has: 30 });
    expect(defaultWay(by(gk.key))).toBe("keep");
    expect(by(ck.key).state).toBe("new");
    expect(plan.dropped).toEqual(["TX9"]);
  });

  it("splits the file's marks by the way each column is imported", () => {
    const cells = [
      { studentId: "a", key: "tx1", num: 8, txt: null },
      { studentId: "a", key: "tx2", num: 7, txt: null },
      { studentId: "b", key: "tx2", num: 5, txt: null },
      { studentId: "a", key: "gk", num: 9, txt: null },
      { studentId: "a", key: "ck", num: 6, txt: null },
      { studentId: "a", key: "nx", num: null, txt: "Tốt" },
    ];
    const out = splitImport(cells, { tx1: "keep", tx2: "new", gk: "over", ck: "skip" });
    expect(out.fill.map((c) => c.key)).toEqual(["tx1", "nx"]);
    expect(out.over.map((c) => c.key)).toEqual(["gk"]);
    expect(out.subs).toEqual([
      {
        key: "tx2",
        way: "new",
        cells: [
          { studentId: "a", num: 7 },
          { studentId: "b", num: 5 },
        ],
      },
    ]);
  });
});

describe("points of the in-class records", () => {
  it("Không làm bài tập −1, Làm thiếu/chép thiếu bài −0,5", () => {
    expect(BEHAVIOR_LABEL.khong_lam_bai).toBe("Không làm bài tập");
    expect(DEFAULT_POINTS.khong_lam_bai).toBe(-1);
    expect(BEHAVIOR_LABEL.khong_chuan_bi).toBe("Làm thiếu/chép thiếu bài");
    expect(DEFAULT_POINTS.khong_chuan_bi).toBe(-0.5);
    expect(autoBonus({ khong_lam_bai: 2, khong_chuan_bi: 3 }, {})).toEqual({ plus: 0, minus: 3.5 });
  });
});
