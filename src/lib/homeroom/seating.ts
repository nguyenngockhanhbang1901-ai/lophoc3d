// Seat plan of a class (pure): tổ (columns of desks) × rows × seats at a desk, and the ways to
// share the class out: at random, or with so many boys and girls in each tổ; chosen students sit
// at the front desks, everyone else goes anywhere.
import { z } from "zod";
import type { Gender } from "./profiles";

export const seatPlanSchema = z.object({
  groups: z.number().int().min(1).max(8),
  rows: z.number().int().min(1).max(12),
  perDesk: z.number().int().min(1).max(4),
  /** seat ("tổ-row-place", from 0) → student */
  seats: z.record(z.string().regex(/^\d-\d{1,2}-\d$/), z.string().uuid()),
  /** students asked to sit at the front desks */
  front: z.array(z.string().uuid()).max(60).default([]),
});
export type SeatPlan = z.infer<typeof seatPlanSchema>;

export interface SeatStudent {
  id: string;
  gender: Gender | null;
}
/** Boys and girls wanted in a tổ. */
export interface GroupCount {
  nam: number;
  nu: number;
}

export const seatKey = (group: number, row: number, place: number) => `${group}-${row}-${place}`;
export const parseSeat = (key: string) => {
  const [group, row, place] = key.split("-").map(Number) as [number, number, number];
  return { group, row, place };
};
export const seatLabel = (key: string) => {
  const s = parseSeat(key);
  return `Tổ ${s.group + 1}, bàn ${s.row + 1}`;
};

export function emptyPlan(students: number): SeatPlan {
  const groups = 4;
  const perDesk = 2;
  return {
    groups,
    perDesk,
    rows: Math.min(12, Math.max(5, Math.ceil(students / (groups * perDesk)))),
    seats: {},
    front: [],
  };
}

/** Shared out as evenly as whole numbers allow: 10 in 4 → 3, 3, 2, 2. */
export function evenly(total: number, parts: number): number[] {
  return Array.from({ length: parts }, (_, i) => Math.floor((total + parts - 1 - i) / parts));
}

/** Even numbers of boys and girls per tổ; the tổ with one more boy gets one fewer girl. */
export function evenCounts(students: readonly SeatStudent[], groups: number): GroupCount[] {
  const nam = evenly(students.filter((s) => s.gender === "nam").length, groups);
  const nu = evenly(students.filter((s) => s.gender === "nu").length, groups).reverse();
  return nam.map((n, i) => ({ nam: n, nu: nu[i]! }));
}

