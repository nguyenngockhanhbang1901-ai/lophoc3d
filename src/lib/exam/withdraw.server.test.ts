import { beforeEach, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import { readSettings } from "./assignment";

let db: FakeDb;
vi.mock("./db.server", () => ({ examDb: () => db }));
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
const { withdrawMarks } = await import("./withdraw.server");

const B = "b0000000-0000-4000-8000-000000000000";
const EXAM = "e0000000-0000-4000-8000-000000000000";
const OTHER = "e0000000-0000-4000-8000-000000000001";
const who = (i: number) => `a0000000-0000-4000-8000-00000000000${i}`;
const link = (more: object) => ({ bookId: B, column: "tx1", slot: 34, mode: "replace", ...more });
const nums = (slot: number) =>
  db
    .rows("gb_subscores")
    .filter((r) => r["slot"] === slot)
    .map((r) => [r["student_id"], r["num"]]);
const labels = () =>
  (db.rows("gb_books")[0]!["columns"] as { subs: { labels: string[] } }[])[0]!.subs.labels;

beforeEach(() => {
  db = new FakeDb();
  db.rows("gb_books").push({
    id: B,
    class_id: "c",
    columns: [
      {
        key: "tx1",
        kind: "tx",
        label: "TX1",
        subs: { labels: ["O1", "O2", "O3", "O4", "O5"], mode: "avg", split: true },
      },
    ],
  });
  db.rows("exam_assignments").push(
    { id: EXAM, class_id: "c", settings: {} },
    { id: OTHER, class_id: "c", settings: { gradebook: link({ slot: 30 }) } },
  );
  for (let i = 0; i < 6; i++) {
    db.rows("exam_attempts").push({
      id: `t${i}`,
      assignment_id: EXAM,
      student_id: who(i),
      score: 2 + i,
      attempt_no: 1,
      counts_toward_attempts: true,
      status: "submitted",
    });
    // the other exam happened to give the same marks
    for (const slot of [30, 34])
      db.rows("gb_subscores").push({
        book_id: B,
        student_id: who(i),
        column_key: "tx1",
        slot,
        num: 2 + i,
        green: false,
      });
  }
});

it("takes out marks left by a link that was switched off, with their empty column", async () => {
  const r = await withdrawMarks(EXAM, B, readSettings({}));
  expect(r).toEqual({ cells: 6, columns: ["O5"] });
  expect(nums(34)).toEqual([]);
  expect(nums(30)).toHaveLength(6);
  expect(labels()).toEqual(["O1", "O2", "O3", "O4"]);
  expect(await withdrawMarks(EXAM, B, readSettings({}))).toEqual({ cells: 0, columns: [] });
});
it("keeps what the teacher typed, gives back what the cell held before", async () => {
  db.rows("gb_subscores").find((r) => r["slot"] === 34 && r["student_id"] === who(0))!["num"] = 9;
  const was = readSettings({ gradebook: link({ base: { [who(1)]: 8 } }) });
  expect((await withdrawMarks(EXAM, B, was)).cells).toBe(5);
  expect(nums(34)).toEqual([
    [who(0), 9],
    [who(1), 8],
  ]);
  expect(labels()).toHaveLength(5);
});
it("does not touch a column that only happens to share a few marks", async () => {
  for (const r of db.rows("gb_subscores"))
    if (r["slot"] === 34 && [who(0), who(1)].includes(r["student_id"] as string)) r["num"] = 10;
  expect((await withdrawMarks(EXAM, B, readSettings({}))).cells).toBe(0);
});
