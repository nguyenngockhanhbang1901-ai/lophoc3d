import { describe, expect, it } from "vitest";
import { byDay, MAX_CALLS, timesCalled, withCall, type Call } from "./call-log";

const call = (id: string, at: string, ...who: string[]): Call => ({
  id,
  at: Date.parse(at),
  who: who.map((w) => ({ id: w, name: w })),
  kind: "even",
});
describe("history of calls", () => {
  it("keeps the latest first, once each, and not without end", () => {
    let log: Call[] = [];
    for (let i = 0; i < MAX_CALLS + 5; i++)
      log = withCall(log, { ...call(`c${i}`, "2026-12-29T08:00:00+07:00", "a"), at: 1000 + i });
    expect(log).toHaveLength(MAX_CALLS);
    expect(log[0]!.id).toBe(`c${MAX_CALLS + 4}`);
    expect(withCall(log, log[0]!)).toHaveLength(MAX_CALLS);
  });
  it("counts by student and puts calls under their day in Vietnam", () => {
    const log = [
      call("2", "2026-12-29T06:30:00+07:00", "a", "b"),
      call("1", "2026-12-28T23:30:00+07:00", "a"),
    ];
    expect(byDay(log).map((d) => d.day)).toEqual(["2026-12-29", "2026-12-28"]);
    const names = ["a", "b", "c"].map((x) => ({ id: x, name: x }));
    expect(timesCalled(log, names).map((p) => [p.id, p.times])).toEqual([
      ["c", 0],
      ["b", 1],
      ["a", 2],
    ]);
  });
});
