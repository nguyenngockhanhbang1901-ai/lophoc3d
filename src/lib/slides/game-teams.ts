// Team play ("đồng đội"), pure: the class shared into tổ before a game, and whose turn it is. Every
// member's device shows the question; one member, picked by the web, may answer it. A wrong answer
// (or no answer in time) hands the same question to another member, until it is answered right.
// The turns are kept inside the team's own `timings` (no schema change) and only ever moved on by
// the server; screens read them.
import { z } from "zod";
import { submitStep, type StepProgress } from "@/lib/goal-progress";
import { shuffled } from "./names";
import { gameStepConfig, isCorrect, readProgress, type PlayerRow } from "./game-run";
import { reconcileGame } from "./game-styles";
import type { SlideGame } from "./game";

export const MAX_TEAMS = 10;
export const squadSchema = z.object({
  mode: z.enum(["random", "assigned"]),
  /** turn: one picked member answers, a miss passes it on; vote: everyone answers, the majority counts */
  play: z.enum(["turn", "vote"]).default("turn"),
  classId: z.string().max(60).default(""),
  className: z.string().max(80).default(""),
  teams: z
    .array(
      z.object({
        number: z.number().int().min(1).max(MAX_TEAMS),
        members: z
          .array(z.object({ id: z.string().min(1).max(60), name: z.string().min(1).max(100) }))
          .max(60),
      }),
    )
    .min(2)
    .max(MAX_TEAMS),
  /** not in class today: never picked to answer */
  away: z.array(z.string().max(60)).max(100).default([]),
});
export type Squad = z.infer<typeof squadSchema>;
export type Member = Squad["teams"][number]["members"][number];

/** The squad stored beside the game of a run; null = teams play the old way, one device a team. */
export function squadOf(stored: unknown): Squad | null {
  const s = squadSchema.safeParse((stored as { squad?: unknown } | null)?.squad);
  return s.success ? s.data : null;
}

/** What keeps a class from starting, in the teacher's words; null when it is ready. */
export function squadIssue(s: Squad): string | null {
  const seen = new Set<string>();
  for (const t of s.teams)
    for (const m of t.members) {
      if (seen.has(m.id)) return `${m.name} đang ở hai tổ`;
      seen.add(m.id);
    }
  const empty = s.teams.find((t) => !t.members.some((m) => !s.away.includes(m.id)));
  return empty ? `Tổ ${empty.number} chưa có em nào có mặt` : null;
}

/** The present students dealt out at random, sizes at most one apart. */
export function randomTeams(
  present: readonly Member[],
  count: number,
  random: () => number = Math.random,
): Squad["teams"] {
  const teams = Array.from({ length: count }, (_, i) => ({
    number: i + 1,
    members: [] as Member[],
  }));
  shuffled(present, random).forEach((m, i) => teams[i % count]!.members.push(m));
  return teams;
}

/** The teams the teacher chose: student id → tổ. Students without a tổ stay out. */
export function assignedTeams(
  students: readonly Member[],
  count: number,
  of: Readonly<Record<string, number>>,
): Squad["teams"] {
  return Array.from({ length: count }, (_, i) => ({
    number: i + 1,
    members: students.filter((s) => of[s.id] === i + 1),
  }));
}

export const memberKey = (id: string) => `member:${id}`;
export const memberIdOf = (playerKey: string) =>
  playerKey.startsWith("member:") ? playerKey.slice(7) : null;
export function teamOfMember(squad: Squad, id: string) {
  return squad.teams.find((t) => t.members.some((m) => m.id === id)) ?? null;
}

// ───────────────────────── Turns ─────────────────────────

/** One member's go at a question. `end` null = still theirs; ended with no answer = ran out of time or passed on. */
export type Turn = { id: string; at: string; end: string | null; answer: string; ok: boolean };
export type TeamState = { progress: StepProgress; turns: Turn[][] };

export function readTurns(timings: unknown, count: number): Turn[][] {
  const list = Array.isArray(timings) ? timings : [];
  return Array.from({ length: count }, (_, i) => {
    const t = (list[i] as { turns?: unknown } | undefined)?.turns;
    return Array.isArray(t) ? (t as Turn[]) : [];
  });
}
/** Wrong or unanswered goes at each question, for the boards ("Chuỗi chiến thắng" and the comments). */
export function withTries(s: TeamState): StepProgress {
  let last: { ok: boolean; at: string } | undefined;
  const misses = s.turns.map((q) => {
    for (const t of q)
      if (t.end && (t.answer || t.ok) && (!last || t.end >= last.at))
        last = { ok: t.ok, at: t.end };
    return q.filter((t) => t.end && !t.ok).length;
  });
  return { ...s.progress, misses, ...(last ? { lastTry: last } : {}) };
}
export function readTeam(
  row: Pick<PlayerRow, "answers" | "step" | "completed_at" | "timings">,
  count: number,
): TeamState {
  return { progress: readProgress(row, count), turns: readTurns(row.timings, count) };
}
/** The team's timings as stored: each question's clock with its turns. */
export function storedTimings(s: TeamState) {
  return s.progress.timings.map((t, i) =>
    s.turns[i]?.length ? { ...t, turns: s.turns[i] } : { ...t },
  );
}

type Rules = Pick<SlideGame, "questions" | "seconds" | "essayMode" | "style" | "grouping"> & {
  turns?: boolean | undefined;
};
/** A question that is not A–D can be guessed at forever: after this many wrong answers it is let go. */
export const MAX_WRONG = 6;

/** "Sinh tồn" keeps its own rule: the picked member's wrong answer puts the team out. */
export const passesOn = (game: Pick<SlideGame, "style">) => game.style !== "survival";

