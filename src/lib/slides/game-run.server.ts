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
  type GamePhase,
  type PlayerRow,
  type PublicQuestion,
} from "./game-run";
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
type RoomRow = {
  id: string;
  owner_id: string;
  code: string;
  closed: boolean;
  lesson_key: string;
  lesson_content: unknown;
};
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

async function runOf(db: Db, ownerId: string, runId: string) {
  const { data } = await db.from("slide_game_runs").select("*").eq("id", runId).maybeSingle();
  const run = data as RunRow | null;
  if (!run) throw new Error("Không tìm thấy lượt bài tập");
  const room = await ownedRoom(db, ownerId, run.classroom_id);
  return { run, room };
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
  if (existing) {
    // a run already handed out keeps the questions it was given
    const patch = existing.started_at
      ? { visible: true, shown_at: shownAt }
      : { visible: true, shown_at: shownAt, game };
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
      game,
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

/** Teacher left the activity slide: students go back to the lesson (clocks keep running). */
export async function hideRuns(db: Db, ownerId: string, roomId: string) {
  await ownedRoom(db, ownerId, roomId);
  await db.from("slide_game_runs").update({ visible: false }).eq("classroom_id", roomId);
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
  const startedAt = new Date(now).toISOString();
  const { data } = await db
    .from("slide_game_runs")
    .update({ started_at: startedAt })
    .eq("id", run.id)
    .is("started_at", null)
    .select("*")
    .maybeSingle();
  // a second F1 that arrived at the same moment lost the guarded update: the first one set it all up
  if (!data) return (await runOf(db, ownerId, runId)).run;
  if (game.grouping === "team") {
    const { data: teams } = await db
      .from("classroom_teams")
      .select("number")
      .eq("classroom_id", room.id);
    const numbers = ((teams ?? []) as { number: number }[]).map((t) => t.number);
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
  await db.from("slide_game_players").delete().eq("run_id", run.id);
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
  const { data: rows } = await db
    .from("slide_game_players")
    .select("*")
    .eq("run_id", run.id)
    .order("created_at");
  const { data: teams } = await db
    .from("classroom_teams")
    .select("number")
    .eq("classroom_id", room.id)
    .order("number");
  const players = ((rows ?? []) as FullPlayer[]).map((p, joinIndex) => {
    const stored = readProgress(p, config.count);
    const progress = run.started_at ? reconcileGame(game, stored, run.started_at, now) : stored;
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
    teamNumbers: ((teams ?? []) as { number: number }[]).map((t) => t.number),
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
    .select("id,owner_id,code,closed,lesson_key,lesson_content")
    .eq("code", access.code.toUpperCase())
    .maybeSingle();
  const room = data as RoomRow | null;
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

export type RevealItem = {
  question: PublicQuestion;
  key: string;
  explanation: string;
  answer: string;
  /** the answer as the class reads it ("Đ S S Đ", "Ảnh bài làm") */
  answerLabel: string;
  correct: boolean | null;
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
      player: { label: string; progress: StepProgress } | null;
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
): Promise<StudentGameView> {
  const room = await studentRoom(db, access, verify);
  const run = room.closed ? null : await visibleRun(db, room.id);
  if (!run) return { run: null, serverNow: now };
  const game = gameOf(run);
  const config = gameStepConfig(game);
  const phase = gamePhase(run);
  let row = await requestPlayer(db, run, game, access, player);
  let progress: StepProgress | null = null;
  if (row && run.started_at) {
    row = await persist(db, row, run.started_at, game, now);
    progress = readProgress(row, config.count);
  }
  const step = progress && !progress.completedAt ? progress.step : null;
  // a fainted player sees the next question only when it opens
  const waiting = progress ? waitMs(progress, now) > 0 : false;
  const question =
    phase === "running" && step !== null && !waiting
      ? { step, data: publicQuestion(game.questions[step]!) }
      : null;
  let feedback: StyleFeedback | null = null;
  if (row && progress && game.style) {
    let side: { side: 0 | 1; label: string } | null = null;
    if (game.style === "tug") {
      const { data: teams } = await db
        .from("classroom_teams")
        .select("number")
        .eq("classroom_id", room.id);
      const labels = sideLabels(
        game.grouping,
        ((teams ?? []) as { number: number }[]).map((t) => t.number),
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
    needsJoin: game.grouping === "individual" && !row,
    player: row
      ? { label: playerLabel(row), progress: progress ?? readProgress(row, config.count) }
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
    | { name: string }
    | { examStudent: { id: string; owner_id: string; full_name: string; locked: boolean } },
  verify: Verify,
  now = Date.now(),
): Promise<PlayerAccess> {
  const room = await studentRoom(db, access, verify);
  const run = room.closed ? null : await visibleRun(db, room.id);
  if (!run) throw new Error("Chưa có bài tập nào đang mở");
  const game = gameOf(run);
  if (game.grouping !== "individual") throw new Error("Bài tập này làm theo tổ");
  let key: string,
    name: string,
    examId: string | null = null;
  if ("name" in who) {
    if (game.entry !== "code_name") throw new Error("Bài tập này vào bằng tài khoản thi online");
    name = cleanName(who.name).slice(0, 80);
    if (name.length < 2) throw new Error("Hãy nhập họ và tên");
    key = playerKeys.name(name);
  } else {
    if (game.entry !== "exam_account") throw new Error("Bài tập này vào bằng mã lớp và họ tên");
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
): Promise<StepProgress> {
  const room = await studentRoom(db, access, verify);
  if (room.closed) throw new Error("Lớp học đã đóng");
  const { data } = await db
    .from("slide_game_runs")
    .select("*")
    .eq("id", submission.runId)
    .eq("classroom_id", room.id)
    .maybeSingle();
  const run = data as RunRow | null;
  if (!run || !run.started_at) throw new Error("Chờ giáo viên giao bài");
  if (run.answers_shown) throw new Error("Giáo viên đã hiện đáp án · Không thể gửi thêm");
  const game = gameOf(run);
  const row = await requestPlayer(db, run, game, access, player);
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
  const saved = await persist(db, row, run.started_at, game, now, {
    step: submission.step,
    answer,
  });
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
