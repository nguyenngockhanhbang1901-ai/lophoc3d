// "Trò chơi mẫu": the rules of the ten ready games, shared by the server (what is accepted, who is out,
// who has to wait) and the screens (the board on the projector, the feedback on a student's device).
// Every score is derived from the stored progress (answers + server timings), so nothing new is stored.
import { reconcileSteps, type StepProgress } from "@/lib/goal-progress";
import { compareLanes } from "@/lib/quiz-race";
import { gameStepConfig, isCorrect } from "./game-run";
import { STYLE_NAME, keywordLetterCount, type GameStyle, type SlideGame } from "./game";

export { STYLE_NAME };
export const CHOICE_STYLES = ["arena", "survival", "wheel", "keyword", "streak"] as const;
export const ANIMATED_STYLES = ["relay", "boat", "climb", "tug", "rocket"] as const;
export function isAnimated(style: GameStyle | undefined): boolean {
  return Boolean(style && (ANIMATED_STYLES as readonly string[]).includes(style));
}

/** How each game is played, one line for the library and the teacher's toolbar. */
export const STYLE_RULE: Record<GameStyle, string> = {
  arena: "Trả lời đúng càng nhanh càng nhiều điểm (100 đến 200 điểm mỗi câu).",
  survival: "Sai một câu (hoặc hết giờ) là bị loại; ai trụ lại lâu nhất thắng.",
  wheel: "Mỗi câu đúng được quay vòng nhận 10 đến 50 điểm.",
  keyword: "Mỗi câu đúng mở thêm chữ của từ khóa bí mật; mở hết từ khóa trước là thắng.",
  streak: "Đúng liên tiếp thì điểm nhân lên (10, 20, 30…); sai là mất chuỗi.",
  relay: "Mỗi câu đúng chạy thêm một đoạn, về đích trước thắng; thi theo tổ thì chuyền gậy.",
  boat: "Mỗi câu đúng chèo thêm một đoạn sông; sai thì thuyền quay vòng.",
  climb: "Mỗi câu đúng leo lên một mỏm đá; lên tới đỉnh cắm cờ trước là thắng.",
  tug: "Hai đội kéo co: mỗi câu đúng kéo dây về phía đội mình.",
  rocket: "Mỗi câu đúng tên lửa bay cao thêm; tới mặt trăng trước là thắng.",
};

/** An individual player who answers wrong in an animated game faints for this long. */
export const STUN_MS = 5000;
export function stunMs(game: Pick<SlideGame, "style" | "grouping">): number {
  return isAnimated(game.style) && game.grouping === "individual" ? STUN_MS : 0;
}

type Rules = Pick<SlideGame, "questions" | "seconds" | "essayMode" | "style" | "grouping"> &
  Partial<Pick<SlideGame, "turns" | "vote">>;

/** Right / wrong of each finished question (a question left blank is wrong). */
export function verdicts(game: Pick<SlideGame, "questions">, progress: StepProgress, done: number) {
  return Array.from(
    { length: done },
    (_, i) => isCorrect(game.questions[i]!, progress.answers[i]) === true,
  );
}

/** Survival: the player's work ends at the first question not answered right. */
export function applyRules(game: Rules, progress: StepProgress): StepProgress {
  if (game.style !== "survival" || progress.completedAt) return progress;
  for (let i = 0; i < progress.step; i++) {
    const t = progress.timings[i];
    if (!t?.ended_at) break;
    if (isCorrect(game.questions[i]!, progress.answers[i]) !== true) {
      return {
        ...progress,
        step: i,
        completedAt: t.ended_at,
        timings: progress.timings.map((x, k) => (k > i ? { started_at: null, ended_at: null } : x)),
      };
    }
  }
  return progress;
}

/** The server clock, then the game's own rules. */
export function reconcileGame(
  game: Rules,
  progress: StepProgress,
  startedAt: string,
  now: number,
): StepProgress {
  return applyRules(game, reconcileSteps(progress, startedAt, now, gameStepConfig(game)));
}

/** Out of a survival game (its work ended before the last question was answered right). */
export function isOut(game: Rules, progress: StepProgress): boolean {
  if (game.style !== "survival" || !progress.completedAt) return false;
  const last = game.questions.length - 1;
  return progress.step < last || isCorrect(game.questions[last]!, progress.answers[last]) !== true;
}

/**
 * After an answer is kept: a wrong answer in an individual animated game makes the next question
 * start STUN_MS later (the player "faints"), on the server clock.
 */
export function afterAnswer(
  game: Rules,
  progress: StepProgress,
  step: number,
  now: number,
): StepProgress {
  const ruled = applyRules(game, progress);
  const stun = stunMs(game);
  if (!stun || ruled.completedAt || ruled.step !== step + 1) return ruled;
  if (isCorrect(game.questions[step]!, ruled.answers[step]) === true) return ruled;
  return {
    ...ruled,
    timings: ruled.timings.map((t, i) =>
      i === step + 1 ? { ...t, started_at: new Date(now + stun).toISOString() } : t,
    ),
  };
}

