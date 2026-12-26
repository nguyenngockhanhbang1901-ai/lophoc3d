import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addLines,
  addPairs,
  applyChanges,
  bookFrom,
  bookSchema,
  changesFrom,
  draftOf,
  firstTemplate,
  lookedAt,
  monthBefore,
  percent,
  templateFrom,
  weeksOfMonth,
  yearsOf,
  type HomeBook,
  type Known,
} from "./book";
import { bookDoc, scopeName, type DocNode } from "./book-doc";
import { bookDocx, pdfContent } from "./book-files";
import { dropBook, listBooks, readBook, saveBook } from "./book.server";
import { DEFAULT_WEEKLY_RULE } from "./weekly";

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async (p: string) => structuredClone(store.get(p) ?? null),
  writeKept: async (p: string, v: unknown) => void store.set(p, structuredClone(v)),
  dropKept: async (l: string[]) => l.forEach((p) => store.delete(p)),
  namesKept: async (f: string) =>
    [...store.keys()].filter((k) => k.startsWith(`${f}/`)).map((k) => k.slice(f.length + 1)),
}));
beforeEach(() => store.clear());

const make = (className = "11A2", schoolYear = "2026-2027") =>
  bookFrom(firstTemplate(), {
    id: "so-1",
    classId: null,
    className,
    schoolYear,
    teacher: "Cô Tường",
    name: `Sổ ${className}`,
    from: "2026-09-01",
    to: "2027-05-31",
  });
const known = (i: number, o: Partial<Known> = {}): Known => ({
  id: `hs-${i}`,
  name: ["Nguyễn Văn An", "Trần Thị Bình", "Phạm Quốc Cường"][i]!,
  birthDate: "2010-03-04",
  female: i === 1,
  ethnicity: "Kinh",
  address: "Ấp 3",
  phone: `091234560${i}`,
  role: i === 0 ? "Lớp trưởng" : "",
  group: "1",
  here: true,
  marks: ["T", "K", "", ""],
  ...o,
});
const textOf = (nodes: DocNode[]) => JSON.stringify(nodes);
const december = (b: HomeBook) => b.months.find((m) => m.m === "12")!;

describe("weeks and dates", () => {
  it("gives every school week to one month only, Monday to Saturday", () => {
    const b = make();
    const all = b.months.flatMap((m) => m.weeks).filter((w) => w.from);
    const starts = all.map((w) => w.from);
    expect(new Set(starts).size).toBe(starts.length);
    expect([...starts].sort()).toEqual(starts);
    for (const w of all) expect(new Date(w.from).getUTCDay()).toBe(1);
    expect(starts[0]).toBe("2026-08-31");
    expect(weeksOfMonth(2026, 12, "2026-09-01", "2027-05-31")[0]).toEqual({
      from: "2026-11-30",
      to: "2026-12-05",
    });
  });
  it("looks back on the week before, Sunday included, or on the same week", () => {
    const b = make();
    const w = december(b).weeks[3]!;
    expect(w.from).toBe("2026-12-21");
    expect(lookedAt(b, w)).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(lookedAt({ ...b, looksAt: "nay" }, w)).toEqual({ from: w.from, to: w.to });
    expect(monthBefore(b.months.find((m) => m.m === "1")!)).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });
  it("reads school years only when they follow each other", () => {
    expect(yearsOf("2026 - 2027")).toEqual([2026, 2027]);
    expect(yearsOf("2026-2028")).toBeNull();
  });
});

describe("template", () => {
  it("is a valid book and fills in year and class", () => {
    expect(bookSchema.safeParse(firstTemplate()).success).toBe(true);
    const b = make();
    expect(bookSchema.safeParse(b).success).toBe(true);
    const t = JSON.stringify(b);
    expect(t).not.toMatch(/\{(NH|N1|N2|LOP)\}/);
    expect(t).toContain("11A2");
  });
  it("speaks of thi tốt nghiệp only for grade 12", () => {
    const plan = (b: HomeBook) => b.months[0]!.plan;
    expect(plan(make("11A2"))).not.toContain("thi tốt nghiệp");
    expect(plan(make("12C4"))).toContain("thi tốt nghiệp");
  });
  it("keeps students and what was written out of a template made from a book", () => {
    let b = make();
    b = applyChanges(b, [known(0)], new Set(["new:hs-0"]));
    december(b).weeks[0]!.review = "- Em An phát biểu";
    const t = JSON.stringify(templateFrom(b));
    expect(t).not.toContain("Nguyễn Văn An");
    expect(t).not.toContain("phát biểu");
  });
});

describe("students of the class", () => {
  const all = [known(0), known(1), known(2)];
  const filled = () =>
    applyChanges(make(), all, new Set(changesFrom(make(), all).map((c) => c.key)));
  it("adds only what was ticked, and nothing twice", () => {
    expect(changesFrom(make(), all).filter((c) => c.key.startsWith("new:"))).toHaveLength(3);
    expect(applyChanges(make(), all, new Set()).students).toEqual([]);
    expect(applyChanges(make(), all, new Set(["new:hs-1"])).students.map((x) => x.name)).toEqual([
      "Trần Thị Bình",
    ]);
    const b = filled();
    expect(b.students).toHaveLength(3);
    expect(changesFrom(b, all)).toEqual([]);
  });
  it("does not tick a change over what the teacher wrote", () => {
    const b = filled();
    b.students.find((x) => x.id === "hs-0")!.phone = "0999";
    const c = changesFrom(b, all);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ from: "0999", to: "0912345600", on: false });
    expect(applyChanges(b, all, new Set()).students.find((x) => x.id === "hs-0")!.phone).toBe(
      "0999",
    );
  });
});

