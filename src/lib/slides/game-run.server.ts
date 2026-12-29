// Server side of a slide activity in class. Every function takes the admin client, so the same code
// runs against src/test/fake-supabase.ts in tests. Teachers are checked by classrooms.owner_id;
// students by the team capability of the room they joined, plus (for individual activities) their
// own player key, derived from the player's server-only secret like the classroom code join.
import type { SupabaseClient } from "@supabase/supabase-js";
import { submitStep, type StepProgress } from "@/lib/goal-progress";
import { parseSlideContent } from "./model";
import { gameIssues, slideGameSchema, type SlideGame } from "./game";
import {
  MAX_PHOTO_SRC,
  answerText,
  cleanName,
  gamePhase,
  gameStepConfig,
  isCorrect,
  joinProgress,
  keyText,
  photoAnswer,
  playerKeys,
  playerLabel,
  publicQuestion,
  readProgress,
  tfRight,
  type GamePhase,
  type PlayerRow,
  type PublicQuestion,
} from "./game-run";
import {
  advance,
  answerTurn,
  memberIdOf,
  memberKey,
  passTurn,
  poolOf,
  readTeam,
  squadIssue,
  squadOf,
  squadSchema,
  storedTimings,
  teamOfMember,
  triedAnswers,
  turnNow,
  withTries,
  type Squad,
  type TeamState,
  type TurnContext,
} from "./game-teams";
import { advanceVote, openVotes, rank, wasLevel, type Vote, type VoteContext } from "./game-vote";
import { normalizeShortInput } from "@/lib/exam/questions";
import { shuffled } from "./names";
import { forget, shared } from "./game-cache";
import { optionText, orderFor, toShown, toStored, turnQuestion, type Order } from "./game-order";
import {
  afterAnswer,
  isOut,
  reconcileGame,
  sideLabels,
  sideOf,
  styleFeedback,
  waitMs,
  type StyleFeedback,
} from "./game-styles";

type Db = Pick<SupabaseClient, "from">;
type RoomLite = { id: string; owner_id: string; code: string; closed: boolean };
type RoomRow = RoomLite & { lesson_key: string; lesson_content: unknown };
export type RunRow = {
  id: string;
  classroom_id: string;
  slide_id: string;
  game: unknown;
  visible: boolean;
  shown_at: string;
  started_at: string | null;
  answers_shown: boolean;
};
/** access_hash holds the player's server-only secret (the key is derived from it, never stored). */
type FullPlayer = PlayerRow & { access_hash: string; exam_student_id: string | null };

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
async function sha256(text: string) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}
/** Stable per-player key: never stored, recomputed from the secret on every request. */
export async function playerToken(runId: string, secret: string): Promise<string> {
  return (await sha256(`slide-game-player:${runId}:${secret}`)).slice(0, 32);
}
const EMPTY_PROGRESS = { step: 0, answers: [], timings: [], completed_at: null, revision: 0 };
/** Every row of a run: the players and, in a game by turns, the devices of the members. */
async function rowsOf(db: Db, runId: string): Promise<FullPlayer[]> {
  const { data } = await db
    .from("slide_game_players")
    .select("*")
    .eq("run_id", runId)
    .order("created_at");
  return (data ?? []) as FullPlayer[];
}
/** One team's work and its members' devices: all that an answer needs. */
async function teamRows(
  db: Db,
  runId: string,
  team: Squad["teams"][number],
): Promise<FullPlayer[]> {
  const { data } = await db
    .from("slide_game_players")
    .select("*")
    .eq("run_id", runId)
    .in("player_key", [playerKeys.team(team.number), ...team.members.map((m) => memberKey(m.id))])
    .order("created_at");
  return (data ?? []) as FullPlayer[];
}
/** For polls: at most a second old, shared by the whole class. */
const ROWS_MS = 1000;
const recentRows = (db: Db, runId: string) =>
  shared(db, `rows:${runId}`, ROWS_MS, () => rowsOf(db, runId));
const joinedIn = (rows: readonly FullPlayer[]) =>
  new Set(rows.flatMap((r) => memberIdOf(r.player_key) ?? []));
const nameIn = (squad: Squad) => (id: string) =>
  squad.teams.flatMap((t) => t.members).find((m) => m.id === id)?.name ?? "bạn khác";
function turnContext(
  run: RunRow,
  game: SlideGame,
  squad: Squad,
  team: number,
  rows: readonly FullPlayer[],
): TurnContext {
  return {
    game,
    pool: poolOf(squad, team, joinedIn(rows)).pool,
    seed: `${run.id}:${run.started_at}:${team}`,
    startedAt: run.started_at as string,
  };
}
/** "Cả tổ cùng làm": the members' votes are read from their own rows. */
function voteContext(
  run: RunRow,
  game: SlideGame,
  squad: Squad,
  team: number,
  rows: readonly FullPlayer[],
): VoteContext {
  const { pool, joined } = poolOf(squad, team, joinedIn(rows));
  const count = game.questions.length;
  const members = rows.flatMap((r) => {
    const id = memberIdOf(r.player_key);
    return id && pool.includes(id) ? [{ id, p: readProgress(r, count) }] : [];
  });
  return {
    game,
    startedAt: run.started_at as string,
    pool: joined ? pool : [],
    votes: (step) =>
      members.flatMap(({ id, p }): Vote[] => {
        const at = p.timings[step]?.ended_at;
        return at && p.answers[step] ? [{ id, at, answer: p.answers[step]! }] : [];
      }),
  };
}
function newSecret() {
  return crypto.randomUUID().replaceAll("-", "");
}
function gameOf(run: Pick<RunRow, "game">): SlideGame {
  const g = slideGameSchema.safeParse(run.game);
  if (!g.success) throw new Error("Bài tập của slide bị lỗi, hãy mở lại trình soạn");
  return g.data;
}

// ───────────────────────── Teacher ─────────────────────────

export async function ownedRoom(db: Db, ownerId: string, roomId: string): Promise<RoomRow> {
  const { data } = await db
    .from("classrooms")
    .select("id,owner_id,code,closed,lesson_key,lesson_content")
    .eq("id", roomId)
    .maybeSingle();
  const room = data as RoomRow | null;
  if (!room || room.owner_id !== ownerId) throw new Error("Không tìm thấy lớp học");
  return room;
}

