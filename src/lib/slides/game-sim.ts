// "Xem trước" of a ready game: made-up players answer on the same rules as a real game (server clock,
// fainting, being out, points), so the teacher sees on the projector board how a class of, say, 40
// would play. Pure and replayed from the start for any moment, with a seeded random, so pausing,
// speeding up or going back always shows the same contest.
import { submitStep, type StepProgress } from "@/lib/goal-progress";
import { OPTION_LETTERS } from "@/lib/exam/questions";
import { gameStepConfig, joinProgress } from "./game-run";
import { afterAnswer, reconcileGame, waitMs } from "./game-styles";
import {
  advance,
  answerTurn,
  passesOn,
  turnNow,
  withTries,
  type TeamState,
  type TurnContext,
} from "./game-teams";
import type { GameQuestion, SlideGame } from "./game";

export const SIM_T0 = Date.parse("2026-01-01T07:00:00Z");
export const SIM_START = new Date(SIM_T0).toISOString();
export const MAX_SIM_PLAYERS = 45;

export type SimSetup = {
  grouping: SlideGame["grouping"];
  /** teams (2–10) or students (1–45) */
  players: number;
  /** share of right answers the class gets on average, 0–1 */
  accuracy: number;
  seed: number;
};
export type SimPlayer = {
  id: string;
  label: string;
  teamNumber: number | null;
  joinIndex: number;
  progress: StepProgress;
  /** a team: the member who has the question */
  turn?: { id: string; name: string; at: string } | null;
};
/** Made-up members of each made-up tổ. */
export const SIM_MEMBERS = 8;

/** Small seeded random (mulberry32). */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A right or wrong answer to any question the web can judge. */
function simAnswer(q: GameQuestion, right: boolean, rnd: () => number, tried: string[]): string {
  const d = q.data;
  if (d.kind === "mcq") {
    const key = OPTION_LETTERS[d.correct ?? 0]!;
    const wrong = OPTION_LETTERS.filter((l) => l !== key && !tried.includes(l));
    return right || !wrong.length ? key : wrong[Math.floor(rnd() * wrong.length)]!;
  }
  if (d.kind === "tf") {
    const key = d.correct.map((c) => (c ? "D" : "S"));
    const wrong = key
      .map((_, k) => key.map((x, i) => (i === k ? (x === "D" ? "S" : "D") : x)).join(""))
      .filter((a) => !tried.includes(a));
    return right || !wrong.length ? key.join("") : wrong[Math.floor(rnd() * wrong.length)]!;
  }
  const key = d.kind === "short" ? (d.answers.find((a) => a.trim()) ?? "1") : "1";
  return right || tried.length > 2 ? key : `sai ${tried.length + 1}`;
}

/** Questions to try a game with before the teacher has any of their own. */
export function sampleQuestions(count = 10): GameQuestion[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `mau-${i + 1}`,
    stem: `Câu hỏi mẫu số ${i + 1}`,
    media: null,
    explanation: "",
    data: {
      kind: "mcq",
      options: ["Phương án A", "Phương án B", "Phương án C", "Phương án D"],
      correct: i % 4,
    },
  }));
}

export function clampSetup(s: SimSetup): SimSetup {
  const max = s.grouping === "team" ? 10 : MAX_SIM_PLAYERS;
  const min = s.grouping === "team" ? 2 : 1;
  return {
    ...s,
    players: Math.max(min, Math.min(max, Math.round(s.players) || min)),
    accuracy: Math.max(0.05, Math.min(1, s.accuracy)),
  };
}

