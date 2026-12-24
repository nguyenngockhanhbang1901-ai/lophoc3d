import { expect, it } from "vitest";
import { examCounts, readSettings } from "./assignment";
import { everyRow } from "./rows";

it("reads past the first thousand rows", async () => {
  const all = Array.from({ length: 2038 }, (_, id) => ({ id }));
  const query = {
    order: () => query,
    range: (a: number, b: number) =>
      Promise.resolve({ data: all.slice(a, Math.min(b + 1, a + 1000)), error: null }),
  };
  expect(await everyRow(() => query, "id")).toHaveLength(2038);
});

it("counts students, not papers, and only those of the class", () => {
  const settings = readSettings({ cancelledScore: { mode: "drop", picks: { p4: true } } });
  const paper = (id: string, student_id: string, status: "submitted" | "cancelled_network") => ({
    id,
    student_id,
    status,
  });
  expect(
    examCounts(
      settings,
      ["a", "b", "c", "d"],
      [
        paper("p1", "a", "cancelled_network"),
        paper("p2", "a", "submitted"),
        paper("p3", "b", "cancelled_network"),
        paper("p4", "c", "cancelled_network"),
        paper("p5", "gone", "submitted"),
      ],
    ),
  ).toEqual({ studentCount: 4, startedCount: 3, finishedCount: 2, workingCount: 0 });
});