/**
 * The activities of a room's lesson, slide id → game. The teacher's latest saved lesson wins over
 * the room's snapshot, so an activity added after the room was opened still works.
 */
export async function roomGames(db: Db, room: RoomRow): Promise<Record<string, SlideGame>> {
  const out: Record<string, SlideGame> = {};
  const collect = (content: unknown, only?: Set<string>) => {
    const lesson = parseSlideContent(content);
    for (const a of lesson?.activities ?? [])
      for (const s of a.slides) if (s.game && (!only || only.has(s.id))) out[s.id] = s.game;
  };
  const snapshot = parseSlideContent(room.lesson_content);
  const slideIds = new Set(snapshot?.activities.flatMap((a) => a.slides.map((s) => s.id)) ?? []);
  collect(room.lesson_content);
  const { data } = await db
    .from("lessons")
    .select("content")
    .eq("owner_id", room.owner_id)
    .eq("lesson_key", room.lesson_key)
    .maybeSingle();
  if (data) {
    for (const id of slideIds) delete out[id];
    collect((data as { content: unknown }).content, slideIds);
  }
  return out;
}

/** The lesson itself (with its pictures) is big and not needed to run a game. */
async function ownedLite(db: Db, ownerId: string, roomId: string): Promise<RoomLite> {
  const { data } = await db
    .from("classrooms")
    .select("id,owner_id,code,closed")
    .eq("id", roomId)
    .maybeSingle();
  const room = data as RoomLite | null;
  if (!room || room.owner_id !== ownerId) throw new Error("Không tìm thấy lớp học");
  return room;
}
async function runOf(db: Db, ownerId: string, runId: string) {
  const { data } = await db.from("slide_game_runs").select("*").eq("id", runId).maybeSingle();
  const run = data as RunRow | null;
  if (!run) throw new Error("Không tìm thấy lượt bài tập");
  const room = await ownedLite(db, ownerId, run.classroom_id);
  return { run, room };
}

const RUN_LITE = "id,classroom_id,slide_id,visible,shown_at,started_at,answers_shown";
/**
 * A run with its questions kept in memory: they are fetched again only when the run was opened,
 * shared out or handed out anew (every such change moves shown_at or started_at).
 */
async function withGameOf(db: Db, lite: Omit<RunRow, "game">): Promise<RunRow> {
  const version = `game:${lite.id}:${lite.shown_at}:${lite.started_at}`;
  const game = await shared(db, version, 3_600_000, async () => {
    const { data } = await db
      .from("slide_game_runs")
      .select("game,shown_at,started_at")
      .eq("id", lite.id)
      .maybeSingle();
    const got = data as Pick<RunRow, "game" | "shown_at" | "started_at"> | null;
    // changed in between: the next poll asks again
    if (!got || got.shown_at !== lite.shown_at || got.started_at !== lite.started_at)
      throw new Error("Trò chơi vừa thay đổi, đang tải lại…");
    return got.game;
  });
  return { ...lite, game };
}

/** Teacher reached a slide with an activity: the class now sees its cover. */
export async function openRun(
  db: Db,
  ownerId: string,
  roomId: string,
  slideId: string,
  now = Date.now(),
): Promise<RunRow> {
  const room = await ownedRoom(db, ownerId, roomId);
  const game = (await roomGames(db, room))[slideId];
  if (!game) throw new Error("Slide này không có bài tập");
  const shownAt = new Date(now).toISOString();
  await db
    .from("slide_game_runs")
    .update({ visible: false })
    .eq("classroom_id", roomId)
    .neq("slide_id", slideId);
  const { data: found } = await db
    .from("slide_game_runs")
    .select("*")
    .eq("classroom_id", roomId)
    .eq("slide_id", slideId)
    .maybeSingle();
  const existing = found as RunRow | null;
  // a race keeps the teams of the race before it in this room, so they are shared out once a lesson
  const kept =
    game.grouping !== "team"
      ? null
      : ((existing && squadOf(existing.game)) ??
        (game.kind === "race" && !existing ? await lastSquad(db, roomId) : null));
  // the way of playing chosen with the game, unless this run already follows it
  if (kept && game.play && (!existing || gameOf(existing).play !== game.play))
    kept.play = game.play;
  const stored = kept ? { ...game, squad: kept } : game;
  if (existing) {
    // a run already handed out keeps the questions it was given
    const patch = existing.started_at
      ? { visible: true, shown_at: shownAt }
      : { visible: true, shown_at: shownAt, game: stored };
    const { data } = await db
      .from("slide_game_runs")
      .update(patch)
      .eq("id", existing.id)
      .select("*")
      .maybeSingle();
    return (data as RunRow | null) ?? { ...existing, ...patch };
  }
  const { data, error } = await db
    .from("slide_game_runs")
    .insert({
      classroom_id: roomId,
      slide_id: slideId,
      game: stored,
      visible: true,
      shown_at: shownAt,
      started_at: null,
      answers_shown: false,
    })
    .select("*")
    .maybeSingle();
  if (error || !data) throw new Error("Không mở được bài tập");
  return data as RunRow;
}

async function lastSquad(db: Db, roomId: string): Promise<Squad | null> {
  const { data } = await db
    .from("slide_game_runs")
    .select("game,shown_at")
    .eq("classroom_id", roomId)
    .order("shown_at", { ascending: false });
  for (const r of (data ?? []) as { game: unknown }[]) {
    const s = squadOf(r.game);
    if (s) return s;
  }
  return null;
}

/**
 * The class shared into tổ. Before F1 anything may change (null: back to one device a team);
 * once handed out only who is away, so nobody's work moves to another team.
 */