export type Random = () => number;
export function shuffled<T>(list: readonly T[], random: Random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** What stops this plan from being made, in words, or null. */
export function planProblem(
  shape: Pick<SeatPlan, "groups" | "rows" | "perDesk">,
  students: readonly SeatStudent[],
  counts: readonly GroupCount[] | null,
): string | null {
  const room = shape.rows * shape.perDesk;
  if (room * shape.groups < students.length)
    return `Chỉ có ${room * shape.groups} chỗ cho ${students.length} học sinh. Hãy tăng số bàn.`;
  if (!counts) return null;
  const sum = (k: keyof GroupCount) => counts.reduce((a, c) => a + c[k], 0);
  for (const [k, name] of [
    ["nam", "nam"],
    ["nu", "nữ"],
  ] as const) {
    const have = students.filter((s) => s.gender === k).length;
    if (sum(k) !== have) return `Lớp có ${have} ${name}, các tổ đang chia ${sum(k)} ${name}.`;
  }
  const full = counts.findIndex((c) => c.nam + c.nu > room);
  return full >= 0 ? `Tổ ${full + 1} chỉ có ${room} chỗ.` : null;
}

/**
 * Seat everyone. `counts` null: any mix; otherwise that many boys and girls in each tổ (students
 * without a gender on file fill what is left). `front` students take the first desks of the tổ.
 */
export function arrange(
  shape: Pick<SeatPlan, "groups" | "rows" | "perDesk">,
  students: readonly SeatStudent[],
  options: { counts: readonly GroupCount[] | null; front: readonly string[] },
  random: Random = Math.random,
): SeatPlan {
  const { groups, rows, perDesk } = shape;
  const room = rows * perDesk;
  const chosen = new Set(options.front);
  const teams: SeatStudent[][] = Array.from({ length: groups }, () => []);
  const size = evenly(students.length, groups);
  const left = options.counts?.map((c) => ({ ...c })) ?? null;
  const fits = (g: number, s: SeatStudent) => {
    if (teams[g]!.length >= room) return false;
    if (!left) return teams[g]!.length < size[g]!;
    if (s.gender) return left[g]![s.gender] > 0;
    // not known: only where the boys and girls still to come leave a seat
    return teams[g]!.length + left[g]!.nam + left[g]!.nu < room;
  };
  const put = (s: SeatStudent, order: number[]) => {
    const g =
      order.find((x) => fits(x, s)) ?? order.find((x) => teams[x]!.length < room) ?? order[0]!;
    teams[g]!.push(s);
    if (left && s.gender && left[g]![s.gender] > 0) left[g]![s.gender]--;
  };
  const all = shuffled(students, random);
  const frontIn = (g: number) => teams[g]!.filter((s) => chosen.has(s.id)).length;
  const order = () => shuffled([...Array(groups).keys()], random);
  // front students first, one tổ after another, so the first desks are shared
  for (const s of all.filter((x) => chosen.has(x.id)))
    put(
      s,
      order().sort((a, b) => frontIn(a) - frontIn(b)),
    );
  for (const s of all.filter((x) => !chosen.has(x.id)))
    put(
      s,
      order().sort((a, b) => teams[a]!.length - teams[b]!.length),
    );
  const seats: Record<string, string> = {};
  teams.forEach((team, g) => {
    const first = team.filter((s) => chosen.has(s.id));
    const rest = shuffled(
      team.filter((s) => !chosen.has(s.id)),
      random,
    );
    [...first, ...rest].forEach((s, i) => {
      seats[seatKey(g, Math.floor(i / perDesk), i % perDesk)] = s.id;
    });
  });
  return {
    groups,
    rows,
    perDesk,
    seats,
    front: students.filter((s) => chosen.has(s.id)).map((s) => s.id),
  };
}

/** Two seats change places (either may be empty). */
export function swapSeats(plan: SeatPlan, a: string, b: string): SeatPlan {
  const seats = { ...plan.seats };
  const [x, y] = [seats[a], seats[b]];
  delete seats[a];
  delete seats[b];
  if (x) seats[b] = x;
  if (y) seats[a] = y;
  return { ...plan, seats };
}

/** The plan with only students still in the class, and those without a seat. */
export function fitPlan(
  plan: SeatPlan,
  ids: readonly string[],
): { plan: SeatPlan; unseated: string[] } {
  const here = new Set(ids);
  const used = new Set<string>();
  const seats: Record<string, string> = {};
  for (const [k, id] of Object.entries(plan.seats)) {
    const s = parseSeat(k);
    if (!here.has(id) || used.has(id)) continue;
    if (s.group >= plan.groups || s.row >= plan.rows || s.place >= plan.perDesk) continue;
    used.add(id);
    seats[k] = id;
  }
  return {
    plan: { ...plan, seats, front: plan.front.filter((id) => here.has(id)) },
    unseated: ids.filter((id) => !used.has(id)),
  };
}

/** Put a student in the first empty seat from the front. */
export function seatAt(plan: SeatPlan, student: string): SeatPlan {
  for (let r = 0; r < plan.rows; r++)
    for (let g = 0; g < plan.groups; g++)
      for (let p = 0; p < plan.perDesk; p++) {
        const k = seatKey(g, r, p);
        if (!plan.seats[k]) return { ...plan, seats: { ...plan.seats, [k]: student } };
      }
  return plan;
}

/** A guess from the middle name, only to fill the form in: the teacher checks it. */
export function guessGender(fullName: string): Gender | null {
  const middle = fullName.trim().split(/\s+/).slice(1, -1);
  if (middle.includes("Thị")) return "nu";
  if (middle.includes("Văn")) return "nam";
  return null;
}
