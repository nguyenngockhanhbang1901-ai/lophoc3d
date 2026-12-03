import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";

let db: FakeDb;
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));

const { refreshBook, setSub, bonusColumn, removeSubColumn } = await import("./subscores.server");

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
});
