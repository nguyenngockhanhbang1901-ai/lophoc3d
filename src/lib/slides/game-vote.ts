// Team play "cả tổ cùng làm" (pure): every member answers the same question on their own device; the
// answer most of them chose is the team's. Level: the one whose voters were quicker. A question
// closes when every present member has answered, or its time is over (then only those who did count).
// Votes live in each member's own row, so a whole tổ answering at once never waits for each other;
// the team's row keeps the outcome and, as `turns`, who chose what.
import type { StepProgress } from "@/lib/goal-progress";
import { normalizeShortInput } from "@/lib/exam/questions";
import type { GameQuestion, SlideGame } from "./game";
import { isCorrect } from "./game-run";
import { reconcileGame } from "./game-styles";
import type { TeamState, Turn } from "./game-teams";

export type Vote = { id: string; at: string; answer: string };

/** Between two questions: every device learns when the next one opens, so all open it together. */
export const GAP_MS = 3000;

export type Tally = { answer: string; count: number; meanMs: number; first: number };

/** The choices from the winner down: most votes, then the quicker voters on average, then the first. */
export function rank(votes: readonly Vote[], startedAt: number, keyOf = (a: string) => a): Tally[] {
  const groups = new Map<string, { answer: string; at: number[] }>();
  for (const v of [...votes].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const k = keyOf(v.answer);
    const g = groups.get(k) ?? { answer: v.answer, at: [] };
    g.at.push(Date.parse(v.at) - startedAt);
    groups.set(k, g);
  }
  return [...groups.values()]
    .map((g) => ({
      answer: g.answer,
      count: g.at.length,
      meanMs: g.at.reduce((a, b) => a + b, 0) / g.at.length,
      first: g.at[0]!,
    }))
    .sort((a, b) => b.count - a.count || a.meanMs - b.meanMs || a.first - b.first);
}

/** The team's answer. Đúng/sai is voted statement by statement; "" when nobody answered. */
export function teamAnswer(q: GameQuestion, votes: readonly Vote[], startedAt: number): string {
  if (!votes.length) return "";
  if (q.data.kind === "tf")
    return [0, 1, 2, 3]
      .map(
        (i) =>
          rank(
            votes.map((v) => ({ ...v, answer: v.answer[i] ?? "" })),
            startedAt,
          )[0]!.answer,
      )
      .join("");
  return rank(votes, startedAt, normalizeShortInput)[0]!.answer;
}

/** Whether speed decided it: the best two choices had as many votes. */
export function wasLevel(q: GameQuestion, votes: readonly Vote[]): boolean {
  if (q.data.kind === "tf")
    return [0, 1, 2, 3].some((i) => {
      const yes = votes.filter((v) => v.answer[i] === "D").length;
      return votes.length > 0 && yes * 2 === votes.length;
    });
  const r = rank(votes, 0, normalizeShortInput);
  return r.length > 1 && r[0]!.count === r[1]!.count;
}

type Rules = Pick<SlideGame, "questions" | "seconds" | "essayMode" | "style" | "grouping"> &
  Partial<Pick<SlideGame, "vote">>;
export type VoteContext = {
  game: Rules;
  startedAt: string;
  /** members who are waited for; empty while no device is in */
  pool: readonly string[];
  /** every member's vote for a question, from their own rows */
  votes: (step: number) => readonly Vote[];
};

const iso = (ms: number) => new Date(ms).toISOString();

function close(c: VoteContext, s: TeamState, votes: readonly Vote[], at: number): TeamState {
  const { progress } = s;
  const step = progress.step;
  const q = c.game.questions[step]!;
  const last = step === c.game.questions.length - 1;
  const answer = teamAnswer(q, votes, Date.parse(progress.timings[step]!.started_at!));
  const next: StepProgress = {
    ...progress,
    answers: progress.answers.map((a, i) => (i === step ? answer : a)),
    step: last ? step : step + 1,
    completedAt: last ? iso(at) : null,
    timings: progress.timings.map((t, i) =>
      i === step
        ? { ...t, ended_at: iso(at) }
        : i === step + 1
          ? { started_at: iso(at + GAP_MS), ended_at: null }
          : t,
    ),
  };
  const turns: Turn[][] = s.turns.map((q0, i) =>
    i === step ? votes.map((v) => ({ ...v, end: v.at, ok: isCorrect(q, v.answer) !== false })) : q0,
  );
  // "Sinh tồn": a wrong team answer ends the work
  return { progress: reconcileGame(c.game, next, c.startedAt, at), turns };
}

/** Votes of present members given while the question was open. */
export function openVotes(c: VoteContext, s: TeamState): Vote[] {
  const start = Date.parse(s.progress.timings[s.progress.step]?.started_at ?? "");
  const end = c.game.seconds === null ? Infinity : start + c.game.seconds * 1000;
  return c
    .votes(s.progress.step)
    .filter((v) => c.pool.includes(v.id))
    .filter((v) => Date.parse(v.at) >= start && Date.parse(v.at) < end);
}

/** The team's state at `now`; `force`: the teacher closes the question with the votes there are. */
export function advanceVote(
  c: VoteContext,
  state: TeamState,
  now: number,
  force = false,
): TeamState {
  let s = state;
  const release = Date.parse(c.startedAt);
  if (!s.progress.completedAt && !s.progress.timings[0]?.started_at)
    s = {
      ...s,
      progress: {
        ...s.progress,
        timings: s.progress.timings.map((t, i) =>
          i ? t : { started_at: iso(release + GAP_MS), ended_at: null },
        ),
      },
    };
  while (!s.progress.completedAt) {
    const start = Date.parse(s.progress.timings[s.progress.step]!.started_at!);
    if (now < start) break;
    const votes = openVotes(c, s);
    const end = c.game.seconds === null ? Infinity : start + c.game.seconds * 1000;
    const all = c.pool.length > 0 && c.pool.every((id) => votes.some((v) => v.id === id));
    if (all) s = close(c, s, votes, Math.max(...votes.map((v) => Date.parse(v.at))));
    else if (now >= end) s = close(c, s, votes, end);
    else if (force) return close(c, s, votes, now);
    else break;
  }
  return s;
}
