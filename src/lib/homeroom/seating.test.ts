import { describe, expect, it } from "vitest";
import {
  arrange,
  evenCounts,
  evenly,
  fitPlan,
  guessGender,
  parseSeat,
  planProblem,
  seatAt,
  swapSeats,
  type SeatStudent,
} from "./seating";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const cls = (nam: number, nu: number, none = 0): SeatStudent[] =>
  Array.from({ length: nam + nu + none }, (_, i) => ({
    id: id(i),
    gender: i < nam ? "nam" : i < nam + nu ? "nu" : null,
  }));
function seeded(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}
const shape = { groups: 4, rows: 6, perDesk: 2 };

describe("sharing a class out", () => {
  it("shares numbers evenly", () => {
    expect(evenly(10, 4)).toEqual([3, 3, 2, 2]);
    expect(evenCounts(cls(18, 23), 4)).toEqual([
      { nam: 5, nu: 5 },
      { nam: 5, nu: 6 },
      { nam: 4, nu: 6 },
      { nam: 4, nu: 6 },
    ]);
  });

  it("seats everyone once, in the wanted numbers, front students at the front", () => {
    const students = cls(18, 22, 1);
    const counts = evenCounts(students, 4);
    expect(planProblem(shape, students, counts)).toBeNull();
    const front = [id(0), id(1), id(20), id(30), id(40)];
    for (let seed = 1; seed < 60; seed++) {
      const plan = arrange(shape, students, { counts, front }, seeded(seed));
      const seated = Object.entries(plan.seats);
      expect(new Set(seated.map(([, s]) => s)).size).toBe(41);
      for (let g = 0; g < 4; g++) {
        const team = seated.filter(([k]) => parseSeat(k).group === g);
        const of = (x: string) =>
          team.filter(([, s]) => students.find((q) => q.id === s)!.gender === x).length;
        expect({ nam: of("nam"), nu: of("nu") }).toEqual(counts[g]);
      }
      for (const s of front) expect(parseSeat(seated.find(([, x]) => x === s)![0]).row).toBe(0);
    }
  });

  it("at random keeps the tổ the same size and changes from one draw to the next", () => {
    const students = cls(20, 21);
    const a = arrange(shape, students, { counts: null, front: [] }, seeded(3));
    const b = arrange(shape, students, { counts: null, front: [] }, seeded(4));
    expect(a.seats).not.toEqual(b.seats);
    const sizes = [0, 1, 2, 3].map(
      (g) => Object.keys(a.seats).filter((k) => parseSeat(k).group === g).length,
    );
    expect([...sizes].sort()).toEqual([10, 10, 10, 11]);
  });

  it("says why a plan cannot be made", () => {
    expect(planProblem({ groups: 2, rows: 2, perDesk: 2 }, cls(5, 5), null)).toMatch(/8 chỗ/);
    expect(planProblem(shape, cls(4, 4), [{ nam: 4, nu: 3 }])).toBe(
      "Lớp có 4 nữ, các tổ đang chia 3 nữ.",
    );
  });
});

describe("changing a plan", () => {
  const plan = arrange(shape, cls(2, 1), { counts: null, front: [] }, seeded(2));
  it("swaps two seats, one of them empty", () => {
    const [k, s] = Object.entries(plan.seats)[0]!;
    const moved = swapSeats(plan, k, "3-5-1");
    expect(moved.seats["3-5-1"]).toBe(s);
    expect(moved.seats[k]).toBeUndefined();
    expect(swapSeats(moved, k, "3-5-1").seats).toEqual(plan.seats);
  });
  it("drops students who left and names those without a seat", () => {
    const r = fitPlan(plan, [id(0), id(1), id(9)]);
    expect(r.unseated).toEqual([id(9)]);
    expect(Object.keys(r.plan.seats)).toHaveLength(2);
    expect(fitPlan(seatAt(r.plan, id(9)), [id(0), id(1), id(9)]).unseated).toEqual([]);
  });
  it("guesses a gender only from Thị / Văn in the middle", () => {
    expect(guessGender("Trần Thị Thúy Vy")).toBe("nu");
    expect(guessGender("Nguyễn Văn Bảo")).toBe("nam");
    expect(guessGender("Nguyễn Thanh Văn")).toBeNull();
  });
});
