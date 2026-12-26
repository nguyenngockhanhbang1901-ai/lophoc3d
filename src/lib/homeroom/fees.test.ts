import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  apply,
  cellOf,
  emptyBook,
  fromLocal,
  owing,
  paidNow,
  readMoney,
  reminderText,
  toLocal,
  totals,
  unpaid,
  whenText,
  type Fee,
  type Op,
} from "./fees";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const AT = "2026-12-26T01:20:00.000Z";
const fee: Fee = { id: "hoc-phi", name: "Học phí", amount: 300_000, due: "2026-12-20", note: "" };
const fund: Fee = { id: "quy-lop", name: "Quỹ lớp", amount: 100_000, due: null, note: "" };
const start = () =>
  [fee, fund].reduce((b, f) => apply(b, { t: "fee", fee: f, follow: true }), emptyBook());
const pay = (id: string, s: string, p: object | null): Op => ({
  t: "pay",
  fee: id,
  set: { [s]: p ? { paid: 0, cut: 0, at: AT, note: "", ...p } : null },
});

describe("thu chi", () => {
  it("mỗi khoản một dấu tick: đủ, một phần, giảm, miễn", () => {
    expect(cellOf(fee, undefined)).toMatchObject({ state: "none", left: 300_000 });
    expect(cellOf(fee, paidNow(fee, undefined, AT))).toMatchObject({ state: "done", left: 0 });
    const part = { paid: 100_000, cut: 0, at: AT, note: "" };
    expect(cellOf(fee, part)).toMatchObject({ state: "part", left: 200_000 });
    const half = { paid: 0, cut: 150_000, at: AT, note: "hộ cận nghèo" };
    expect(cellOf(fee, half)).toMatchObject({ state: "none", due: 150_000, left: 150_000 });
    const full = paidNow(fee, half, AT);
    expect(full).toMatchObject({ paid: 150_000, cut: 150_000, note: "hộ cận nghèo" });
    expect(cellOf(fee, full).state).toBe("done");
    expect(cellOf(fee, { ...half, cut: 300_000 })).toMatchObject({ state: "free", left: 0 });
    // the reduction stays when the tick is taken away
    expect(unpaid(full)).toMatchObject({ paid: 0, cut: 150_000 });
    expect(unpaid(paidNow(fee, undefined, AT))).toBeNull();
  });
  it("em còn thiếu, quá hạn đứng trước; tổng tiền", () => {
    let b = apply(start(), pay("hoc-phi", A, { paid: 300_000 }));
    b = apply(b, {
      t: "spend",
      spend: {
        id: "chi-1",
        day: "2026-12-22",
        name: "Hoa",
        amount: 50_000,
        fee: "quy-lop",
        note: "",
      },
    });
    const o = owing(b, [A, B], "2026-12-26");
    expect(o.map((x) => [x.studentId, x.left, x.late])).toEqual([
      [B, 400_000, true],
      [A, 100_000, false],
    ]);
    expect(totals(b, [A, B])).toEqual({
      due: 800_000,
      paid: 300_000,
      left: 500_000,
      cut: 0,
      spent: 50_000,
    });
    // money of a student who left still counts
    expect(totals(b, [B]).paid).toBe(300_000);
    expect(reminderText("An", o[0]!)).toContain("- Học phí: 300.000 đ (hạn 20/12/2026)");
  });
  it("đổi mức thu, xóa khoản", () => {
    const b = apply(start(), pay("hoc-phi", A, { paid: 300_000 }));
    const up = { ...fee, amount: 350_000 };
    const stay = apply(b, { t: "fee", fee: up, follow: true });
    expect(cellOf(up, stay.pays["hoc-phi"]![A]).state).toBe("done");
    // the same operation sent twice changes nothing more
    expect(apply(stay, { t: "fee", fee: up, follow: true })).toEqual(stay);
    const more = apply(b, { t: "fee", fee: up, follow: false });
    expect(cellOf(up, more.pays["hoc-phi"]![A]).left).toBe(50_000);
    const gone = apply(b, { t: "unfee", id: "hoc-phi" });
    expect(gone.pays["hoc-phi"]).toBeUndefined();
    expect(apply(gone, pay("hoc-phi", A, { paid: 1 }))).toEqual(gone);
  });
  it("đọc số tiền và giờ Việt Nam", () => {
    expect(
      ["150.000", "150k", "1,5k", "1tr2", "2 triệu", "150000đ", "abc", ""].map(readMoney),
    ).toEqual([150_000, 150_000, 1_500, 1_200_000, 2_000_000, 150_000, null, null]);
    expect(whenText(AT)).toBe("26/12/2026 08:20");
    expect(fromLocal(toLocal(AT))).toBe(AT);
  });
});

const store = vi.hoisted(() => ({
  now: null as unknown,
  old: [] as unknown[],
  between: null as null | (() => void),
}));
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async () => structuredClone(store.old.length ? store.old.shift() : store.now),
  writeKept: async (_: string, v: unknown) => {
    store.now = structuredClone(v);
    store.between?.();
    store.between = null;
  },
}));
const { writeFees } = await import("./fees.server");

describe("ghi sổ không mất tick", () => {
  beforeEach(() => {
    store.now = { ...start(), rev: 5, stamp: "x" };
    store.old = [];
    store.between = null;
  });
  it("máy khác ghi xen vào thì ghi lại, giữ cả hai", async () => {
    const other = apply(start(), pay("quy-lop", B, { paid: 100_000 }));
    store.between = () => (store.now = { ...other, rev: 6, stamp: "khac" });
    const b = await writeFees("o", "c", [pay("hoc-phi", A, { paid: 300_000 })], 5);
    expect(b.pays["hoc-phi"]![A]!.paid).toBe(300_000);
    expect(b.pays["quy-lop"]![B]!.paid).toBe(100_000);
    expect(store.now).toEqual(b);
  });
  it("kho trả bản cũ thì chờ, không ghi đè lên bản mới", async () => {
    store.now = { ...apply(start(), pay("quy-lop", B, { paid: 100_000 })), rev: 8, stamp: "moi" };
    store.old = [{ ...start(), rev: 7, stamp: "cu" }];
    const b = await writeFees("o", "c", [pay("hoc-phi", A, { paid: 300_000 })], 8);
    expect(b.pays["quy-lop"]![B]!.paid).toBe(100_000);
  });
  it("sổ hỏng thì báo lỗi, không coi là sổ trống", async () => {
    store.now = { fees: "?" };
    await expect(writeFees("o", "c", [pay("hoc-phi", A, null)], 0)).rejects.toThrow("bị lỗi");
  });
});