describe("numbers of a week", () => {
  const range = { from: "2026-12-14", to: "2026-12-20" };
  const facts = {
    students: [known(0), known(1)],
    events: [
      { studentId: "hs-0", day: "2026-12-14", kind: "phat_bieu" as const },
      { studentId: "hs-0", day: "2026-12-20", kind: "phat_bieu" as const },
      { studentId: "hs-0", day: "2026-12-21", kind: "phat_bieu" as const },
      { studentId: "la", day: "2026-12-15", kind: "phat_bieu" as const },
    ],
    absences: [],
    incidents: [
      {
        studentId: "hs-1",
        day: "2026-12-16",
        type: "vi_pham" as const,
        content: "Không đồng phục",
        points: -5,
      },
    ],
    rule: DEFAULT_WEEKLY_RULE,
  };
  it("counts the days of the week and this class only", () => {
    const d = draftOf(facts, range, false);
    expect(d.rows.map((r) => r.name)).toEqual(["Nguyễn Văn An", "Trần Thị Bình"]);
    expect(d.rows[0]!.plus).toContain("×2");
    expect(d.rows[1]!.faults).toContain("Không đồng phục");
    expect([...d.good, ...d.limits].join()).not.toContain("Trần Thị Bình");
  });
  it("names students in the lines only when asked", () => {
    expect(draftOf(facts, range, true).limits.join()).toContain("Bình");
  });
  it("is empty for a week without ticks", () => {
    expect(draftOf(facts, { from: "2026-10-05", to: "2026-10-11" }, false)).toEqual({
      good: [],
      limits: [],
      rows: [],
    });
  });
  it("adds lines once under what is there", () => {
    expect(addLines("- A", ["- A", "- B", " "])).toBe("- A\n- B");
    expect(addLines("", ["- A"])).toBe("- A");
  });
});

it("percentages and pairs", () => {
  expect(percent("12", "36")).toBe("33,33");
  expect(percent("", "36")).toBe("");
  expect(percent("1", "0")).toBe("");
  expect(addPairs(["42/23", "1/0", "x"])).toBe("43/23");
});

describe("files", () => {
  const book = () => {
    const b = applyChanges(make(), [known(0)], new Set(["new:hs-0"]));
    const w = december(b).weeks[3]!;
    w.review = "- Lớp ngoan <&>";
    w.rows = [{ name: "Nguyễn Văn An", plus: "+4", minus: "", faults: "", absent: "" }];
    return b;
  };
  it("a week holds that week only", () => {
    const b = book();
    const m = december(b);
    const scope = { kind: "week", month: m.id, week: m.weeks[3]!.id } as const;
    const t = textOf(bookDoc(b, scope, { skipEmpty: true }));
    expect(t).toContain("Lớp ngoan");
    expect(t).not.toContain("0912345600");
    expect(scopeName(b, scope)).toBeTruthy();
  });
  it("leaves out empty weeks, or keeps room for them", () => {
    const b = book();
    const n = (skipEmpty: boolean) =>
      textOf(bookDoc(b, { kind: "all" }, { skipEmpty })).split("Tuần thứ").length;
    expect(n(false)).toBeGreaterThan(n(true));
  });
  it("up to a month stops there", () => {
    const b = book();
    const t = textOf(bookDoc(b, { kind: "upto", month: december(b).id }, { skipEmpty: true }));
    expect(t).toContain("THÁNG 12");
    expect(t).not.toContain('HOẠT ĐỘNG THÁNG 1"');
  });
  it("every table row has as many cells as columns", () => {
    for (const n of bookDoc(book(), { kind: "all" }, { skipEmpty: false }))
      if (n.k === "table") for (const r of n.rows) expect(r).toHaveLength(n.widths.length);
  });
  it("makes PDF content and a Word file", () => {
    const nodes = bookDoc(book(), { kind: "all" }, { skipEmpty: false });
    expect(pdfContent(nodes).length).toBeGreaterThan(50);
    expect([...bookDocx(nodes, "Sổ").slice(0, 2)]).toEqual([0x50, 0x4b]);
  });
});

describe("keeping books", () => {
  it("does not write over a newer version", async () => {
    const b = make();
    const r = await saveBook("gv", b, false);
    if ("conflict" in r) throw new Error("conflict");
    expect(await saveBook("gv", b, false)).toEqual({ conflict: true });
    expect(await saveBook("gv", { ...b, rev: r.rev }, false)).toMatchObject({ rev: r.rev + 1 });
    expect(await saveBook("gv", b, true)).toMatchObject({ rev: r.rev + 2 });
  });
  it("keeps each teacher's books apart and the template out of the list", async () => {
    await saveBook("gv", make(), false);
    await saveBook("gv", firstTemplate(), false);
    expect((await listBooks("gv")).map((x) => x.id)).toEqual(["so-1"]);
    expect(await listBooks("khac")).toEqual([]);
    expect(await readBook("khac", "so-1")).toBeNull();
    await dropBook("gv", "so-1");
    expect(await listBooks("gv")).toEqual([]);
  });
});
