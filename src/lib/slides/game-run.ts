// Running a slide's "Chế độ bài tập" in class. Pure rules shared by the server functions and the
// screens: the per-question clock (the same reconcileSteps/submitStep flow as Bài 12), which
// answers are accepted, grading, what a student may see before F1 / before F2, and the race order.
import { reconcileSteps, type StepConfig, type StepProgress } from "@/lib/goal-progress";
import { compareLanes, type RaceLane } from "@/lib/quiz-race";
import { scoreShare } from "@/lib/exam/grading";
import { OPTION_LETTERS } from "@/lib/exam/questions";
import type { EssayMode, GameQuestion, SlideGame } from "./game";

/** An untimed activity still runs on the step clock; this limit is never reached in a lesson. */
export const UNTIMED_MS = 12 * 60 * 60 * 1000;
export const MAX_PHOTO_SRC = 400_000;
export const TF_TRUE = "D";
export const TF_FALSE = "S";

export function gameStepConfig(
  game: Pick<SlideGame, "seconds" | "essayMode" | "questions"> &
    Partial<Pick<SlideGame, "turns" | "vote" | "style">>,
): StepConfig {
  // voting closes its questions itself (game-vote.ts);
  // by turns the time is each member's, not the question's (except where a miss puts the team out)
  const untimed = game.seconds === null || game.vote || (game.turns && game.style !== "survival");
  return {
    count: game.questions.length,
    limitMs: untimed ? UNTIMED_MS : (game.seconds as number) * 1000,
    accepts: (step, answer) => {
      const q = game.questions[step];
      return Boolean(q) && answerAccepted(q as GameQuestion, answer, game.essayMode);
    },
  };
}

const PHOTO_ANSWER = /^photo:[0-9a-f-]{36}$/;
export function photoAnswer(id: string): string {
  return `photo:${id}`;
}
export function photoIdOf(answer: string | undefined): string | null {
  return answer && PHOTO_ANSWER.test(answer) ? answer.slice(6) : null;
}

/**
 * The stored form of each kind: mcq "A"–"D"; đúng/sai four letters D/S in statement order
 * ("DSSD"); short answer the typed text; essay the typed text or "photo:<id>".
 */
export function answerAccepted(q: GameQuestion, answer: string, essayMode: EssayMode): boolean {
  const a = answer.trim();
  if (!a) return false;
  switch (q.data.kind) {
    case "mcq":
      return (OPTION_LETTERS as readonly string[]).includes(a);
    case "tf":
      return /^[DS]{4}$/.test(a);
    case "short":
      return a.length <= 200;
    case "essay":
      return essayMode === "photo" ? PHOTO_ANSWER.test(a) : a.length <= 4000;
  }
}

/** true / false, or null when a person must judge it (essays, or a question without a key). */
export function isCorrect(q: GameQuestion, answer: string | undefined): boolean | null {
  const a = (answer ?? "").trim();
  const d = q.data;
  if (d.kind === "essay") return null;
  if (d.kind === "mcq") {
    if (d.correct === null) return null;
    return a === OPTION_LETTERS[d.correct];
  }
  if (d.kind === "tf") {
    if (d.correct.some((c) => c === null)) return null;
    return tfRight(q, a) === 4;
  }
  if (!d.answers.some((x) => x.trim())) return null;
  return scoreShare(d, { kind: "short", text: a }) === 1;
}

/** Statements judged right in a đúng/sai answer (0–4). */
export function tfRight(q: GameQuestion, answer: string): number {
  if (q.data.kind !== "tf") return 0;
  const choices = [...answer].map((c) => (c === TF_TRUE ? true : c === TF_FALSE ? false : null));
  return q.data.correct.filter((c, i) => c !== null && choices[i] === c).length;
}

export function correctCount(
  game: Pick<SlideGame, "questions">,
  answers: readonly string[],
): number {
  return game.questions.reduce((n, q, i) => n + (isCorrect(q, answers[i]) === true ? 1 : 0), 0);
}

/** What a student receives for a question before F2: no key, no worked solution. */
export type PublicQuestion =
  | {
      kind: "mcq";
      stem: string;
      media: GameQuestion["media"];
      options: readonly string[];
      optionMedia?: GameQuestion["optionMedia"];
    }
  | {
      kind: "tf";
      stem: string;
      media: GameQuestion["media"];
      statements: readonly string[];
      optionMedia?: GameQuestion["optionMedia"];
    }
  | { kind: "short"; stem: string; media: GameQuestion["media"]; numeric: boolean }
  | { kind: "essay"; stem: string; media: GameQuestion["media"] };

export function publicQuestion(q: GameQuestion): PublicQuestion {
  const base = { stem: q.stem, media: q.media };
  switch (q.data.kind) {
    case "mcq":
      return {
        kind: "mcq",
        ...base,
        options: [...q.data.options],
        ...(q.optionMedia ? { optionMedia: q.optionMedia } : {}),
      };
    case "tf":
      return {
        kind: "tf",
        ...base,
        statements: [...q.data.statements],
        ...(q.optionMedia ? { optionMedia: q.optionMedia } : {}),
      };
    case "short":
      return { kind: "short", ...base, numeric: q.data.mode === "number" };
    case "essay":
      return { kind: "essay", ...base };
  }
}

