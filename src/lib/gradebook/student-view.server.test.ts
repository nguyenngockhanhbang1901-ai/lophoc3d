import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";

let db: FakeDb;
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
const { studentGrades } = await import("./student-view.server");
const { yearAverages } = await import("./student-view");

const T = "t0000000-0000-4000-8000-000000000000";
const C = "c0000000-0000-4000-8000-000000000000";
const AN = "a0000000-0000-4000-8000-000000000000";
const BINH = "b1000000-0000-4000-8000-000000000000";
const cols = [
  { key: "tx1", kind: "tx", label: "TX1", subs: { labels: ["1.1", "1.2"], mode: "avg" } },
  { key: "tx2", kind: "tx", label: "TX2" },
  { key: "gk", kind: "gk", label: "GK" },
  { key: "ck", kind: "ck", label: "CK" },
  { key: "nx", kind: "nx", label: "Nhận xét" },
];
const book = (id: string, semester: number, extra: Record<string, unknown> = {}) =>
  db.rows("gb_books").push({
    id,
    owner_id: T,
    class_id: C,
    subject: "Toán",
    semester,
    school_year: "2026-2027",
    columns: cols,
    bonus_target: "tx2",
    ...extra,
  });
const score = (b: string, s: string, key: string, num: number | null, txt: string | null = null) =>
  db.rows("gb_scores").push({ book_id: b, student_id: s, column_key: key, num, txt });

beforeEach(() => {
  db = new FakeDb();
});

describe("studentGrades", () => {
  it("shows only the student's own marks, bonus counted, comments hidden", async () => {
    book("k1", 1);
    book("x", 1, { class_id: "other" });
    score("k1", AN, "tx1", 8.5);
    score("k1", AN, "tx2", 7);
    score("k1", AN, "nx", null, "Lười học");
    score("k1", BINH, "gk", 3);
    score("x", AN, "gk", 1);
    db.rows("gb_subscores").push(
      { book_id: "k1", student_id: AN, column_key: "tx1", slot: 0, num: 8, green: false },
      { book_id: "k1", student_id: AN, column_key: "tx1", slot: 1, num: 9, green: false },
      { book_id: "k1", student_id: BINH, column_key: "tx1", slot: 0, num: 2, green: false },
    );
    db.rows("gb_bonus").push({
      book_id: "k1",
      student_id: AN,
      plus: 1,
      minus: 0,
      auto_plus: 0,
      auto_minus: 0,
      converted: 0,
    });
    const [b, ...rest] = await studentGrades({ id: AN, class_id: C, owner_id: T });
    expect(rest).toEqual([]);
    expect(b!.marks.map((m) => [m.label, m.value])).toEqual([
      ["TX1", 8.5],
      ["TX2", 8],
      ["GK", null],
      ["CK", null],
    ]);
    expect(b!.marks[0]!.subs).toEqual([
      { label: "1.1", num: 8, green: false },
      { label: "1.2", num: 9, green: false },
    ]);
    expect(JSON.stringify(b)).not.toContain("Lười");
    expect(b!.provisional).toBe(true);
    expect(b!.average).toBe(8.3);
  });

  it("settles first, so a stale penalty the teacher's book no longer has is not shown", async () => {
    book("k1", 1);
    score("k1", AN, "tx2", 7);
    db.rows("exam_students").push({ id: AN, class_id: C, owner_id: T });
    // left behind by an earlier rule: 6.43 used to cost a point
    db.rows("gb_bonus").push({
      book_id: "k1",
      student_id: AN,
      plus: 0,
      minus: 0,
      auto_plus: 0,
      auto_minus: 1,
      converted: 0,
    });
    const exam = (score: number) => {
      db.tables.set("exam_attempts", [
        {
          id: "t1",
          assignment_id: "e1",
          student_id: AN,
          attempt_no: 1,
          status: "submitted",
          score,
          counts_toward_attempts: true,
        },
      ]);
    };
    db.rows("exam_assignments").push({
      id: "e1",
      class_id: C,
      title: "Đề 2",
      settings: {
        bonus: {
          bookId: "11111111-0000-4000-8000-000000000000",
          tiers: [
            { from: 7, to: 8, points: 1 },
            { from: 0, under: 5, points: -1 },
          ],
        },
      },
    });
    const id = "11111111-0000-4000-8000-000000000000";
    for (const t of ["gb_books", "gb_scores", "gb_bonus"])
      for (const r of db.rows(t)) r[t === "gb_books" ? "id" : "book_id"] = id;
    const me = { id: AN, class_id: C, owner_id: T };
    exam(6.43);
    let [b] = await studentGrades(me);
    expect(b!.bonus).toMatchObject({ plus: 0, minus: 0 });
    expect(b!.marks[1]!.value).toBe(7);
    exam(4.29);
    [b] = await studentGrades(me);
    expect(b!.bonus).toMatchObject({ plus: 0, minus: 1 });
    expect(b!.marks[1]!.value).toBe(6);
  });

  it("final averages give a rank and a year average", async () => {
    book("k1", 1);
    book("k2", 2);
    for (const k of ["k1", "k2"]) {
      score(k, AN, "tx1", 8);
      db.rows("gb_subscores").push({
        book_id: k,
        student_id: AN,
        column_key: "tx1",
        slot: 0,
        num: 8,
        green: false,
      });
      score(k, AN, "tx2", 8);
      score(k, AN, "gk", 8);
      score(k, AN, "ck", k === "k1" ? 5 : 8);
    }
    const books = await studentGrades({ id: AN, class_id: C, owner_id: T });
    expect(books.map((b) => [b.semester, b.average, b.provisional, b.rank])).toEqual([
      [2, 8, false, "tot"],
      [1, 6.7, false, "kha"],
    ]);
    expect(yearAverages(books)).toEqual([{ subject: "Toán", schoolYear: "2026-2027", value: 7.6 }]);
  });
});