/** Milliseconds a player still has to wait before the current question opens (fainted). */
export function waitMs(progress: StepProgress, now: number): number {
  if (progress.completedAt) return 0;
  const start = progress.timings[progress.step]?.started_at;
  return start ? Math.max(0, Date.parse(start) - now) : 0;
}

/** Same seed and question → same prize, so the projector and the device always agree. */
export const WHEEL_VALUES = [10, 20, 30, 40, 50] as const;
export function wheelValue(seed: string, step: number): number {
  let h = 2166136261;
  for (const c of `${seed}:${step}`) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return WHEEL_VALUES[h % WHEEL_VALUES.length]!;
}

/** Points of one player in a scored game; animated games and survival count right answers. */
export function playerPoints(
  game: Rules,
  seed: string,
  progress: StepProgress,
  done: number,
): { points: number; streak: number; best: number } {
  const limit = (game.seconds ?? 60) * 1000;
  const right = verdicts(game, progress, done);
  let points = 0,
    streak = 0,
    best = 0,
    alive = true;
  right.forEach((ok, i) => {
    // by turns every question ends right: a miss on the way breaks the run of first tries
    streak = ok ? (progress.misses?.[i] ? 0 : streak + 1) : 0;
    best = Math.max(best, streak);
    if (!ok) {
      alive = false;
      return;
    }
    switch (game.style) {
      case "arena": {
        const t = progress.timings[i];
        const used =
          t?.started_at && t.ended_at ? Date.parse(t.ended_at) - Date.parse(t.started_at) : limit;
        points += 100 + Math.round((100 * Math.max(0, limit - used)) / limit);
        break;
      }
      case "wheel":
        points += wheelValue(seed, i);
        break;
      case "streak":
        points += 10 * Math.max(1, streak);
        break;
      case "survival":
        if (alive) points += 1;
        break;
      default:
        points += 1;
    }
  });
  return { points, streak, best };
}

/** Cells of the keyword, in reading order; letters only (spaces stay as gaps). */
export function keywordCells(keyword: string): { char: string; letter: boolean }[] {
  return [...keyword.toLocaleUpperCase("vi").trim()].map((c) => ({
    char: c,
    letter: /[\p{L}\p{N}]/u.test(c),
  }));
}
/** How many letters a player with `correct` right answers has opened (all of them only when every answer is right). */
export function lettersOpened(keyword: string, correct: number, count: number): number {
  const total = keywordLetterCount(keyword);
  if (!count) return 0;
  return Math.min(total, Math.floor((correct * total) / count + 1e-9));
}
/** The order letters open in: shuffled once by the keyword itself, so it is the same everywhere. */
export function letterOrder(keyword: string): number[] {
  const idx = keywordCells(keyword)
    .map((c, i) => (c.letter ? i : -1))
    .filter((i) => i >= 0);
  let h = 7;
  for (const c of keyword) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  for (let i = idx.length - 1; i > 0; i--) {
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    const j = h % (i + 1);
    [idx[i], idx[j]] = [idx[j]!, idx[i]!];
  }
  return idx;
}
/** The keyword as a player sees it: opened letters shown, the others as null. */
export function keywordMask(keyword: string, opened: number): (string | null)[] {
  const cells = keywordCells(keyword);
  const open = new Set(letterOrder(keyword).slice(0, opened));
  return cells.map((c, i) => (!c.letter ? " " : open.has(i) ? c.char : null));
}

/** Kéo co: odd teams pull against even teams (Tổ 1 – Tổ 2 when there are two); individuals by join order. */
export function sideOf(p: { teamNumber: number | null; joinIndex: number }): 0 | 1 {
  return p.teamNumber !== null ? (p.teamNumber % 2 === 1 ? 0 : 1) : p.joinIndex % 2 === 0 ? 0 : 1;
}
export function sideLabels(grouping: SlideGame["grouping"], teamNumbers: readonly number[]) {
  if (grouping === "individual") return ["Đội Xanh", "Đội Đỏ"] as const;
  const odd = teamNumbers.filter((n) => n % 2 === 1);
  const even = teamNumbers.filter((n) => n % 2 === 0);
  const name = (ns: number[]) => (ns.length === 1 ? `Tổ ${ns[0]}` : `Tổ ${ns.join(", ")}`);
  return [odd.length ? name(odd) : "Tổ lẻ", even.length ? name(even) : "Tổ chẵn"] as const;
}

export type BoardPlayer = {
  id: string;
  label: string;
  teamNumber: number | null;
  /** order the player joined in (individuals' side in Kéo co) */
  joinIndex: number;
  progress: StepProgress;
};
export type BoardRow = {
  id: string;
  label: string;
  teamNumber: number | null;
  side: 0 | 1;
  done: number;
  correct: number;
  points: number;
  streak: number;
  best: number;
  finished: boolean;
  out: boolean;
  /** fainted: ms left before the next question opens */
  waitMs: number;
  /** right / wrong of the latest finished question */
  last: boolean | null;
  lastAt: number | null;
  reachedAt: number | null;
  /** the latest answer given, for the comments on the track */
  event: { ok: boolean; at: number } | null;
};