/** The key as text, for the reveal ("B", "Đ S S Đ", "3,5 hoặc 7/2"); empty when there is none. */
export function keyText(q: GameQuestion): string {
  const d = q.data;
  if (d.kind === "mcq") return d.correct === null ? "" : (OPTION_LETTERS[d.correct] ?? "");
  if (d.kind === "tf")
    return d.correct.some((c) => c === null) ? "" : d.correct.map((c) => (c ? "Đ" : "S")).join(" ");
  if (d.kind === "short") return d.answers.filter((a) => a.trim()).join(" hoặc ");
  return "";
}

/** A stored answer as the class reads it. */
export function answerText(q: GameQuestion, answer: string | undefined): string {
  const a = (answer ?? "").trim();
  if (!a) return "";
  if (q.data.kind === "tf") return [...a].map((c) => (c === TF_TRUE ? "Đ" : "S")).join(" ");
  if (photoIdOf(a)) return "Ảnh bài làm";
  return a;
}

export type GamePhase = "cover" | "running" | "answers";
export function gamePhase(run: { started_at: string | null; answers_shown: boolean }): GamePhase {
  if (!run.started_at) return "cover";
  return run.answers_shown ? "answers" : "running";
}

export const playerKeys = {
  team: (n: number) => `team:${n}`,
  name: (name: string) => `name:${cleanName(name).toLocaleLowerCase("vi")}`,
  exam: (id: string) => `exam:${id}`,
};
/** One space between words, no leading/trailing spaces. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

export type PlayerRow = {
  id: string;
  player_key: string;
  team_number: number | null;
  name: string;
  step: number;
  answers: unknown;
  timings: unknown;
  completed_at: string | null;
  revision: number;
};

export function playerLabel(p: Pick<PlayerRow, "team_number" | "name">): string {
  return p.name.trim() || (p.team_number ? `Tổ ${p.team_number}` : "Học sinh");
}

/** The stored row as clock progress, padded to the number of questions. */
export function readProgress(
  p: Pick<PlayerRow, "answers" | "step" | "completed_at" | "timings">,
  count: number,
): StepProgress {
  const answers = Array.isArray(p.answers)
    ? p.answers.map((a) => (typeof a === "string" ? a : ""))
    : [];
  const timings = Array.isArray(p.timings) ? p.timings : [];
  return {
    answers: Array.from({ length: count }, (_, i) => answers[i] ?? ""),
    step: Math.min(p.step, Math.max(0, count - 1)),
    completedAt: p.completed_at,
    timings: Array.from({ length: count }, (_, i) => {
      const t = (timings[i] ?? {}) as { started_at?: string | null; ended_at?: string | null };
      return { started_at: t.started_at ?? null, ended_at: t.ended_at ?? null };
    }),
  };
}

/** A new player joining after F1 starts its first question when it arrives, not at F1. */
export function joinProgress(count: number, startedAt: string, now: number): StepProgress {
  const start = new Date(Math.max(Date.parse(startedAt), now)).toISOString();
  return {
    answers: Array.from({ length: count }, () => ""),
    step: 0,
    completedAt: null,
    timings: Array.from({ length: count }, (_, i) => ({
      started_at: i === 0 ? start : null,
      ended_at: null,
    })),
  };
}

/** AI NHANH HƠN order (same rule as Luyện tập 3): more right answers, reached sooner, further along. */
export function gameRanking(
  game: Pick<SlideGame, "questions" | "seconds" | "essayMode"> &
    Partial<Pick<SlideGame, "turns" | "vote">>,
  players: readonly { id: string; label: string; progress: StepProgress }[],
  startedAt: string,
  now: number,
): (RaceLane & { id: string; label: string })[] {
  const config = gameStepConfig(game);
  return players
    .map(({ id, label, progress }, i) => {
      const r = reconcileSteps(progress, startedAt, now, config);
      const done = r.completedAt ? config.count : Math.min(r.step, config.count);
      const endOf = (k: number) => {
        const t = r.timings[k]?.ended_at;
        return t ? Date.parse(t) : NaN;
      };
      const ends = Array.from({ length: done }, (_, k) => endOf(k)).filter(Number.isFinite);
      const rightEnds = Array.from({ length: done }, (_, k) =>
        isCorrect(game.questions[k] as GameQuestion, r.answers[k]) === true ? endOf(k) : NaN,
      ).filter(Number.isFinite);
      return {
        id,
        label,
        number: i + 1,
        done,
        correct: correctCount(game, r.answers),
        finished: Boolean(r.completedAt),
        lastAt: ends.length ? Math.max(...ends) : null,
        reachedAt: rightEnds.length ? Math.max(...rightEnds) : null,
      };
    })
    .sort(compareLanes);
}

/** Questions a player has finished (answered or ran out of time), on the server clock. */
export function finishedCount(
  progress: StepProgress,
  startedAt: string,
  now: number,
  config: StepConfig,
): number {
  const r = reconcileSteps(progress, startedAt, now, config);
  return r.completedAt ? config.count : r.step;
}
