import { describe, expect, it } from "vitest";
import {
  autoBonus,
  bonusRuleSchema,
  bookItems,
  DEFAULT_RULE,
  editItems,
  isGood,
  kindSchema,
  labelOf,
  pointsOf,
  shareItems,
  unitKind,
  type BehaviorKind,
  type ItemEdit,
} from "./scores";

const row = (kind: BehaviorKind, v: Partial<ItemEdit> = {}): ItemEdit => {
  const was = bookItems(null).find((i) => i.kind === kind)!;
  return { was, good: isGood(kind), label: was.label, points: Math.abs(was.points), ...v };
};
const all = () => bookItems(null).map((i) => row(i.kind));
let n = 0;
const next = (good: boolean): BehaviorKind =>
  `${good ? "cong" : "tru"}_abcd${"efghij"[n++ % 6]}` as BehaviorKind;

describe("the teacher's own list of things to record", () => {
  it("an untouched book works as before", () => {
    expect(bookItems(null).map((i) => i.kind)).toHaveLength(6);
    expect(bookItems(null).some((i) => i.off)).toBe(false);
    const old = { ...DEFAULT_RULE, points: { mat_trat_tu: -2 } };
    expect(pointsOf(old)).toMatchObject({ mat_trat_tu: -2, phat_bieu: 1 });
  });
  it("Mất trật tự becomes Thiếu dụng cụ học tập: old records keep their name and points", () => {
    const rows = all().map((r) =>
      r.was!.kind === "mat_trat_tu" ? { ...r, label: "Thiếu dụng cụ học tập", points: 0.5 } : r,
    );
    const items = editItems(bookItems(null), rows, (k) => k === "mat_trat_tu", next);
    const rule = { ...DEFAULT_RULE, items };
    expect(bonusRuleSchema.safeParse(rule).success).toBe(true);
    const mine = items.find((i) => i.label === "Thiếu dụng cụ học tập")!;
    expect(mine).toMatchObject({ points: -0.5 });
    expect(kindSchema.safeParse(mine.kind).success).toBe(true);
    expect(mine.kind).toMatch(/^[a-z_]{2,30}$/); // what the database takes
    expect(isGood(mine.kind)).toBe(false);
    expect(labelOf("mat_trat_tu", bookItems(rule))).toBe("Mất trật tự");
    expect(bookItems(rule).find((i) => i.kind === "mat_trat_tu")!.off).toBe(true);
    expect(autoBonus({ mat_trat_tu: 2, [mine.kind]: 1 }, pointsOf(rule))).toEqual({
      plus: 0,
      minus: 2.5,
    });
  });
  it("only the wording: the same records under the new name", () => {
    const rows = all().map((r) =>
      r.was!.kind === "mat_trat_tu" ? { ...r, label: "Nói chuyện riêng", sameThing: true } : r,
    );
    const items = editItems(bookItems(null), rows, () => true, next);
    expect(items.find((i) => i.kind === "mat_trat_tu")).toMatchObject({
      label: "Nói chuyện riêng",
    });
    expect(items.some((i) => i.off)).toBe(false);
  });
  it("an own item never used goes without a trace, a used one is kept switched off", () => {
    const mine = { kind: "tru_abcdz" as const, label: "Đi muộn", points: -1 };
    const before = [...bookItems(null), mine];
    expect(editItems(before, all(), () => false, next).some((i) => i.kind === mine.kind)).toBe(
      false,
    );
    expect(editItems(before, all(), () => true, next).find((i) => i.kind === mine.kind)).toEqual({
      ...mine,
      off: true,
    });
  });
  it("a typed bonus is written down as something the book still records", () => {
    const items = [{ kind: "cong_abcdy" as const, label: "Giúp bạn", points: 0.5 }];
    const rule = { ...DEFAULT_RULE, items };
    expect(unitKind(null, true)!.kind).toBe("phat_bieu");
    expect(unitKind(rule, true)!.kind).toBe("cong_abcdy");
    expect(unitKind(rule, false)).toBeNull();
  });
  it("another book takes the list over and keeps what its records need", () => {
    const items = [{ kind: "tru_abcdx" as const, label: "Thiếu dụng cụ", points: -1 }];
    const rule = shareItems({ ...DEFAULT_RULE, points: { phat_bieu: 0.5 } }, items);
    expect(rule.items!.filter((i) => !i.off)).toEqual(items);
    expect(pointsOf(rule).phat_bieu).toBe(0.5);
    expect(bonusRuleSchema.safeParse(rule).success).toBe(true);
  });
});
