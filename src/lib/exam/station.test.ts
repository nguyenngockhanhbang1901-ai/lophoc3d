import { describe, expect, it } from "vitest";
import {
  skipStationStep,
  itemStationSeconds,
  stationAnswer,
  stationPosition,
  stationSettingsSchema,
  stationTotalSeconds,
} from "./station";
import { countedAttempt, readSettings } from "./assignment";

const station = stationSettingsSchema.parse({
  enabled: true,
  mcq: 10,
  tf: 6,
  short: 30,
  perSlot: { "1": 15, "2": [4, 5, 6, 7] },
});

describe("chạy trạm times", () => {
  it("takes the default unless a question has its own time", () => {
    const slots = [{ kind: "mcq" as const }, { kind: "mcq" as const }, { kind: "tf" as const }];
    expect(stationTotalSeconds(station, slots)).toBe(10 + 15 + 22);
    expect(itemStationSeconds(station, { slot: 0, kind: "mcq" })).toEqual([10]);
    expect(itemStationSeconds(station, { slot: 3, kind: "tf" })).toEqual([6, 6, 6, 6]);
    expect(itemStationSeconds(station, { slot: 4, kind: "short" })).toEqual([30]);
  });

  it("lets a statement's time follow the statement when statements are shuffled", () => {
    expect(
      itemStationSeconds(station, { slot: 2, kind: "tf", statementOrder: [3, 0, 2, 1] }),
    ).toEqual([7, 4, 6, 5]);
  });

  it("knows which question and statement are open at any moment", () => {
    const items = [
      { kind: "mcq" as const, stationSeconds: [10] },
      { kind: "tf" as const, stationSeconds: [4, 5, 6, 7] },
    ];
    expect(stationPosition(items, 0, 9_999)).toMatchObject({ reachedIndex: 0, leftMs: 1 });
    expect(stationPosition(items, 0, 15_000).step).toMatchObject({ index: 1, statement: 1 });
    expect(stationPosition(items, 0, 32_000)).toMatchObject({ done: true, reachedIndex: 2 });
  });

  it("keeps only the open statements of a đúng/sai answer", () => {
    const items = [{ kind: "tf" as const, stationSeconds: [5, 5, 5, 5] }];
    const stored = { kind: "tf" as const, choices: [true, null, null, null] };
    const incoming = { kind: "tf" as const, choices: [false, false, true, null] };
    expect(stationAnswer(items, 0, 7_000, 0, incoming, stored)).toEqual({
      kind: "tf",
      choices: [true, false, null, null],
    });
    expect(stationAnswer(items, 0, 25_000, 0, incoming, stored)).toBeNull();
  });
});

describe("counted paper with papers cancelled for a lost connection", () => {
  const rows = [
    { id: "a", status: "cancelled_network" as const, score: 7, attempt_no: 1, counts: false },
    { id: "b", status: "submitted" as const, score: 6, attempt_no: 2, counts: true },
    { id: "c", status: "cancelled_edit" as const, score: null, attempt_no: 3, counts: true },
  ];
  it("takes the higher score when the cancelled paper counts", () => {
    expect(countedAttempt(rows, readSettings({}))?.id).toBe("a");
    expect(countedAttempt(rows, readSettings({ cancelledScore: { mode: "drop" } }))?.id).toBe("b");
    expect(
      countedAttempt(rows, readSettings({ cancelledScore: { mode: "drop", picks: { a: true } } }))
        ?.id,
    ).toBe("a");
  });
  it("never lets a lower cancelled score replace a better paper", () => {
    const lower = rows.map((r) => (r.id === "a" ? { ...r, score: 3 } : r));
    expect(countedAttempt(lower, readSettings({}))?.id).toBe("b");
  });
});

describe("Sang câu tiếp", () => {
  it("cuts the open step to the time used", () => {
    const items = [
      { kind: "mcq" as const, stationSeconds: [10] },
      { kind: "tf" as const, stationSeconds: [4, 5, 6, 7] },
    ];
    expect(skipStationStep(items, 0, 15_500)).toEqual([[10], [4, 1.5, 6, 7]]);
    expect(skipStationStep(items, 0, 40_000)).toBeNull();
  });
});
