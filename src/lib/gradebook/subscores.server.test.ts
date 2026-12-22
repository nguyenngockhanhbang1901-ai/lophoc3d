import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";

let db: FakeDb;
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));

const {
  refreshBook,
  setSub,
  bonusColumn,
  removeSubColumn,
  splitColumn,
  mergeColumn,
  setClassSubs,
  setBulkSubs,
  clearColumns,
} = await import("./subscores.server");

const BOOK = "b0000000-0000-4000-8000-000000000000";
const CLASS = "c0000000-0000-4000-8000-000000000000";
const AN = "a0000000-0000-4000-8000-000000000000";
const TERM = { from: "2026-09-01", to: "2027-01-15" };

function book(columns: unknown[]) {
  const b = {
    id: BOOK,
    class_id: CLASS,
    subject: "Toán",
    columns,
    bonus_target: null,
    bonus_rule: null,
  };
  db.rows("gb_books").push({ ...b });
  return b as never as Parameters<typeof refreshBook>[0];
}
const tx = (key: string, label: string, subs?: unknown) => ({
  key,
  kind: "tx",
  label,
  ...(subs ? { subs } : {}),
});
const mark = () =>
  db.rows("gb_scores").find((r) => r["student_id"] === AN && r["column_key"] === "tx1")?.["num"];
const subs = () =>
  db
    .rows("gb_subscores")
    .filter((r) => r["student_id"] === AN)
    .sort((a, b) => Number(a["slot"]) - Number(b["slot"]))
    .map((r) => [r["slot"], r["num"], r["green"]]);

beforeEach(() => {
  db = new FakeDb();
  db.rows("exam_students").push({ id: AN, class_id: CLASS, full_name: "An" });
});

