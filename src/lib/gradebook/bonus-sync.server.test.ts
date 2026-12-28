import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";

let db: FakeDb;
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
const { planSide, recordDay, syncBonus, recordsFromManual } = await import("./bonus-sync.server");

const T = "t0000000-0000-4000-8000-000000000000";
const C = "c0000000-0000-4000-8000-000000000000";
const AN = "a0000000-0000-4000-8000-000000000000";
const TERM = { from: "2026-09-01", to: "2027-01-15" };
const BOOK = { id: "k1", class_id: C, subject: "Toán", bonus_rule: null };
let n = 0;
const ev = (kind: string, owner = T) =>
  db.rows("hr_behavior_events").push({
    id: `e${++n}`,
    class_id: C,
    student_id: AN,
    owner_id: owner,
    subject: "Toán",
    day: "2026-10-01",
    kind,
    created_at: `2026-10-01T00:00:${String(n).padStart(2, "0")}Z`,
  });
const kinds = () =>
  db
    .rows("hr_behavior_events")
    .map((r) => r["kind"])
    .sort();

beforeEach(() => {
  db = new FakeDb();
  n = 0;
});

describe("bonus boxes follow the records", () => {
  it("plans removals newest first, then whole records, then a small rest", () => {
    const e = (id: string, weight: number, own = true) => ({ id, weight, own });
    // the bigger one in the middle stays: taking it would mean a new record dated today
    expect(planSide([e("a", 1), e("b", 2), e("c", 1)], 2, 1)).toEqual({
      remove: ["c", "a"],
      add: 0,
      manual: 0,
    });
    // only bigger records left: the newest goes and the gap is filled
    expect(planSide([e("a", 2), e("b", 2)], 1, 1)).toEqual({
      remove: ["b", "a"],
      add: 1,
      manual: 0,
    });
    expect(planSide([e("a", 2), e("b", 2)], 3, 1)).toEqual({ remove: ["b"], add: 1, manual: 0 });
    expect(planSide([e("a", 1)], 3.5, 1)).toEqual({ remove: [], add: 2, manual: 0.5 });
    // someone else's record stays
    expect(planSide([e("a", 1, false), e("b", 1)], 0, 1)).toEqual({
      remove: ["b"],
      add: 0,
      manual: 0,
    });
    expect(recordDay(TERM, "2027-03-01")).toBe("2027-01-15");
    expect(recordDay(TERM, "2026-11-20")).toBe("2026-11-20");
  });

  it("typing a higher plus adds Phát biểu, a lower minus removes records", async () => {
    ev("phat_bieu");
    ev("lam_tot");
    ev("khong_lam_bai");
    ev("mat_trat_tu");
    // shown now: +3, −2 → typed +5, −1
    await syncBonus(BOOK, T, AN, TERM, 5, 1);
    expect(kinds()).toEqual(["khong_lam_bai", "lam_tot", "phat_bieu", "phat_bieu", "phat_bieu"]);
    expect(db.rows("gb_bonus")[0]).toMatchObject({ plus: 0, minus: 0 });
  });

  it("keeps the day the teacher chose for new records, never a day still to come", async () => {
    await syncBonus(BOOK, T, AN, TERM, 2, 0, "", "2026-11-20");
    expect(db.rows("hr_behavior_events").map((r) => r["day"])).toEqual([
      "2026-11-20",
      "2026-11-20",
    ]);
    await syncBonus(BOOK, T, AN, TERM, 3, 0, "", "2999-01-01");
    expect(db.rows("hr_behavior_events").map((r) => r["day"])).not.toContain("2999-01-01");
  });

  it("counts green 10s as spent: the box is what is left", async () => {
    for (let i = 0; i < 13; i++) ev("phat_bieu");
    db.rows("gb_bonus").push({ book_id: "k1", student_id: AN, plus: 0, minus: 0, converted: 10 });
    // shown +3 → typed +1: two Phát biểu go, 11 stay (10 of them already green)
    await syncBonus(BOOK, T, AN, TERM, 1, 0);
    expect(kinds()).toHaveLength(11);
  });

  it("turns an old manual bonus into records once", async () => {
    const rows = [
      { student_id: AN, plus: 2.5, minus: 1, auto_plus: 1, auto_minus: 0, converted: 0 },
    ];
    expect(await recordsFromManual(BOOK, T, TERM, rows)).toEqual([AN]);
    expect(kinds()).toEqual(["khong_lam_bai", "phat_bieu", "phat_bieu", "phat_bieu"]);
    expect(db.rows("gb_bonus")[0]).toMatchObject({ plus: 0.5, minus: 0 });
    expect(await recordsFromManual(BOOK, T, TERM, [{ ...rows[0]!, plus: 0.5, minus: 0 }])).toEqual(
      [],
    );
  });
});
