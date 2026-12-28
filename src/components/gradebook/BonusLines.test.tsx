import { describe, expect, it } from "vitest";
import { groupSameDay } from "./BonusLines";

describe("groupSameDay", () => {
  it("joins records of one kind, day and reason, and keeps other days apart", () => {
    const l = (day: string | null, what: string, points: number, reason = "") => ({
      day,
      what,
      reason,
      points,
    });
    expect(
      groupSameDay([
        l("2026-12-09", "Phát biểu", 0.5),
        l("2026-12-09", "Phát biểu", 0.5),
        l("2026-12-09", "Không làm BT", -1),
        l("2026-12-08", "Phát biểu", 0.5),
        l("2026-12-08", "Phát biểu", 0.5, "Lên bảng tốt"),
      ]),
    ).toEqual([
      { ...l("2026-12-09", "Phát biểu", 1), times: 2 },
      { ...l("2026-12-09", "Không làm BT", -1), times: 1 },
      { ...l("2026-12-08", "Phát biểu", 0.5), times: 1 },
      { ...l("2026-12-08", "Phát biểu", 0.5, "Lên bảng tốt"), times: 1 },
    ]);
  });
});