describe("điểm phụ on the server", () => {
  it("averages the sub-scores with the leftover bonus into the column's mark", async () => {
    const b = book([
      tx("tx1", "TX1", { labels: ["1.1", "1.2", "1.3"], mode: "avg" }),
      tx("tx2", "TX2"),
    ]);
    expect(bonusColumn(b)).toBe("tx1");
    for (const [slot, n] of [
      [0, 4],
      [1, 4],
      [2, 10],
    ])
      await setSub(b, AN, "tx1", slot!, n!);
    // 4 times "phát biểu" (+1 each), once "không làm bài" (−1): (4+4+10+4−1)/3 = 7
    for (let i = 0; i < 4; i++)
      db.rows("hr_behavior_events").push({
        class_id: CLASS,
        subject: "Toán",
        day: "2026-10-01",
        student_id: AN,
        kind: "phat_bieu",
      });
    db.rows("hr_behavior_events").push({
      class_id: CLASS,
      subject: "Toán",
      day: "2026-10-02",
      student_id: AN,
      kind: "khong_lam_bai",
    });
    await refreshBook(b, TERM);
    expect(mark()).toBe(7);
    expect(db.rows("gb_bonus")[0]).toMatchObject({ auto_plus: 4, auto_minus: 1, converted: 0 });
  });

  it("turns a bonus above 10 into a green 10 that moves on when its slot gets a mark", async () => {
    const b = book([tx("tx1", "TX1")]);
    db.rows("gb_scores").push({
      book_id: BOOK,
      student_id: AN,
      column_key: "tx1",
      num: 6,
      txt: null,
    });
    for (let i = 0; i < 17; i++)
      db.rows("hr_behavior_events").push({
        class_id: CLASS,
        subject: "Toán",
        day: "2026-10-01",
        student_id: AN,
        kind: "phat_bieu",
      });
    await refreshBook(b, TERM);
    // TX1 got sub-scores (the 6 became 1.1), one green 10, 7 left over: (6 + 10 + 7) / 2 → 10
    expect(subs()).toEqual([
      [0, 6, false],
      [1, 10, true],
    ]);
    expect(db.rows("gb_bonus")[0]).toMatchObject({ converted: 10 });
    expect(mark()).toBe(10);
    // refreshing again changes nothing (the bonus is not spent twice)
    await refreshBook(b, TERM);
    expect(subs()).toHaveLength(2);

    // a mark typed into the green's slot pushes the green to 1.3
    await setSub(b, AN, "tx1", 1, 5);
    expect(subs()).toEqual([
      [0, 6, false],
      [1, 5, false],
      [2, 10, true],
    ]);
    const cols = db.rows("gb_books")[0]!["columns"] as { subs?: { labels: string[] } }[];
    expect(cols[0]!.subs!.labels).toEqual(["1.1", "1.2", "1.3"]);

    // records undone: the green stays
    db.tables.set("hr_behavior_events", []);
    await refreshBook(b, TERM);
    expect(subs()).toHaveLength(3);
    // green 10s are never taken back: (6 + 5 + 10) / 3 = 7
    expect(mark()).toBe(7);
  });

  it("removes a sub-score column for the class and moves later columns and exam links along", async () => {
    const b = book([tx("tx1", "TX1", { labels: ["1.1", "1.2", "1.3"], mode: "avg" })]);
    for (const [slot, n] of [
      [0, 4],
      [1, 6],
      [2, 9],
    ])
      await setSub(b, AN, "tx1", slot!, n!);
    db.rows("exam_assignments").push(
      {
        id: "x1",
        owner_id: "t",
        settings: { gradebook: { bookId: BOOK, column: "tx1", slot: 1 } },
      },
      {
        id: "x2",
        owner_id: "t",
        settings: { gradebook: { bookId: BOOK, column: "tx1", slot: 2 } },
      },
    );
    expect(await removeSubColumn(b, "t", "tx1", 1)).toBe(1);
    expect(subs()).toEqual([
      [0, 4, false],
      [1, 9, false],
    ]);
    const cols = db.rows("gb_books")[0]!["columns"] as { subs?: { labels: string[] } }[];
    expect(cols[0]!.subs!.labels).toEqual(["1.1", "1.3"]);
    const g = (id: string) =>
      (
        db.rows("exam_assignments").find((r) => r["id"] === id)!["settings"] as {
          gradebook: unknown;
        }
      ).gradebook;
    expect(g("x1")).toBeNull();
    expect(g("x2")).toMatchObject({ slot: 1 });
    await expect(removeSubColumn(b, "t", "tx1", 0)).resolves.toBe(1);
    await expect(removeSubColumn(b, "t", "tx1", 0)).rejects.toThrow("ít nhất một");
  });

  it("splits one table into Điểm ở lớp + online, and merges it back, keeping each mark", async () => {
    const BINH = "b1000000-0000-4000-8000-000000000000";
    db.rows("exam_students").push({ id: BINH, class_id: CLASS, full_name: "Bình" });
    const b = book([tx("tx1", "TX1", { labels: ["1.1", "1.2", "1.3", "1.4"], mode: "avg" })]);
    // An: 10 (typed), 9 (exam x1 in 1.2), 10 (typed); Bình: only 1.2 (exam) and 1.4 (typed)
    for (const [slot, n] of [
      [0, 10],
      [1, 9],
      [3, 10],
    ])
      await setSub(b, AN, "tx1", slot!, n!);
    await setSub(b, BINH, "tx1", 1, 6);
    await setSub(b, BINH, "tx1", 3, 7);
    db.rows("exam_assignments").push({
      id: "x1",
      owner_id: "t",
      settings: { gradebook: { bookId: BOOK, column: "tx1", slot: 1, mode: "replace" } },
    });
    await refreshBook(b, TERM);
    const before = mark();
    await splitColumn(b, "t", "tx1");
    expect(subs()).toEqual([
      [0, 10, false],
      [1, 10, false],
      [30, 9, false],
    ]);
    const binh = db
      .rows("gb_subscores")
      .filter((r) => r["student_id"] === BINH)
      .map((r) => [r["slot"], r["num"]])
      .sort((x, y) => Number(x[0]) - Number(y[0]));
    expect(binh).toEqual([
      [0, 7],
      [30, 6],
    ]);
    const col = () =>
      (db.rows("gb_books")[0]!["columns"] as { subs: { labels: string[]; split: boolean } }[])[0]!
        .subs;
    expect(col()).toMatchObject({ labels: ["O1"], split: true });
    const link = () =>
      (db.rows("exam_assignments")[0]!["settings"] as { gradebook: { slot: number } }).gradebook;
    expect(link().slot).toBe(30);
    await refreshBook(b, TERM);
    expect(mark()).toBe(before);

    // this student's own class marks: one more for An only
    await setClassSubs(b, AN, "tx1", [
      { num: 10, from: 0 },
      { num: 10, from: 1 },
      { num: 10, from: null },
    ]);
    await refreshBook(b, TERM);
    // A: 10, 10, 10 and 9 → 39/4 = 9,75 → 9,8
    expect(mark()).toBe(9.8);
    expect(binh.length).toBe(2);

    await mergeColumn(b, "t", "tx1");
    // the longest class list (An's 3) comes first, then the online column
    expect(col()).toMatchObject({ labels: ["1.1", "1.2", "1.3", "1.4"], split: false });
    expect(subs().map((x) => x[0])).toEqual([0, 1, 2, 3]);
    expect(link().slot).toBe(3);
  });

  it("removes an online column for the class without touching class marks", async () => {
    const b = book([tx("tx1", "TX1", { labels: ["O1", "O2"], mode: "avg", split: true })]);
    await setSub(b, AN, "tx1", 0, 8);
    await setSub(b, AN, "tx1", 30, 5);
    await setSub(b, AN, "tx1", 31, 7);
    expect(await removeSubColumn(b, "t", "tx1", 30)).toBe(1);
    expect(subs()).toEqual([
      [0, 8, false],
      [30, 7, false],
    ]);
    await expect(removeSubColumn(b, "t", "tx1", 0)).rejects.toThrow("riêng từng học sinh");
    // the last online column may go too
    await removeSubColumn(b, "t", "tx1", 30);
    const cols = db.rows("gb_books")[0]!["columns"] as { subs: { labels: string[] } }[];
    expect(cols[0]!.subs.labels).toEqual([]);
  });

  it("vào điểm hàng loạt: replaces a named column, adds a new one, turns sub-scores on", async () => {
    const BINH = "b1000000-0000-4000-8000-000000000000";
    db.rows("exam_students").push({ id: BINH, class_id: CLASS, full_name: "Bình" });
    const b = book([tx("tx1", "TX1", { labels: ["1.1", "1.2"], mode: "avg" }), tx("tx2", "TX2")]);
    await setSub(b, AN, "tx1", 1, 4);
    await setSub(b, BINH, "tx1", 1, 6);
    // column 1.2 replaced as a whole: An gets 9, Bình's blank clears her 6
    expect(
      await setBulkSubs(b, "tx1", { kind: "slot", slot: 1 }, [
        { studentId: AN, num: 9 },
        { studentId: BINH, num: null },
      ]),
    ).toEqual({ slot: 1, label: "1.2" });
    expect(subs()).toEqual([[1, 9, false]]);
    expect(db.rows("gb_subscores").some((r) => r["student_id"] === BINH)).toBe(false);
    // a new column 1.3 for the class
    expect(
      await setBulkSubs(b, "tx1", { kind: "new" }, [
        { studentId: AN, num: 7 },
        { studentId: BINH, num: 8 },
      ]),
    ).toEqual({ slot: 2, label: "1.3" });
    expect(subs()).toEqual([
      [1, 9, false],
      [2, 7, false],
    ]);
    const labels = () =>
      (db.rows("gb_books")[0]!["columns"] as { key: string; subs?: { labels: string[] } }[]).map(
        (c) => c.subs?.labels ?? null,
      );
    expect(labels()).toEqual([["1.1", "1.2", "1.3"], null]);
    // a plain TX column with marks: they become 2.1, the bulk marks 2.2
    db.rows("gb_scores").push({ book_id: BOOK, student_id: AN, column_key: "tx2", num: 5 });
    expect(
      await setBulkSubs(b, "tx2", { kind: "new" }, [
        { studentId: AN, num: 6 },
        { studentId: BINH, num: null },
      ]),
    ).toEqual({ slot: 1, label: "2.2" });
    expect(labels()[1]).toEqual(["2.1", "2.2"]);
    await expect(
      setBulkSubs(b, "tx1", { kind: "slot", slot: 7 }, [{ studentId: AN, num: 1 }]),
    ).rejects.toThrow("Không có cột điểm phụ này");
    await expect(
      setBulkSubs(b, "tx1", { kind: "new" }, [{ studentId: AN, num: null }]),
    ).rejects.toThrow("Chưa nhập điểm nào");
  });

  it("vào điểm hàng loạt: one more Điểm ở lớp mark, or an online column, of a split column", async () => {
    const b = book([tx("tx1", "TX1", { labels: ["O1"], mode: "avg", split: true })]);
    await setSub(b, AN, "tx1", 0, 8);
    await setSub(b, AN, "tx1", 30, 5);
    expect(await setBulkSubs(b, "tx1", { kind: "class" }, [{ studentId: AN, num: 6 }])).toEqual({
      slot: null,
      label: null,
    });
    expect(await setBulkSubs(b, "tx1", { kind: "new" }, [{ studentId: AN, num: 9 }])).toEqual({
      slot: 31,
      label: "O2",
    });
    expect(subs()).toEqual([
      [0, 8, false],
      [1, 6, false],
      [30, 5, false],
      [31, 9, false],
    ]);
  });

  it("xóa điểm nhiều cột: empties plain cells and typed sub-scores, keeps green 10s", async () => {
    const b = book([tx("tx1", "TX1", { labels: ["1.1", "1.2"], mode: "avg" }), tx("tx2", "TX2")]);
    await setSub(b, AN, "tx1", 0, 4);
    db.rows("gb_subscores").push({
      book_id: BOOK,
      student_id: AN,
      column_key: "tx1",
      slot: 1,
      num: 10,
      green: true,
    });
    db.rows("gb_scores").push({ book_id: BOOK, student_id: AN, column_key: "tx2", num: 5 });
    await setSub(b, AN, "tx1", 2, 7);
    // only column 1.3 first, then the whole of TX1 with TX2
    await clearColumns(b, [{ key: "tx1", slots: [2] }]);
    expect(subs()).toEqual([
      [0, 4, false],
      [1, 10, true],
    ]);
    await clearColumns(b, [{ key: "tx1" }, { key: "tx2" }]);
    expect(subs()).toEqual([[1, 10, true]]);
    expect(db.rows("gb_scores").some((r) => r["column_key"] === "tx2")).toBe(false);
    await expect(clearColumns(b, [{ key: "zz" }])).rejects.toThrow("Chưa chọn cột điểm nào");
  });
});