/** The latest answer a player gave: by turns also a wrong one that did not end the question. */
export function latestEvent(p: StepProgress, right: readonly boolean[], done: number) {
  const at = done ? p.timings[done - 1]?.ended_at : null;
  const ended = at ? { ok: Boolean(right[done - 1]), at: Date.parse(at) } : null;
  const tried = p.lastTry ? { ok: p.lastTry.ok, at: Date.parse(p.lastTry.at) } : null;
  return tried && (!ended || tried.at > ended.at) ? tried : ended;
}

/** Every player's state on the server clock, ranked by the game's rule (best first). */
export function styleBoard(
  game: Rules,
  players: readonly BoardPlayer[],
  startedAt: string,
  now: number,
): BoardRow[] {
  const count = game.questions.length;
  const rows = players.map((p, i): BoardRow & { number: number } => {
    const r = reconcileGame(game, p.progress, startedAt, now);
    const done = r.completedAt ? (isOut(game, r) ? r.step + 1 : count) : Math.min(r.step, count);
    const right = verdicts(game, r, done);
    const endOf = (k: number) => {
      const t = r.timings[k]?.ended_at;
      return t ? Date.parse(t) : NaN;
    };
    const ends = right.map((_, k) => endOf(k)).filter(Number.isFinite);
    const rightEnds = right.map((ok, k) => (ok ? endOf(k) : NaN)).filter(Number.isFinite);
    const pts = playerPoints(game, p.id, r, done);
    return {
      id: p.id,
      label: p.label,
      teamNumber: p.teamNumber,
      side: sideOf(p),
      number: i + 1,
      done,
      correct: right.filter(Boolean).length,
      points: pts.points,
      streak: pts.streak,
      best: pts.best,
      finished: Boolean(r.completedAt),
      out: isOut(game, r),
      waitMs: stunMs(game) ? waitMs(r, now) : 0,
      event: latestEvent(r, right, done),
      last: done ? (right[done - 1] ?? null) : null,
      lastAt: ends.length ? Math.max(...ends) : null,
      reachedAt: rightEnds.length ? Math.max(...rightEnds) : null,
    };
  });
  const scored = game.style === "arena" || game.style === "wheel" || game.style === "streak";
  rows.sort((a, b) =>
    scored || game.style === "survival"
      ? b.points - a.points ||
        (a.reachedAt ?? Infinity) - (b.reachedAt ?? Infinity) ||
        b.done - a.done ||
        a.number - b.number
      : compareLanes(a, b),
  );
  return rows.map(({ number: _n, ...row }) => row);
}

/** Kéo co: each side's average right answers and where the rope's centre is (−1 = side 0 won, 1 = side 1). */
export function tugState(rows: readonly BoardRow[], count: number) {
  const avg = (side: 0 | 1) => {
    const own = rows.filter((r) => r.side === side);
    return own.length ? own.reduce((n, r) => n + r.correct, 0) / own.length : 0;
  };
  const a = avg(0),
    b = avg(1);
  const shift = count ? Math.max(-1, Math.min(1, (b - a) / count)) : 0;
  return {
    scores: [a, b] as const,
    members: [rows.filter((r) => r.side === 0).length, rows.filter((r) => r.side === 1).length],
    shift,
    leader: a === b ? null : a > b ? 0 : 1,
  };
}

/** What a player's own device is told about its game (right/wrong is shown at once in a ready game). */
export type StyleFeedback = {
  style: GameStyle;
  verdicts: boolean[];
  points: number;
  streak: number;
  correct: number;
  out: boolean;
  waitMs: number;
  /** prize of the latest right answer ("Vòng quay") */
  prize: number | null;
  /** "Ô chữ bí mật": opened letters, null for closed ones */
  keyword: (string | null)[] | null;
  side: 0 | 1 | null;
  sideLabel: string | null;
  event: { ok: boolean; at: number } | null;
};
export function styleFeedback(
  game: Rules & Pick<SlideGame, "keyword">,
  seed: string,
  progress: StepProgress,
  side: { side: 0 | 1; label: string } | null,
  now: number,
): StyleFeedback | null {
  if (!game.style) return null;
  const count = game.questions.length;
  const out = isOut(game, progress);
  const done = progress.completedAt
    ? out
      ? progress.step + 1
      : count
    : Math.min(progress.step, count);
  const right = verdicts(game, progress, done);
  const pts = playerPoints(game, seed, progress, done);
  const correct = right.filter(Boolean).length;
  const lastRight = done > 0 && right[done - 1];
  return {
    style: game.style,
    verdicts: right,
    points: pts.points,
    streak: pts.streak,
    correct,
    out,
    waitMs: stunMs(game) ? waitMs(progress, now) : 0,
    prize: game.style === "wheel" && lastRight ? wheelValue(seed, done - 1) : null,
    keyword:
      game.style === "keyword"
        ? keywordMask(game.keyword ?? "", lettersOpened(game.keyword ?? "", correct, count))
        : null,
    side: side?.side ?? null,
    sideLabel: side?.label ?? null,
    event: latestEvent(progress, right, done),
  };
}