export async function saveSquad(db: Db, ownerId: string, runId: string, squad: Squad | null) {
  const { run } = await runOf(db, ownerId, runId);
  const game = gameOf(run);
  if (game.grouping !== "team") throw new Error("Bài tập này làm cá nhân");
  const before = squadOf(run.game);
  let next = squad ? squadSchema.parse(squad) : null;
  if (run.started_at) {
    if (!before || !next) throw new Error("Đã giao bài, bấm Làm lại rồi chia tổ");
    next = { ...before, away: next.away };
  } else {
    const issue = next && squadIssue(next);
    if (issue) throw new Error(issue);
  }
  const { turns: _turns, vote: _vote, ...plain } = game;
  await db
    .from("slide_game_runs")
    // a new shown_at tells every device that the game is to be read again
    .update({
      game: next ? { ...(run.game as object), squad: next } : plain,
      shown_at: new Date(Math.max(Date.now(), Date.parse(run.shown_at) + 1)).toISOString(),
    })
    .eq("id", run.id);
}

/** "Chuyển lượt": the question goes to another member of the team. */
export async function passTeamTurn(
  db: Db,
  ownerId: string,
  runId: string,
  team: number,
  now = Date.now(),
) {
  const { run } = await runOf(db, ownerId, runId);
  const squad = squadOf(run.game);
  if (!squad || !run.started_at || run.answers_shown) return;
  const rows = await rowsOf(db, run.id);
  const row = rows.find((r) => r.player_key === playerKeys.team(team));
  if (!row) return;
  const game = gameOf(run);
  const count = game.questions.length;
  if (squad.play === "vote") {
    // "Chốt": the question is closed with the answers there are
    const v = voteContext(run, game, squad, team, rows);
    const step = readProgress(row, count).step;
    await persistTeam(
      db,
      count,
      row,
      (s) => {
        const at = advanceVote(v, s, now);
        return at.progress.step === step ? advanceVote(v, at, now, true) : at;
      },
      true,
    );
    return;
  }
  const c = turnContext(run, game, squad, team, rows);
  await persistTeam(db, count, row, (s) => passTurn(c, advance(c, s, now), now), true);
}

/** Teacher left the activity slide: students go back to the lesson (clocks keep running). */
export async function hideRuns(db: Db, ownerId: string, roomId: string) {
  await ownedLite(db, ownerId, roomId);
  await db.from("slide_game_runs").update({ visible: false }).eq("classroom_id", roomId);
}

/** The members' own answers of an earlier go are wiped; their devices stay in. */
async function clearMembers(db: Db, runId: string) {
  const ids = (await rowsOf(db, runId))
    .filter((r) => memberIdOf(r.player_key) !== null && r.revision > 0)
    .map((r) => r.id);
  if (ids.length) await db.from("slide_game_players").update(EMPTY_PROGRESS).in("id", ids);
}

async function roomTeams(db: Db, roomId: string): Promise<number[]> {
  const { data } = await db
    .from("classroom_teams")
    .select("number")
    .eq("classroom_id", roomId)
    .order("number");
  return ((data ?? []) as { number: number }[]).map((t) => t.number);
}

/** F1. Teams get their rows now, so every team's first question starts at the same moment. */
export async function startRun(
  db: Db,
  ownerId: string,
  runId: string,
  now = Date.now(),
): Promise<RunRow> {
  const { run, room } = await runOf(db, ownerId, runId);
  if (room.closed) throw new Error("Lớp học đã đóng");
  if (run.started_at) return run;
  const game = gameOf(run);
  const issues = gameIssues(game);
  if (issues.length) throw new Error(`Chưa giao được: ${issues[0]}`);
  const squad = game.grouping === "team" ? squadOf(run.game) : null;
  const issue = squad && squadIssue(squad);
  if (issue) throw new Error(`Chưa giao được: ${issue}`);
  if (squad?.play === "vote" && game.questions.some((q) => q.data.kind === "essay"))
    throw new Error("Chưa giao được: cả tổ cùng làm không dùng được câu tự luận");
  const startedAt = new Date(now).toISOString();
  // by turns a race asks its questions in a new order each time, the same for every team
  const byTurns = squad
    ? {
        game: {
          ...game,
          turns: squad.play !== "vote",
          vote: squad.play === "vote",
          squad,
          questions: game.kind === "race" ? shuffled(game.questions) : game.questions,
        },
      }
    : {};
  const { data } = await db
    .from("slide_game_runs")
    .update({ started_at: startedAt, ...byTurns })
    .eq("id", run.id)
    .is("started_at", null)
    .select("*")
    .maybeSingle();
  // a second F1 that arrived at the same moment lost the guarded update: the first one set it all up
  if (!data) return (await runOf(db, ownerId, runId)).run;
  if (squad) await clearMembers(db, run.id);
  if (game.grouping === "team") {
    const numbers = squad ? squad.teams.map((t) => t.number) : await roomTeams(db, room.id);
    if (numbers.length)
      await db.from("slide_game_players").insert(
        numbers.map((n) => ({
          run_id: run.id,
          player_key: playerKeys.team(n),
          team_number: n,
          name: "",
          access_hash: newSecret(),
          ...EMPTY_PROGRESS,
        })),
      );
  }
  return data as RunRow;
}

/** F2: show or hide the answers. Showing them also ends the work (nothing can be sent after). */
export async function showAnswers(db: Db, ownerId: string, runId: string, shown: boolean) {
  const { run } = await runOf(db, ownerId, runId);
  if (shown && !run.started_at) throw new Error("Hãy giao bài (F1) trước khi hiện đáp án");
  await db.from("slide_game_runs").update({ answers_shown: shown }).eq("id", run.id);
}

/** Làm lại: removes every answer of this run and goes back to the cover. */
export async function resetRun(db: Db, ownerId: string, runId: string) {
  const { run } = await runOf(db, ownerId, runId);
  // the members' devices stay in their teams
  const ids = (await rowsOf(db, run.id))
    .filter((r) => memberIdOf(r.player_key) === null)
    .map((r) => r.id);
  if (ids.length) await db.from("slide_game_players").delete().in("id", ids);
  await db
    .from("slide_game_runs")
    .update({ started_at: null, answers_shown: false })
    .eq("id", run.id);
}