describe("online exams as điểm cộng / trừ", () => {
  const EXAM = "e0000000-0000-4000-8000-000000000000";
  const paper = (score: number, no = 1, status = "submitted") =>
    db.rows("exam_attempts").push({
      id: `p${no}`,
      assignment_id: EXAM,
      student_id: AN,
      score,
      attempt_no: no,
      counts_toward_attempts: true,
      status,
    });
  const link = (tiers: unknown, bookId = BOOK) =>
    db.rows("exam_assignments").push({
      id: EXAM,
      class_id: CLASS,
      title: "Đề 2",
      settings: { scale: 10, scoreRule: "highest", bonus: { bookId, tiers } },
    });
  const row = () => db.rows("gb_bonus").find((r) => r["student_id"] === AN);
  const STEPS = [
    { from: 5, points: 1 },
    { from: 0, points: -1 },
  ];

  it("adds at the step reached, takes off below, and never adds twice", async () => {
    const b = book([tx("tx1", "TX1")]);
    link(STEPS);
    await refreshBook(b, TERM);
    expect(row()).toMatchObject({ auto_plus: 0, auto_minus: 0 }); // no paper: nothing
    paper(4.75);
    await refreshBook(b, TERM);
    await refreshBook(b, TERM);
    expect(row()).toMatchObject({ auto_plus: 0, auto_minus: 1 });
    // regraded to exactly 5: the step counts from 5 up
    db.rows("exam_attempts")[0]!["score"] = 5;
    await refreshBook(b, TERM);
    expect(row()).toMatchObject({ auto_plus: 1, auto_minus: 0 });
    // turned off: gone
    db.rows("exam_assignments")[0]!["settings"] = { scale: 10 };
    await refreshBook(b, TERM);
    expect(row()).toMatchObject({ auto_plus: 0, auto_minus: 0 });
  });

  it("counts next to the records and ignores another book's exams", async () => {
    const b = book([tx("tx1", "TX1")]);
    db.rows("hr_behavior_events").push({
      class_id: CLASS,
      subject: "Toán",
      day: "2026-10-01",
      student_id: AN,
      kind: "phat_bieu",
    });
    link([...STEPS, { from: 8, points: 2.5 }]);
    paper(9);
    await refreshBook(b, TERM, [AN]);
    expect(row()).toMatchObject({ auto_plus: 3.5, auto_minus: 0 });
    const s = db.rows("exam_assignments")[0]!["settings"] as { bonus: { bookId: string } };
    s.bonus.bookId = EXAM;
    await refreshBook(b, TERM, [AN]);
    expect(row()).toMatchObject({ auto_plus: 1, auto_minus: 0 });
  });

  it("a bonus typed by hand keeps the exam's part apart from the records", async () => {
    const { syncBonus } = await import("./bonus-sync.server");
    const b = book([tx("tx1", "TX1")]) as never as Parameters<typeof syncBonus>[0];
    link(STEPS);
    paper(7);
    await syncBonus(b, "t1", AN, TERM, 3, 0);
    expect(db.rows("hr_behavior_events")).toHaveLength(2); // 1 from the exam + 2 records
    await expect(syncBonus(b, "t1", AN, TERM, 0, 0)).rejects.toThrow("Bài thi trực tuyến");
  });
});
