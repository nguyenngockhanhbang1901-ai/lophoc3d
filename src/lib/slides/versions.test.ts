import { expect, it } from "vitest";
import { KEEP_DAYS, KEEP_RECENT, versionsToDrop } from "./versions";

it("keeps the newest dozen and one a day before that", () => {
  const now = Date.UTC(2026, 11, 23, 5);
  const list = Array.from({ length: 200 }, (_, i) => now - i * 3 * 3600_000);
  const drop = new Set(versionsToDrop(list));
  const kept = list.filter((t) => !drop.has(t));
  expect(kept.slice(0, KEEP_RECENT)).toEqual(list.slice(0, KEEP_RECENT));
  expect(kept).toHaveLength(KEEP_RECENT + KEEP_DAYS);
  const days = kept
    .slice(KEEP_RECENT)
    .map((t) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10));
  expect(new Set(days).size).toBe(KEEP_DAYS);
  expect(versionsToDrop(list.slice(0, 5))).toEqual([]);
});