export type TeacherPlayer = {
  id: string;
  label: string;
  teamNumber: number | null;
  /** order the player joined in (individuals' side in Kéo co) */
  joinIndex?: number;
  progress: StepProgress;
  photos: Record<number, string>;
  /** a team by turns: who has the question now, and every go so far (question by question) */
  turn?: { id: string; name: string } | null;
  goes?: { name: string; answer: string; ok: boolean; ended: boolean }[][];
  /** a team that votes: how many of its present members have answered the open question */
  vote?: { done: number; total: number } | null;
};
export type TeacherRunView = {
  run: {
    id: string;
    slideId: string;
    startedAt: string | null;
    answersShown: boolean;
    phase: GamePhase;
  };
  game: SlideGame;
  players: TeacherPlayer[];
  teamNumbers: number[];
  /** the class shared into tổ (null: one device a team) and the members whose device is in */
  squad?: Squad | null;
  joined?: string[];
  serverNow: number;
};

export async function teacherRun(
  db: Db,
  ownerId: string,
  runId: string,
  now = Date.now(),
): Promise<TeacherRunView> {
  const { run, room } = await runOf(db, ownerId, runId);
  const game = gameOf(run);
  const config = gameStepConfig(game);
  const squad = game.grouping === "team" ? squadOf(run.game) : null;
  const rows = await rowsOf(db, run.id);
  const teamNumbers = squad ? squad.teams.map((t) => t.number) : await roomTeams(db, room.id);
  const playing = rows.filter((r) => memberIdOf(r.player_key) === null);
  const players = playing.map((p, joinIndex) => {
    const stored = readProgress(p, config.count);
    let progress = run.started_at ? reconcileGame(game, stored, run.started_at, now) : stored;
    let byTurns: Pick<TeacherPlayer, "turn" | "goes" | "vote"> = {};
    if (squad?.play === "vote" && run.started_at && p.team_number) {
      const c = voteContext(run, game, squad, p.team_number, rows);
      const read = readTeam(p, config.count);
      const state = run.answers_shown ? read : advanceVote(c, read, now);
      const name = nameIn(squad);
      progress = state.progress;
      byTurns = {
        goes: state.turns.map((q) =>
          q.map((t) => ({ name: name(t.id), answer: t.answer, ok: t.ok, ended: true })),
        ),
        vote:
          run.answers_shown || progress.completedAt
            ? null
            : { done: openVotes(c, state).length, total: c.pool.length },
      };
    } else if (squad && run.started_at && p.team_number) {
      const c = turnContext(run, game, squad, p.team_number, rows);
      const read = readTeam(p, config.count);
      const state = run.answers_shown ? read : advance(c, read, now);
      const turn = run.answers_shown ? null : turnNow(state);
      const name = nameIn(squad);
      progress = withTries(state);
      byTurns = {
        turn: turn && { id: turn.id, name: name(turn.id) },
        goes: state.turns.map((q) =>
          q.map((t) => ({ name: name(t.id), answer: t.answer, ok: t.ok, ended: t.end !== null })),
        ),
      };
    }
    const photos: Record<number, string> = {};
    progress.answers.forEach((a, i) => {
      if (a.startsWith("photo:")) photos[i] = a.slice(6);
    });
    return {
      id: p.id,
      label: playerLabel(p),
      teamNumber: p.team_number,
      joinIndex,
      progress,
      photos,
      ...byTurns,
    };
  });
  players.sort(
    (a, b) => (a.teamNumber ?? 99) - (b.teamNumber ?? 99) || a.label.localeCompare(b.label, "vi"),
  );
  return {
    run: {
      id: run.id,
      slideId: run.slide_id,
      startedAt: run.started_at,
      answersShown: run.answers_shown,
      phase: gamePhase(run),
    },
    game,
    players,
    teamNumbers,
    squad,
    joined: squad ? [...joinedIn(rows)] : [],
    serverNow: now,
  };
}

export async function teacherPhoto(db: Db, ownerId: string, photoId: string): Promise<string> {
  const { data } = await db
    .from("slide_game_photos")
    .select("run_id,src")
    .eq("id", photoId)
    .maybeSingle();
  const photo = data as { run_id: string; src: string } | null;
  if (!photo) throw new Error("Không tìm thấy ảnh");
  await runOf(db, ownerId, photo.run_id);
  return photo.src;
}

// ───────────────────────── Student ─────────────────────────

export type TeamAccess = { code: string; number: number; key: string };
export type PlayerAccess = { playerId: string; token: string };
type Verify = (
  room: { id: string },
  team: { access_hash: string },
  key: string,
) => Promise<boolean>;

async function studentRoom(db: Db, access: TeamAccess, verify: Verify) {
  const { data } = await db
    .from("classrooms")
    .select("id,owner_id,code,closed")
    .eq("code", access.code.toUpperCase())
    .maybeSingle();
  const room = data as RoomLite | null;
  if (!room) throw new Error("Mã lớp không đúng");
  const { data: t } = await db
    .from("classroom_teams")
    .select("number,access_hash")
    .eq("classroom_id", room.id)
    .eq("number", access.number)
    .maybeSingle();
  const team = t as { number: number; access_hash: string } | null;
  if (!team || !(await verify(room, team, access.key)))
    throw new Error("Thông tin tham gia không hợp lệ");
  return room;
}

/** A device let in a moment ago is not checked again on every poll; "Kết thúc" shows within this. */
const recentRoom = (db: Db, access: TeamAccess, verify: Verify) =>
  shared(db, `room:${access.code}:${access.number}:${access.key}`, 6000, () =>
    studentRoom(db, access, verify),
  );
