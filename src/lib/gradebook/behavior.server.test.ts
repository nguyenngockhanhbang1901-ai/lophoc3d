import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";

let db: FakeDb;
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
const { setBehaviorCount } = await import("./behavior.server");

const T = "t0000000-0000-4000-8000-000000000000";
const C = "c0000000-0000-4000-8000-000000000000";
const AN = "a0000000-0000-4000-8000-000000000000";
const base = {
  classId: C,
  studentId: AN,
  kind: "phat_bieu" as const,
  subject: "Toán",
  day: "2026-12-03",
};
const ev = (id: string, at: string, extra: Record<string, unknown> = {}) => ({
  id,
  class_id: C,
  student_id: AN,
  owner_id: T,
  day: "2026-12-03",
  kind: "phat_bieu",
  subject: "Toán",
  note: "",
  created_at: at,
  ...extra,
});
const mine = () =>
  db
    .rows("hr_behavior_events")
    .filter((r) => r["kind"] === "phat_bieu" && r["day"] === "2026-12-03");

beforeEach(() => {
  db = new FakeDb();
});

describe("setBehaviorCount", () => {
  it("adds the missing records", async () => {
    db.rows("hr_behavior_events").push(ev("e1", "2026-12-03T01:00:00Z"));
    const rows = await setBehaviorCount(T, { ...base, count: 3 });
    expect(rows).toHaveLength(3);
    expect(mine()).toHaveLength(3);
  });

  it("removes the newest extra ones and leaves other kinds and days alone", async () => {
    db.rows("hr_behavior_events").push(
      ev("e1", "2026-12-03T01:00:00Z"),
      ev("e2", "2026-12-03T02:00:00Z"),
      ev("e3", "2026-12-03T03:00:00Z"),
      ev("lb", "2026-12-03T03:00:00Z", { kind: "len_bang" }),
      ev("old", "2026-12-02T03:00:00Z", { day: "2026-12-02" }),
    );
    const rows = await setBehaviorCount(T, { ...base, count: 1 });
    expect(rows.map((r) => r.id)).toEqual(["e1"]);
    expect(
      db
        .rows("hr_behavior_events")
        .map((r) => r["id"])
        .sort(),
    ).toEqual(["e1", "lb", "old"]);
  });

  it("zero clears the day", async () => {
    db.rows("hr_behavior_events").push(ev("e1", "2026-12-03T01:00:00Z"));
    expect(await setBehaviorCount(T, { ...base, count: 0 })).toEqual([]);
    expect(mine()).toEqual([]);
  });
});
