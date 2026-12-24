// A student's own practice (pure): cards coming back at growing intervals, the weekly goal, badges.
import { z } from "zod";
import { addDays, type Iso } from "@/lib/homeroom/periods";
import { CARDS } from "./cards";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int().min(0).max(10_000);
export const goalSchema = z.object({
  practice: z.number().int().min(0).max(200),
  cards: z.number().int().min(0).max(300),
});
export type Goal = z.infer<typeof goalSchema>;
export const studySchema = z.object({
  goal: goalSchema.default({ practice: 10, cards: 20 }),
  /** per day: wrong questions done again (p), cards looked at (c) */
  days: z.record(day, z.object({ p: count, c: count })).default({}),
  /** what already counted today, so the same question or card counts once a day */
  today: z
    .object({ day, ids: z.array(z.string().max(60)).max(1000) })
    .nullable()
    .default(null),
  /** card → box 0–5 and the day it comes back */
  cards: z.record(z.string(), z.object({ b: z.number().int().min(0).max(5), d: day })).default({}),
  /** Mondays of the weeks whose goal was reached */
  met: z.array(day).max(200).default([]),
});
export type Study = z.infer<typeof studySchema>;
export const emptyStudy = (): Study => studySchema.parse({});

/** Days until a card comes back, by box. */
export const INTERVALS = [0, 1, 3, 7, 14, 30] as const;
/** From this box on a card counts as known. */
export const KNOWN_BOX = 3;

export function mondayOf(d: Iso): Iso {
  const w = (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(d, -w);
}

export function weekCount(s: Study, today: Iso): { p: number; c: number } {
  const from = mondayOf(today);
  const to = addDays(from, 6);
  let p = 0;
  let c = 0;
  for (const [d, x] of Object.entries(s.days))
    if (d >= from && d <= to) {
      p += x.p;
      c += x.c;
    }
  return { p, c };
}
export function goalMet(s: Study, today: Iso): boolean {
  const w = weekCount(s, today);
  return s.goal.practice + s.goal.cards > 0 && w.p >= s.goal.practice && w.c >= s.goal.cards;
}
function withMet(s: Study, today: Iso): Study {
  const monday = mondayOf(today);
  return goalMet(s, today) && !s.met.includes(monday)
    ? { ...s, met: [...s.met, monday].slice(-200) }
    : s;
}

/** One question or card done today; the same one again on the same day adds nothing. */
export function countOne(s: Study, what: "p" | "c", id: string, today: Iso): Study {
  const ids = s.today?.day === today ? s.today.ids : [];
  const key = `${what}:${id}`;
  if (ids.includes(key) || ids.length >= 1000) return s;
  const had = s.days[today] ?? { p: 0, c: 0 };
  const days = Object.fromEntries(
    Object.entries({ ...s.days, [today]: { ...had, [what]: had[what] + 1 } })
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-400),
  );
  return withMet({ ...s, days, today: { day: today, ids: [...ids, key] } }, today);
}

export function setGoal(s: Study, goal: Goal, today: Iso): Study {
  return withMet({ ...s, goal }, today);
}

/** Known: one box up and back later; forgotten: from the start, back the same day. */
export function reviewCard(s: Study, id: string, knew: boolean, today: Iso): Study {
  const had = s.cards[id];
  // a card seen before its day (asked for again) does not climb twice in one day
  const early = had && had.d > today;
  const b = !knew ? 0 : early ? had.b : Math.min(5, (had?.b ?? 0) + 1);
  const d = early && knew ? had.d : addDays(today, INTERVALS[b]!);
  return countOne({ ...s, cards: { ...s.cards, [id]: { b, d } } }, "c", id, today);
}

/** Cards to go through now: those due (longest waiting first), then new ones. */
export function dueCards(s: Study, today: Iso, chapter: number | null, newOnes = 10): string[] {
  const mine = CARDS.filter((c) => !chapter || c.chapter === chapter);
  const due = mine
    .filter((c) => s.cards[c.id] && s.cards[c.id]!.d <= today)
    .sort((a, b) => s.cards[a.id]!.d.localeCompare(s.cards[b.id]!.d));
  return [...due, ...mine.filter((c) => !s.cards[c.id]).slice(0, newOnes)].map((c) => c.id);
}
export const knownIn = (s: Study, chapter: number | null) =>
  CARDS.filter((c) => (!chapter || c.chapter === chapter) && (s.cards[c.id]?.b ?? 0) >= KNOWN_BOX)
    .length;

export interface Badge {
  key: string;
  name: string;
  how: string;
  have: number;
  need: number;
}

/** `scores`: counted exams, oldest first, out of 10. */
export function badges(s: Study, scores: readonly number[]): Badge[] {
  const active = Object.entries(s.days)
    .filter(([, x]) => x.p + x.c > 0)
    .map(([d]) => d)
    .sort();
  let run = 0;
  let best = 0;
  active.forEach((d, i) => {
    run = i && addDays(active[i - 1]!, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
  });
  let high = 0;
  let highBest = 0;
  for (const x of scores) {
    high = x >= 8 ? high + 1 : 0;
    highBest = Math.max(highBest, high);
  }
  const climbed = scores.some((x, i) => i > 0 && x - scores[i - 1]! >= 2);
  const practised = Object.values(s.days).reduce((a, x) => a + x.p, 0);
  const chapters = [...new Set(CARDS.map((c) => c.chapter))];
  const share = Math.max(
    ...chapters.map((c) => knownIn(s, c) / CARDS.filter((x) => x.chapter === c).length),
  );
  const list: [string, string, string, number, number][] = [
    ["ten", "Điểm 10", "Có một bài thi đạt điểm 10", scores.some((x) => x >= 10) ? 1 : 0, 1],
    ["climb", "Bứt phá", "Bài sau cao hơn bài liền trước từ 2 điểm", climbed ? 1 : 0, 1],
    ["high3", "Vững vàng", "3 bài thi liên tiếp từ 8 điểm", highBest, 3],
    ["run5", "Bền bỉ", "Tự luyện 5 ngày liên tiếp", best, 5],
    ["practice50", "Sửa sai", "Luyện lại 50 câu đã sai", practised, 50],
    ["cards20", "Nhớ công thức", "Thuộc 20 thẻ công thức", knownIn(s, null), 20],
    ["chapter", "Trọn một chương", "Thuộc hết thẻ của một chương", share >= 1 ? 1 : 0, 1],
    ["week1", "Tuần đầu tiên", "Đạt mục tiêu của một tuần", s.met.length, 1],
    ["week4", "Đều đặn", "Đạt mục tiêu của 4 tuần", s.met.length, 4],
  ];
  return list.map(([key, name, how, have, need]) => ({
    key,
    name,
    how,
    have: Math.min(have, need),
    need,
  }));
}
