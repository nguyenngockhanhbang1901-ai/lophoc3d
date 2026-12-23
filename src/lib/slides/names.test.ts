import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLAN,
  pickNames,
  readNames,
  splitGroups,
  writeNames,
  type CallPlan,
} from "./names";

const list = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: `Em ${i}` }));
const plan = (p: Partial<CallPlan>): CallPlan => ({ ...DEFAULT_PLAN, ...p });
const hints = {
  // s0 lowest … s11 highest
  means: Object.fromEntries(list.map((p, i) => [p.id, i * 0.8])),
  spoke: Object.fromEntries(list.map((p, i) => [p.id, i < 4 ? 0 : 5])),
};
const many = (p: Partial<CallPlan>, times = 600) => {
  const seen: Record<string, number> = {};
  for (let i = 0; i < times; i++)
    for (const w of pickNames(list, plan({ repeat: true, ...p }), [], hints).who)
      seen[w.id] = (seen[w.id] ?? 0) + 1;
  return seen;
};
const sum = (seen: Record<string, number>, ids: number[]) =>
  ids.reduce((n, i) => n + (seen[`s${i}`] ?? 0), 0);

describe("pickNames", () => {
  it("without repeats calls everyone once before anyone twice, several at a time too", () => {
    for (const count of [1, 3, 5]) {
      let called: string[] = [];
      const order: string[] = [];
      while (order.length < 12) {
        const r = pickNames(list, plan({ count }), called);
        expect(new Set(r.who.map((p) => p.id)).size).toBe(count);
        order.push(...r.who.map((p) => p.id));
        called = r.called;
      }
      expect(new Set(order.slice(0, 12)).size).toBe(12);
    }
  });
  it("with repeats the same student can come again, never twice in one draw", () => {
    const all = list.map((p) => p.id);
    expect(
      pickNames(list, plan({ repeat: true }), all.slice(0, 11), hints, () => 0).who[0]!.id,
    ).toBe("s0");
    expect(new Set(pickNames(list, plan({ repeat: true, count: 10 }), all).who).size).toBe(10);
  });
  it("leans towards the wanted students without leaving the others out", () => {
    const low = [0, 1, 2, 3];
    const high = [8, 9, 10, 11];
    for (const [kind, want, other] of [
      ["weak", low, high],
      ["strong", high, low],
      ["rare", low, high],
    ] as const) {
      const seen = many({ kind });
      expect(sum(seen, want), kind).toBeGreaterThan(sum(seen, other) * 2.5);
      expect(sum(seen, other), kind).toBeGreaterThan(0);
    }
  });
  it("a mixed pair has one of each side", () => {
    for (let i = 0; i < 40; i++) {
      const n = pickNames(list, plan({ kind: "mix", count: 2 }), [], hints).who.map((p) =>
        Number(p.id.slice(1)),
      );
      expect(Math.min(...n)).toBeLessThan(4);
      expect(Math.max(...n)).toBeGreaterThan(7);
    }
  });
  it("calls the chosen ones in order, then goes on evenly, leaving out who is away", () => {
    const p = plan({ kind: "list", chosen: ["s7", "gone", "s2"], count: 2 });
    const a = pickNames(list, p, []);
    expect(a.who.map((x) => x.id)).toEqual(["s7", "s2"]);
    const b = pickNames(list, p, a.called);
    expect(b.who.some((x) => ["s7", "s2"].includes(x.id))).toBe(false);
  });
  it("takes any number, up to the whole class", () => {
    const big = Array.from({ length: 45 }, (_, i) => ({ id: `b${i}`, name: `Em ${i}` }));
    expect(pickNames(big, plan({ count: 27 }), []).who).toHaveLength(27);
    expect(new Set(pickNames(big, plan({ count: 99 }), ["b1"]).who).size).toBe(45);
  });
  it("copes with small and empty classes", () => {
    expect(pickNames([], plan({}), []).who).toEqual([]);
    expect(pickNames(list.slice(0, 2), plan({ count: 5 }), []).who).toHaveLength(2);
    expect(pickNames(list.slice(0, 1), plan({}), ["s0"]).who).toHaveLength(1);
  });
});

it("splits the class into even groups, with balanced marks when wanted", () => {
  const g = splitGroups(list, 5, null);
  expect(g.map((x) => x.length).sort()).toEqual([2, 2, 2, 3, 3]);
  expect(new Set(g.flat()).size).toBe(12);
  const means = splitGroups(list, 3, hints.means).map(
    (x) => x.reduce((s, p) => s + hints.means[p.id]!, 0) / x.length,
  );
  expect(Math.max(...means) - Math.min(...means)).toBeLessThan(0.6);
});

it("keeps settings, but who was called or away only for today", () => {
  const s = {
    classId: "c",
    plans: { c: plan({ count: 3, kind: "weak" }) },
    day: "2000-01-01",
    called: { c: ["s1"] },
    away: { c: ["s2"] },
  };
  writeNames(s);
  expect(readNames()).toMatchObject({ classId: "c", plans: s.plans, called: {}, away: {} });
});