async function recentRun(db: Db, roomId: string): Promise<RunRow | null> {
  const lite = await shared(db, `run:${roomId}`, 1000, async () => {
    const { data } = await db
      .from("slide_game_runs")
      .select(RUN_LITE)
      .eq("classroom_id", roomId)
      .eq("visible", true)
      .order("shown_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data as Omit<RunRow, "game"> | null;
  });
  return lite && withGameOf(db, lite);
}

async function visibleRun(db: Db, roomId: string): Promise<RunRow | null> {
  const { data } = await db
    .from("slide_game_runs")
    .select("*")
    .eq("classroom_id", roomId)
    .eq("visible", true)
    .order("shown_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as RunRow | null;
}

async function findPlayer(db: Db, runId: string, key: string): Promise<FullPlayer | null> {
  const { data } = await db
    .from("slide_game_players")
    .select("*")
    .eq("run_id", runId)
    .eq("player_key", key)
    .maybeSingle();
  return data as FullPlayer | null;
}

/** The player this request speaks for: the team itself, or the student whose key it carries. */
async function requestPlayer(
  db: Db,
  run: RunRow,
  game: SlideGame,
  access: TeamAccess,
  player?: PlayerAccess | null,
) {
  if (game.grouping === "team") return findPlayer(db, run.id, playerKeys.team(access.number));
  if (!player) return null;
  const { data } = await db
    .from("slide_game_players")
    .select("*")
    .eq("id", player.playerId)
    .eq("run_id", run.id)
    .maybeSingle();
  const p = data as FullPlayer | null;
  if (!p || (await playerToken(run.id, p.access_hash)) !== player.token) return null;
  return p;
}

/** A wrong answer as the team reads it; for đúng/sai also how many statements were right. */
const missText = (q: SlideGame["questions"][number], a: string) =>
  a && q.data.kind === "tf" ? `${answerText(q, a)}: đúng ${tfRight(q, a)}/4 ý` : answerText(q, a);

/** Fixed for a member, a question and one handing out, so any server instance finds the same. */
const voteOrder = (run: RunRow, game: SlideGame, member: string, step: number): Order =>
  orderFor(game.questions[step]!, `${run.id}|${run.started_at}|${member}|${step}`);

function myVote(
  game: SlideGame,
  c: VoteContext,
  s: TeamState,
  me: string,
  nameOf: (id: string) => string,
  /** how this member's screen letters a question */
  order: (step: number) => Order,
): MyVote {
  const { progress } = s;
  const votes = progress.completedAt ? [] : openVotes(c, s);
  const lastStep = progress.completedAt ? progress.step : progress.step - 1;
  let last: MyVote["last"] = null;
  if (lastStep >= 0) {
    const q = game.questions[lastStep]!;
    const cast = s.turns[lastStep] ?? [];
    const as = (a: string) => answerText(q, toShown(q, a, order(lastStep)));
    last = {
      step: lastStep,
      answer: as(progress.answers[lastStep] ?? ""),
      text: optionText(q, progress.answers[lastStep] ?? ""),
      ok: isCorrect(q, progress.answers[lastStep]),
      level: wasLevel(q, cast),
      counts: rank(
        cast,
        Date.parse(progress.timings[lastStep]?.started_at ?? ""),
        normalizeShortInput,
      ).map((r) => ({ answer: as(r.answer), count: r.count })),
    };
  }
  const mine = votes.find((v) => v.id === me)?.answer;
  const open = game.questions[progress.step]!;
  return {
    mine: mine ? answerText(open, toShown(open, mine, order(progress.step))) : null,
    done: votes.length,
    waiting: c.pool.filter((id) => !votes.some((v) => v.id === id)).map(nameOf),
    last,
  };
}

/** The member this device spoke up for, as long as the teacher has them in a team. */
async function memberOf(
  run: RunRow,
  squad: Squad,
  rows: readonly FullPlayer[],
  player: PlayerAccess | null | undefined,
) {
  const row = player && rows.find((r) => r.id === player.playerId);
  const id = row && memberIdOf(row.player_key);
  if (!row || !id || (await playerToken(run.id, row.access_hash)) !== player.token) return null;
  const team = teamOfMember(squad, id);
  const member = team?.members.find((m) => m.id === id);
  return team && member ? { team, member } : null;
}

export type RevealItem = {
  question: PublicQuestion;
  key: string;
  explanation: string;
  answer: string;
  /** the answer as the class reads it ("Đ S S Đ", "Ảnh bài làm") */
  answerLabel: string;
  correct: boolean | null;
};
export type SquadPick = {
  number: number;
  members: { id: string; name: string; away: boolean; joined: boolean }[];
}[];
export type MyTurn = {
  me: string;
  team: number;
  members: { name: string; away: boolean }[];
  /** who may answer now; null between questions or when the team is done */
  name: string | null;
  mine: boolean;
  startedAt: string | null;
  /** goes at this question so far that were wrong or ran out */
  missed: { name: string; answer: string }[];
  tried: string[];
  /** "Cả tổ cùng làm": this member's answer and who the team still waits for */
  vote?: MyVote | null;
};
export type MyVote = {
  mine: string | null;
  done: number;
  waiting: string[];
  /** how the question before this one was decided */
  last: {
    step: number;
    answer: string;
    /** the chosen option in words */
    text: string;
    ok: boolean | null;
    /** the two best choices were level: speed decided */
    level: boolean;
    counts: { answer: string; count: number }[];
  } | null;
};
export type StudentGameView =
  | { run: null; serverNow: number }
  | {
      run: {
        id: string;
        slideId: string;
        phase: GamePhase;
        title: string;
        kind: SlideGame["kind"];
        grouping: SlideGame["grouping"];
        entry: SlideGame["entry"];
        cover: SlideGame["cover"];
        seconds: number | null;
        essayMode: SlideGame["essayMode"];
        showFigure: boolean;
        count: number;
        style: SlideGame["style"] | null;
      };
      /** individual activity and this device has not joined yet */
      needsJoin: boolean;
      /** a team game by turns, before this device said whose it is */
      pick?: SquadPick | null;
      /** a team game by turns, for a member's device */
      turn?: MyTurn | null;
      player: { id?: string; label: string; progress: StepProgress } | null;
      /** only the question the player has reached, without its key */
      question: { step: number; data: PublicQuestion } | null;
      review: RevealItem[] | null;
      /** a ready game ("Trò chơi mẫu"): right/wrong at once, points, fainting, being out */
      feedback: StyleFeedback | null;
      serverNow: number;
    };

export async function studentGame(
  db: Db,
  access: TeamAccess,
  player: PlayerAccess | null,
  verify: Verify,
  now = Date.now(),
  /** a poll: what the class just asked is shared (game-cache.ts); "saved": this device just answered */
  poll: boolean | "saved" = false,
): Promise<StudentGameView> {
  const room = await (poll ? recentRoom : studentRoom)(db, access, verify);
  const run = room.closed ? null : await (poll ? recentRun : visibleRun)(db, room.id);
  if (!run) return { run: null, serverNow: now };
  const game = gameOf(run);
  const config = gameStepConfig(game);
  const phase = gamePhase(run);
  const squad = game.grouping === "team" ? squadOf(run.game) : null;
  let row: FullPlayer | null;
  let progress: StepProgress | null = null;
  let turn: MyTurn | null = null;
  let pick: SquadPick | null = null;
  let orderOf: (step: number) => Order = () => null;
  if (squad) {
    let rows = await (poll ? recentRows : rowsOf)(db, run.id);
    let me = await memberOf(run, squad, rows, player);
    const moves = () => {
      const team = me && rows.find((r) => r.player_key === playerKeys.team(me!.team.number));
      if (!me || !team || !run.started_at || run.answers_shown) return false;
      const s = readTeam(team, config.count);
      const next =
        squad.play === "vote"
          ? advanceVote(voteContext(run, game, squad, me.team.number, rows), s, now)
          : advance(turnContext(run, game, squad, me.team.number, rows), s, now);
      return JSON.stringify(next) !== JSON.stringify(s);
    };
    // just joined, or a question about to close: decided on what is stored now, not a second ago
    if (poll && (poll === "saved" || (player && !me) || moves())) {
      rows = await shared(db, `now:${run.id}`, 150, () => rowsOf(db, run.id));
      me = await memberOf(run, squad, rows, player);
    }
    row = me ? (rows.find((r) => r.player_key === playerKeys.team(me.team.number)) ?? null) : null;
    const joined = joinedIn(rows);
    if (!me)
      pick = squad.teams.map((t) => ({
        number: t.number,
        members: t.members.map((m) => ({
          ...m,
          away: squad.away.includes(m.id),
          joined: joined.has(m.id),
        })),
      }));
    else {
      const name = nameIn(squad);
      let state: TeamState | null = null;
      let vote: MyVote | null = null;
      if (row && run.started_at) {
        // F2 stops the turns where they are
        if (squad.play === "vote") {
          const v = voteContext(run, game, squad, me.team.number, rows);
          if (!run.answers_shown)
            row = await persistTeam(db, config.count, row, (s) => advanceVote(v, s, now));
          state = readTeam(row, config.count);
          progress = state.progress;
          const member = me.member.id;
          orderOf = (k) => voteOrder(run, game, member, k);
          vote = myVote(game, v, state, member, name, orderOf);
        } else {
          const c = turnContext(run, game, squad, me.team.number, rows);
          if (!run.answers_shown)
            row = await persistTeam(db, config.count, row, (s) => advance(c, s, now));
          state = readTeam(row, config.count);
          progress = withTries(state);
        }
      }
      const current = state && !vote && !run.answers_shown ? turnNow(state) : null;
      turn = {
        me: me.member.name,
        team: me.team.number,
        members: me.team.members.map((m) => ({ name: m.name, away: squad.away.includes(m.id) })),
        name: current ? name(current.id) : null,
        mine: vote ? vote.mine === null : current?.id === me.member.id,
        startedAt: vote
          ? (state!.progress.timings[state!.progress.step]?.started_at ?? null)
          : (current?.at ?? null),
        vote,
        missed: (vote ? [] : (state?.turns[state.progress.step] ?? []))
          .filter((t) => t.end && !t.ok)
          .map((t) => ({
            name: name(t.id),
            answer: missText(game.questions[state!.progress.step]!, t.answer),
          })),
        tried: state && !vote ? triedAnswers(state) : [],
      };
    }
  } else row = await requestPlayer(db, run, game, access, player);
  if (!squad && row && run.started_at) {
    row = await persist(db, row, run.started_at, game, now);
    progress = readProgress(row, config.count);
  }
  const step = progress && !progress.completedAt ? progress.step : null;
  // a fainted player sees the next question only when it opens
  const waiting = progress ? waitMs(progress, now) > 0 : false;
  const question =
    phase === "running" && step !== null && !waiting
      ? { step, data: turnQuestion(publicQuestion(game.questions[step]!), orderOf(step)) }
      : null;
  let feedback: StyleFeedback | null = null;
  if (row && progress && game.style) {
    let side: { side: 0 | 1; label: string } | null = null;
    if (game.style === "tug") {
      const labels = sideLabels(
        game.grouping,
        squad ? squad.teams.map((t) => t.number) : await roomTeams(db, room.id),
      );
      let joinIndex = 0;
      if (game.grouping === "individual") {
        const { data: all } = await db
          .from("slide_game_players")
          .select("id")
          .eq("run_id", run.id)
          .order("created_at");
        joinIndex = Math.max(
          0,
          ((all ?? []) as { id: string }[]).findIndex((p) => p.id === row!.id),
        );
      }
      const own = sideOf({ teamNumber: row.team_number, joinIndex });
      side = { side: own, label: labels[own] };
    }
    feedback = styleFeedback(game, row.id, progress, side, now);
  }
  const review =
    phase === "answers"
      ? game.questions.map((q, i) => ({
          question: publicQuestion(q),
          key: keyText(q),
          explanation: q.explanation,
          answer: progress?.answers[i] ?? "",
          answerLabel: answerText(q, progress?.answers[i]),
          correct: progress ? isCorrect(q, progress.answers[i]) : null,
        }))
      : null;
  return {
    run: {
      id: run.id,
      slideId: run.slide_id,
      phase,
      title: game.title,
      kind: game.kind,
      grouping: game.grouping,
      entry: game.entry,
      cover: game.cover,
      seconds: game.seconds,
      essayMode: game.essayMode,
      showFigure: game.showFigure,
      count: config.count,
      style: game.style ?? null,
    },
    needsJoin: pick !== null || (game.grouping === "individual" && !row),
    pick,
    turn,
    player: row
      ? {
          id: row.id,
          label: playerLabel(row),
          progress: progress ?? readProgress(row, config.count),
        }
      : null,
    question,
    review,
    feedback,
    serverNow: now,
  };
}

/**
 * An individual student joins the visible activity: by name (the same name resumes that
 * student's work) or with a verified online-exam account of this teacher.
 */
export async function joinGame(
  db: Db,
  access: TeamAccess,
  who:
    | { memberId: string }
    | { name: string }
    | { examStudent: { id: string; owner_id: string; full_name: string; locked: boolean } },
  verify: Verify,
  now = Date.now(),
): Promise<PlayerAccess> {
  const room = await studentRoom(db, access, verify);
  const run = room.closed ? null : await visibleRun(db, room.id);
  if (!run) throw new Error("Chưa có bài tập nào đang mở");
  const game = gameOf(run);
  const squad = game.grouping === "team" ? squadOf(run.game) : null;
  if (squad) {
    const id = "memberId" in who ? who.memberId : "examStudent" in who ? who.examStudent.id : "";
    const member = teamOfMember(squad, id)?.members.find((m) => m.id === id);
    if (!member) throw new Error("Thầy/cô chưa xếp em vào tổ nào, hãy báo thầy/cô");
    if (squad.away.includes(id)) throw new Error("Em đang được đánh dấu vắng, hãy báo thầy/cô");
    const key = memberKey(id);
    let row = await findPlayer(db, run.id, key);
    if (!row) {
      const { data } = await db
        .from("slide_game_players")
        .insert({
          run_id: run.id,
          player_key: key,
          team_number: null,
          name: member.name.slice(0, 80),
          access_hash: newSecret(),
          ...EMPTY_PROGRESS,
        })
        .select("*")
        .maybeSingle();
      row = (data as FullPlayer | null) ?? (await findPlayer(db, run.id, key));
    }
    if (!row) throw new Error("Không vào được trò chơi, hãy thử lại");
    return { playerId: row.id, token: await playerToken(run.id, row.access_hash) };
  }
  if (game.grouping !== "individual" || "memberId" in who)
    throw new Error("Bài tập này làm theo tổ");
  let key: string,
    name: string,
    examId: string | null = null;
  if ("name" in who) {
    if (game.entry !== "code_name") throw new Error("Bài tập này vào bằng tài khoản thi online");
    name = cleanName(who.name).slice(0, 80);
    if (name.length < 2) throw new Error("Hãy nhập họ và tên");
    key = playerKeys.name(name);
  } else {
    const s = who.examStudent;
    if (s.owner_id !== room.owner_id || s.locked)
      throw new Error("Tài khoản này không thuộc lớp của giáo viên");
    name = cleanName(s.full_name).slice(0, 80);
    examId = s.id;
    key = playerKeys.exam(s.id);
  }
  let row = await findPlayer(db, run.id, key);
  if (!row) {
    const start = run.started_at ? joinProgress(game.questions.length, run.started_at, now) : null;
    const { data } = await db
      .from("slide_game_players")
      .insert({
        run_id: run.id,
        player_key: key,
        team_number: null,
        name,
        exam_student_id: examId,
        access_hash: newSecret(),
        ...EMPTY_PROGRESS,
        ...(start ? { answers: start.answers, timings: start.timings } : {}),
      })
      .select("*")
      .maybeSingle();
    // two devices sending the same name at once: both end up on the one row
    row = (data as FullPlayer | null) ?? (await findPlayer(db, run.id, key));
  }
  if (!row) throw new Error("Không vào được bài tập, hãy thử lại");
  return { playerId: row.id, token: await playerToken(run.id, row.access_hash) };
}

/** Saves the clock state (elapsed questions closed) with a revision check; returns what is stored. */
async function persist(
  db: Db,
  original: FullPlayer,
  startedAt: string,
  game: SlideGame,
  now: number,
  submission?: { step: number; answer: string },
): Promise<FullPlayer> {
  const config = gameStepConfig(game);
  let row = original;
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = readProgress(row, config.count);
    let next = reconcileGame(game, current, startedAt, now);
    if (submission) {
      if (isOut(game, next)) throw new Error("Em đã bị loại khỏi trò chơi");
      if (next.completedAt) throw new Error("Bài đã nộp · Không thể sửa");
      if (next.step !== submission.step) throw new Error("Câu hỏi đã kết thúc");
      if (waitMs(next, now) > 0) throw new Error("Đang xỉu, chờ vài giây rồi trả lời tiếp");
      next = afterAnswer(
        game,
        submitStep(next, submission.step, submission.answer, now, config),
        submission.step,
        now,
      );
    }
    if (JSON.stringify(current) === JSON.stringify(next)) return row;
    const { data, error } = await db
      .from("slide_game_players")
      .update({
        answers: next.answers,
        timings: next.timings,
        step: next.step,
        completed_at: next.completedAt,
        revision: row.revision + 1,
      })
      .eq("id", row.id)
      .eq("revision", row.revision)
      .select("*")
      .maybeSingle();
    if (error) throw new Error("Không lưu được câu trả lời");
    if (data) return data as FullPlayer;
    const { data: latest } = await db
      .from("slide_game_players")
      .select("*")
      .eq("id", row.id)
      .maybeSingle();
    if (!latest) throw new Error("Không tìm thấy bài làm");
    row = latest as FullPlayer;
  }
  throw new Error("Đang đồng bộ bài làm, hãy thử lại");
}

/** The team's work after `move`, saved with the revision check; `must`: the move is a change to keep. */
async function persistTeam(
  db: Db,
  count: number,
  original: FullPlayer,
  move: (s: TeamState) => TeamState,
  must = false,
): Promise<FullPlayer> {
  let row = original;
  for (let attempt = 0; attempt < 6; attempt++) {
    const before = readTeam(row, count);
    const next = move(before);
    if (JSON.stringify(before) === JSON.stringify(next)) return row;
    const { data, error } = await db
      .from("slide_game_players")
      .update({
        answers: next.progress.answers,
        timings: storedTimings(next),
        step: next.progress.step,
        completed_at: next.progress.completedAt,
        revision: row.revision + 1,
      })
      .eq("id", row.id)
      .eq("revision", row.revision)
      .select("*")
      .maybeSingle();
    if (error) throw new Error("Không lưu được câu trả lời");
    if (data) return data as FullPlayer;
    const { data: latest } = await db
      .from("slide_game_players")
      .select("*")
      .eq("id", row.id)
      .maybeSingle();
    if (!latest) throw new Error("Không tìm thấy bài làm");
    row = latest as FullPlayer;
    // a device that only reads takes what another one just saved
    if (!must) return row;
  }
  throw new Error("Đang đồng bộ bài làm, hãy thử lại");
}

/** A member's vote goes in their own row; whoever sees that it was the last one closes the question. */
async function castVote(
  db: Db,
  run: RunRow,
  game: SlideGame,
  squad: Squad,
  team: number,
  teamRow: FullPlayer,
  own: FullPlayer,
  rows: readonly FullPlayer[],
  now: number,
  { step, answer }: { step: number; answer: string },
): Promise<FullPlayer> {
  const count = game.questions.length;
  const id = memberIdOf(own.player_key)!;
  if (squad.away.includes(id)) throw new Error("Em đang được đánh dấu vắng, hãy báo thầy/cô");
  const c = voteContext(run, game, squad, team, rows);
  const state = advanceVote(c, readTeam(teamRow, count), now);
  if (state.progress.completedAt) throw new Error("Bài đã nộp · Không thể sửa");
  if (state.progress.step !== step) throw new Error("Câu hỏi đã kết thúc");
  const start = state.progress.timings[step]!.started_at!;
  if (now < Date.parse(start)) throw new Error("Câu hỏi chưa mở");
  if (openVotes(c, state).some((v) => v.id === id))
    throw new Error("Em đã trả lời câu này, đợi các bạn trong tổ");
  if (!gameStepConfig(game).accepts(step, answer)) throw new Error("Câu trả lời chưa hợp lệ");
  const mine = readProgress(own, count);
  const { data, error } = await db
    .from("slide_game_players")
    .update({
      answers: mine.answers.map((a, i) => (i === step ? answer : a)),
      timings: mine.timings.map((t, i) =>
        i === step ? { started_at: start, ended_at: new Date(now).toISOString() } : t,
      ),
      step,
      revision: own.revision + 1,
    })
    .eq("id", own.id)
    .eq("revision", own.revision)
    .select("id")
    .maybeSingle();
  if (error) throw new Error("Không lưu được câu trả lời");
  // the same member's second press: the first one is kept
  if (!data) throw new Error("Em đã trả lời câu này, đợi các bạn trong tổ");
  const fresh = await teamRows(
    db,
    run.id,
    squad.teams.find((t) => t.number === team)!,
  );
  const v = voteContext(run, game, squad, team, fresh);
  return persistTeam(db, count, fresh.find((r) => r.id === teamRow.id) ?? teamRow, (s) =>
    advanceVote(v, s, now),
  );
}

const PHOTO_SRC = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export async function answerGame(
  db: Db,
  access: TeamAccess,
  player: PlayerAccess | null,
  submission: {
    runId: string;
    step: number;
    answer?: string | undefined;
    photo?: string | undefined;
  },
  verify: Verify,
  now = Date.now(),
  /** the room and the questions may be the ones already in memory; the work is always read fresh */
  poll = false,
): Promise<StepProgress> {
  const room = await (poll ? recentRoom : studentRoom)(db, access, verify);
  if (room.closed) throw new Error("Lớp học đã đóng");
  const { data } = await db
    .from("slide_game_runs")
    .select(poll ? RUN_LITE : "*")
    .eq("id", submission.runId)
    .eq("classroom_id", room.id)
    .maybeSingle();
  const lite = data as RunRow | null;
  const run = lite && poll ? await withGameOf(db, lite) : lite;
  if (!run || !run.started_at) throw new Error("Chờ giáo viên giao bài");
  if (run.answers_shown) throw new Error("Giáo viên đã hiện đáp án · Không thể gửi thêm");
  const game = gameOf(run);
  const squad = game.grouping === "team" ? squadOf(run.game) : null;
  let rows = squad ? await (poll ? recentRows : rowsOf)(db, run.id) : [];
  let me = squad ? await memberOf(run, squad, rows, player) : null;
  if (squad && poll) {
    // who this is may come from memory; the team's work never does
    if (!me) me = await memberOf(run, squad, await rowsOf(db, run.id), player);
    if (me) rows = await teamRows(db, run.id, me.team);
  }
  if (squad && !me) throw new Error("Hãy chọn tên của em để vào tổ");
  const row = me
    ? (rows.find((r) => r.player_key === playerKeys.team(me.team.number)) ?? null)
    : await requestPlayer(db, run, game, access, player);
  if (!row)
    throw new Error(
      game.grouping === "team" ? "Tổ chưa có trong lượt này" : "Hãy nhập tên để vào bài",
    );
  let answer = (submission.answer ?? "").trim();
  let photoId: string | null = null;
  if (submission.photo !== undefined) {
    if (submission.photo.length > MAX_PHOTO_SRC || !PHOTO_SRC.test(submission.photo))
      throw new Error("Ảnh không hợp lệ");
    photoId = crypto.randomUUID();
    answer = photoAnswer(photoId);
  }
  let saved: FullPlayer;
  const count = game.questions.length;
  if (squad?.play === "vote" && me) {
    const own = rows.find((r) => r.player_key === memberKey(me.member.id))!;
    saved = await castVote(db, run, game, squad, me.team.number, row, own, rows, now, {
      step: submission.step,
      // pressed on a screen with its own order of the choices
      answer: toStored(
        game.questions[submission.step]!,
        answer,
        voteOrder(run, game, me.member.id, submission.step),
      ),
    });
  } else if (squad && me) {
    const c = turnContext(run, game, squad, me.team.number, rows);
    saved = await persistTeam(
      db,
      count,
      row,
      (s) =>
        answerTurn(
          c,
          advance(c, s, now),
          me.member.id,
          submission.step,
          answer,
          now,
          nameIn(squad),
        ),
      true,
    );
  } else
    saved = await persist(db, row, run.started_at, game, now, {
      step: submission.step,
      answer,
    });
  forget(db, `rows:${run.id}`);
  if (photoId) {
    const { error } = await db.from("slide_game_photos").insert({
      id: photoId,
      run_id: run.id,
      player_id: row.id,
      step: submission.step,
      src: submission.photo,
    });
    if (error) throw new Error("Đã ghi câu trả lời nhưng chưa lưu được ảnh");
  }
  return readProgress(saved, game.questions.length);
}