export function textHash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * Who goes next. Never the one who just went (unless alone), first those who have not tried this
 * question, then those with the fewest goes so far, so everyone gets to answer; among them by
 * chance, fixed by the seed so that the teacher's screen and the devices agree.
 */
export function pickMember(
  pool: readonly string[],
  turns: readonly Turn[][],
  step: number,
  seed: string,
): string | null {
  const here = turns[step] ?? [];
  const previous = here[here.length - 1]?.id ?? turns[step - 1]?.at(-1)?.id;
  const others = pool.filter((id) => id !== previous);
  const list = others.length ? others : [...pool];
  if (!list.length) return null;
  const tried = (id: string) => here.filter((t) => t.id === id).length;
  const all = (id: string) => turns.reduce((n, q) => n + q.filter((t) => t.id === id).length, 0);
  const fewest = Math.min(...list.map(tried));
  const fresh = list.filter((id) => tried(id) === fewest);
  const least = Math.min(...fresh.map(all));
  const last = fresh.filter((id) => all(id) === least);
  return last[textHash(`${seed}:${step}:${here.length}`) % last.length]!;
}

/** Members who may be picked: those whose device is in, or everyone present while nobody is. */
export function poolOf(
  squad: Squad,
  team: number,
  joined: ReadonlySet<string>,
): { pool: string[]; joined: boolean } {
  const present = (squad.teams.find((t) => t.number === team)?.members ?? [])
    .map((m) => m.id)
    .filter((id) => !squad.away.includes(id));
  const here = present.filter((id) => joined.has(id));
  return here.length ? { pool: here, joined: true } : { pool: present, joined: false };
}

export type TurnContext = { game: Rules; pool: readonly string[]; seed: string; startedAt: string };

const iso = (ms: number) => new Date(ms).toISOString();

/** The team's state at `now`: a turn whose time is over has gone to another member. */
export function advance(c: TurnContext, state: TeamState, now: number): TeamState {
  const progress = reconcileGame(c.game, state.progress, c.startedAt, now);
  const turns = state.turns.map((q) => [...q]);
  const next = { progress, turns };
  if (progress.completedAt || Date.parse(c.startedAt) > now) return next;
  const step = progress.step;
  const here = turns[step]!;
  const limit = c.game.seconds === null ? Infinity : c.game.seconds * 1000;
  const give = (at: number) => {
    const id = pickMember(c.pool, turns, step, c.seed);
    if (id) here.push({ id, at: iso(at), end: null, answer: "", ok: false });
  };
  if (!here.length) give(Date.parse(progress.timings[step]?.started_at ?? c.startedAt));
  const current = here[here.length - 1];
  if (!current || current.end) {
    if (current) give(now);
    return next;
  }
  if (c.pool.length && !c.pool.includes(current.id)) {
    // away, or picked before anyone's device was in: the turn is given again, with its full time
    here.pop();
    give(now);
    return next;
  }
  const over = Date.parse(current.at) + limit;
  if (!passesOn(c.game) || now < over) return next;
  here[here.length - 1] = { ...current, end: iso(over) };
  // a team nobody was watching does not pile up turns
  give(now - over < limit ? over : now);
  return next;
}

export function turnNow(state: TeamState): Turn | null {
  if (state.progress.completedAt) return null;
  const t = state.turns[state.progress.step]?.at(-1);
  return t && !t.end ? t : null;
}
/** Answers already found wrong for the question the team is on. */
export function triedAnswers(state: TeamState): string[] {
  return [
    ...new Set(
      (state.turns[state.progress.step] ?? [])
        .filter((t) => t.end && t.answer && !t.ok)
        .map((t) => t.answer),
    ),
  ];
}

/** The member's answer; `state` is already at `now`. Throws in the students' words. */
export function answerTurn(
  c: TurnContext,
  state: TeamState,
  member: string,
  step: number,
  answer: string,
  now: number,
  nameOf: (id: string) => string,
): TeamState {
  if (state.progress.completedAt) throw new Error("Bài đã nộp · Không thể sửa");
  if (state.progress.step !== step) throw new Error("Câu hỏi đã kết thúc");
  const turn = turnNow(state);
  if (!turn || turn.id !== member)
    throw new Error(turn ? `Đang là lượt của ${nameOf(turn.id)}` : "Chưa tới lượt của em");
  const text = answer.trim();
  const config = gameStepConfig(c.game);
  if (!config.accepts(step, text)) throw new Error("Câu trả lời chưa hợp lệ");
  if (triedAnswers(state).includes(text))
    throw new Error("Đáp án này bạn trong tổ đã chọn và sai rồi, em chọn đáp án khác");
  // a question the web cannot judge (essay, no key) is passed by answering it
  const ok = isCorrect(c.game.questions[step]!, text) !== false;
  const turns = state.turns.map((q) => [...q]);
  turns[step]![turns[step]!.length - 1] = { ...turn, end: iso(now), answer: text, ok };
  const given =
    c.game.questions[step]!.data.kind !== "mcq" &&
    turns[step]!.filter((t) => t.answer && !t.ok).length >= MAX_WRONG;
  if (ok || given || !passesOn(c.game))
    return advance(
      c,
      { progress: submitStep(state.progress, step, text, now, config), turns },
      now,
    );
  return advance(c, { progress: state.progress, turns }, now);
}

/** The teacher hands the turn on (the student is stuck or stepped out). */
export function passTurn(c: TurnContext, state: TeamState, now: number): TeamState {
  const turn = turnNow(state);
  if (!turn) return state;
  const turns = state.turns.map((q) => [...q]);
  const here = turns[state.progress.step]!;
  here[here.length - 1] = { ...turn, end: iso(now) };
  return advance(c, { progress: state.progress, turns }, now);
}