/** A made-up tổ playing by turns: wrong answers go to the next member, with one answer fewer to try. */
function simulateTeam(game: SlideGame, s: SimSetup, i: number, until: number): SimPlayer {
  const rnd = seeded(s.seed * 1000 + i + 1);
  const limit = (game.seconds ?? 60) * 1000;
  const skill = Math.max(0.05, Math.min(0.99, s.accuracy + (rnd() - 0.5) * 0.3));
  const pace = 0.25 + rnd() * 0.5;
  const names = Array.from({ length: SIM_MEMBERS }, (_, k) => `Bạn ${k + 1}`);
  const c: TurnContext = { game, pool: names, seed: `sim-${s.seed}-${i}`, startedAt: SIM_START };
  const count = game.questions.length;
  let state: TeamState = {
    progress: joinProgress(count, SIM_START, SIM_T0),
    turns: Array.from({ length: count }, () => []),
  };
  let now = SIM_T0;
  let tried: string[] = [];
  for (let guard = 0; guard < count * 12 + 20; guard++) {
    state = advance(c, state, now);
    const turn = turnNow(state);
    if (!turn) break;
    const start = Date.parse(turn.at);
    const think = Math.max(1200, limit * pace * (0.5 + rnd()));
    const at = start + Math.min(limit, think);
    if (at > until) break;
    now = at;
    if (think >= limit) continue; // the time ran out: the next round hands it on
    const step = state.progress.step;
    const q = game.questions[step]!;
    const answer = simAnswer(q, rnd() < skill, rnd, tried);
    state = answerTurn(c, state, turn.id, step, answer, now, (id) => id);
    tried = state.progress.step === step ? [...tried, answer] : [];
  }
  const turn = turnNow(state);
  return {
    id: `sim-${i + 1}`,
    label: `Tổ ${i + 1}`,
    teamNumber: i + 1,
    joinIndex: i,
    progress: withTries(state),
    turn: turn && { id: turn.id, name: turn.id, at: turn.at },
  };
}

/** Every made-up player's work at `elapsedMs` after F1. */
export function simulate(game: SlideGame, setup: SimSetup, elapsedMs: number): SimPlayer[] {
  const s = clampSetup(setup);
  const g = { ...game, grouping: s.grouping };
  const config = gameStepConfig(g);
  if (s.grouping === "team" && passesOn(g))
    return Array.from({ length: s.players }, (_, i) =>
      simulateTeam({ ...g, turns: true }, s, i, SIM_T0 + Math.max(0, elapsedMs)),
    );
  const count = g.questions.length;
  const limit = config.limitMs;
  const until = SIM_T0 + Math.max(0, elapsedMs);
  return Array.from({ length: s.players }, (_, i) => {
    const rnd = seeded(s.seed * 1000 + i + 1);
    // each player has their own level and pace around the class's
    const skill = Math.max(0.02, Math.min(0.99, s.accuracy + (rnd() - 0.5) * 0.4));
    const pace = 0.25 + rnd() * 0.6; // share of the time a typical answer takes
    let p = joinProgress(count, SIM_START, SIM_T0);
    let now = SIM_T0;
    for (let guard = 0; guard < count * 4 + 8; guard++) {
      p = reconcileGame(g, p, SIM_START, now);
      if (p.completedAt) break;
      const wait = waitMs(p, now);
      if (wait) {
        if (now + wait > until) break;
        now += wait;
        continue;
      }
      const start = Date.parse(p.timings[p.step]?.started_at ?? SIM_START);
      const think = limit * Math.min(1.15, pace * (0.5 + rnd()));
      if (think >= limit) {
        // did not answer in time: the clock closes the question
        if (start + limit > until) break;
        now = start + limit;
        continue;
      }
      const at = start + Math.max(1200, think);
      if (at > until) break;
      now = at;
      const q = g.questions[p.step]!;
      const answer = simAnswer(q, rnd() < skill, rnd, []);
      p = afterAnswer(g, submitStep(p, p.step, answer, now, config), p.step, now);
    }
    return {
      id: `sim-${i + 1}`,
      label: s.grouping === "team" ? `Tổ ${i + 1}` : `Học sinh ${String(i + 1).padStart(2, "0")}`,
      teamNumber: s.grouping === "team" ? i + 1 : null,
      joinIndex: i,
      progress: reconcileGame(g, p, SIM_START, until),
    };
  });
}

/** The longest a game can last: every question used to the end of its time (faints added; four goes by turns). */
export function longestMs(game: SlideGame, grouping: SlideGame["grouping"]): number {
  const limit =
    gameStepConfig(game).limitMs *
    (grouping === "team" && game.questions.length && passesOn(game) ? 4 : 1);
  const faint =
    grouping === "individual" &&
    game.style &&
    ["relay", "boat", "climb", "tug", "rocket"].includes(game.style)
      ? 5000
      : 0;
  return game.questions.length * (limit + faint);
}

/** When the last made-up player finishes (searched in steps of a second), or null if never within the longest time. */
export function finishMs(game: SlideGame, setup: SimSetup): number | null {
  const end = longestMs(game, setup.grouping) + 1000;
  const done = (t: number) => simulate(game, setup, t).every((p) => p.progress.completedAt);
  if (!done(end)) return null;
  let lo = 0,
    hi = end;
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    if (done(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}
