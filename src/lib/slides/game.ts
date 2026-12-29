import { z } from "zod";
import {
  questionDataSchema,
  questionGaps,
  optionMediaSchema,
  questionMediaSchema,
  type QuestionBody,
} from "@/lib/exam/questions";

/**
 * "Chế độ bài tập" of a slide: the slide becomes an activity handed out to teams or individuals.
 * Stored inside the slide (lesson content JSON), so no schema change is needed to author it.
 *   kind "answer": like Luyện tập 2 — questions (with or without a figure), typed/photo answers,
 *                  no speed ranking.
 *   kind "race":   like Luyện tập 3 (AI NHANH HƠN) — four-choice questions, ranked by correct
 *                  answers then time.
 */
export const GAME_KINDS = ["answer", "race"] as const;
export type GameKind = (typeof GAME_KINDS)[number];
export const GAME_KIND_LABEL: Record<GameKind, string> = {
  answer: "Trả lời câu hỏi",
  race: "AI NHANH HƠN",
};
export const GAME_KIND_HINT: Record<GameKind, string> = {
  answer:
    "Như Luyện tập 2: trắc nghiệm, đúng/sai, trả lời ngắn, tự luận; không tính thi đua nhanh hơn",
  race: "Như Luyện tập 3: trắc nghiệm 4 lựa chọn, xếp hạng đúng nhiều nhất rồi nhanh nhất",
};
export type Grouping = "team" | "individual";
/** How individuals get in: class code + typed name (like Bài 12.1), or their online-exam account. */
export type Entry = "code_name" | "exam_account";
/** How students answer an essay question. */
export type EssayMode = "text" | "photo";

export const MAX_GAME_QUESTIONS = 40;

/**
 * "Trò chơi mẫu": a ready game look and scoring on top of a race (four-choice questions, own clock
 * per player). Five answer-choice games score differently; five animated games move each player one
 * stretch per right answer. The rules live in game-styles.ts; the slide only stores the id.
 */
export const GAME_STYLES = [
  "arena",
  "survival",
  "wheel",
  "keyword",
  "streak",
  "relay",
  "boat",
  "climb",
  "tug",
  "rocket",
] as const;
export type GameStyle = (typeof GAME_STYLES)[number];
export const MAX_KEYWORD = 30;
export const STYLE_NAME: Record<GameStyle, string> = {
  arena: "Đấu trường tri thức",
  survival: "Ai trụ lại cuối cùng",
  wheel: "Vòng quay điểm thưởng",
  keyword: "Ô chữ bí mật",
  streak: "Chuỗi chiến thắng",
  relay: "Chạy tiếp sức",
  boat: "Đua thuyền",
  climb: "Leo núi",
  tug: "Kéo co",
  rocket: "Phóng tên lửa",
};
export const DEFAULT_SECONDS: Record<GameKind, number> = { answer: 90, race: 30 };

const essaySchema = z.object({
  kind: z.literal("essay"),
});
export const gameDataSchema = z.union([questionDataSchema, essaySchema]);
export type GameData = z.infer<typeof gameDataSchema>;

export const gameQuestionSchema = z.object({
  id: z.string().min(1).max(60),
  stem: z.string().max(4000),
  media: questionMediaSchema.nullable(),
  /** picture of each option / statement */
  optionMedia: optionMediaSchema.nullable().optional(),
  /** model answer / worked solution shown when the teacher reveals answers */
  explanation: z.string().max(4000),
  data: gameDataSchema,
});
export type GameQuestion = z.infer<typeof gameQuestionSchema>;

/** What the class sees before F1: the slide's own picture (questions hidden) or only the title. */
export type GameCover = "figure" | "title";
export const GAME_COVER_LABEL: Record<GameCover, string> = {
  figure: "Hình của bài tập (chưa hiện câu hỏi)",
  title: "Chỉ tiêu đề trò chơi",
};

export const slideGameSchema = z.object({
  kind: z.enum(GAME_KINDS),
  /** shown on the cover and above the questions; empty = the activity's title */
  title: z.string().max(150).default(""),
  cover: z.enum(["figure", "title"]).default("figure"),
  grouping: z.enum(["team", "individual"]),
  /** how a tổ answers, chosen with the game (the "Chia tổ" window starts from it) */
  play: z.enum(["turn", "vote"]).optional(),
  entry: z.enum(["code_name", "exam_account"]).default("code_name"),
  /** seconds per question; null = no time limit (only for "answer") */
  seconds: z.number().int().min(10).max(1800).nullable(),
  essayMode: z.enum(["text", "photo"]).default("text"),
  /** show the slide's own picture / 3D model next to every question */
  showFigure: z.boolean().default(true),
  questions: z.array(gameQuestionSchema).max(MAX_GAME_QUESTIONS),
  /** a "Trò chơi mẫu" look and scoring (only for kind "race"); absent = the plain race / answer game */
  style: z.enum(GAME_STYLES).optional(),
  /** "Ô chữ bí mật": the word opened letter by letter */
  keyword: z.string().max(MAX_KEYWORD).optional(),
  /** set when a game is handed out to teams with named members: one member answers at a time */
  turns: z.boolean().optional(),
  /** set when handed out to teams whose members all answer: the majority is the team's answer */
  vote: z.boolean().optional(),
});
export type SlideGame = z.infer<typeof slideGameSchema>;

/** The three ways a game is played, as the teacher picks them. */
export const PLAY_WAYS = ["alone", "turn", "vote"] as const;
export type PlayWay = (typeof PLAY_WAYS)[number];
export const PLAY_WAY_TEXT: Record<PlayWay, { icon: string; name: string; hint: string }> = {
  alone: { icon: "🙋", name: "Cá nhân", hint: "Mỗi em tự chơi, tự tính điểm của mình." },
  turn: {
    icon: "🎯",
    name: "Theo tổ: từng em một",
    hint: "Web chọn ngẫu nhiên một em trả lời; sai thì chuyển lượt cho bạn khác trong tổ.",
  },
  vote: {
    icon: "🗳️",
    name: "Đồng đội cùng làm",
    hint: "Cả tổ cùng làm một câu, đáp án nhiều em chọn nhất là đáp án của tổ. Mỗi em thấy thứ tự A B C D khác nhau.",
  },
};
export const playWayOf = (g: Pick<SlideGame, "grouping" | "play">): PlayWay =>
  g.grouping === "individual" ? "alone" : (g.play ?? "turn");
export const withPlayWay = (g: SlideGame, way: PlayWay): SlideGame =>
  way === "alone" ? { ...g, grouping: "individual" } : { ...g, grouping: "team", play: way };
/** A written answer has no majority. */
export const canVote = (g: Pick<SlideGame, "questions">): boolean =>
  !g.questions.some((q) => q.data.kind === "essay");

export function newGame(kind: GameKind = "answer"): SlideGame {
  return {
    kind,
    title: "",
    cover: "figure",
    grouping: "team",
    entry: "code_name",
    seconds: DEFAULT_SECONDS[kind],
    essayMode: "text",
    showFigure: true,
    questions: [],
  };
}

/**
 * Switching kinds keeps the questions; a time still at the old kind's default moves to the new
 * default (90 s ↔ 30 s), a time the teacher typed is kept, and a race always has a time limit.
 */
export function changeGameKind(game: SlideGame, kind: GameKind): SlideGame {
  if (game.kind === kind) return game;
  const seconds =
    game.seconds === null
      ? kind === "race"
        ? DEFAULT_SECONDS.race
        : null
      : game.seconds === DEFAULT_SECONDS[game.kind]
        ? DEFAULT_SECONDS[kind]
        : game.seconds;
  if (kind === "answer") {
    // a ready game is always a race
    const { style: _style, keyword: _keyword, ...plain } = game;
    return { ...plain, kind, seconds };
  }
  return { ...game, kind, seconds };
}

/** A new game made from "Trò chơi mẫu": a race with the ready look, the time per question kept short. */
export function newStyledGame(style: GameStyle, grouping: Grouping = "team"): SlideGame {
  return {
    ...newGame("race"),
    grouping,
    cover: "title",
    showFigure: false,
    style,
    ...(style === "keyword" ? { keyword: "" } : {}),
  };
}

/**
 * Questions from the Word importer. A "short answer" that has no answer at all is an essay
 * question (tự luận); its worked solution stays as the model answer.
 */
export function fromImported(bodies: QuestionBody[], id: () => string): GameQuestion[] {
  return bodies.map((b) => {
    const d = b.data;
    const essay = d.kind === "short" && !d.answers.some((a) => a.trim());
    return {
      id: id(),
      stem: b.stem,
      media: b.media,
      optionMedia: essay ? null : (b.optionMedia ?? null),
      explanation: b.explanation,
      data: essay ? { kind: "essay" as const } : d,
    };
  });
}

/** The question as an exam QuestionBody (for the shared editor and viewer); essays become empty short answers. */
export function asExamBody(q: GameQuestion): QuestionBody {
  return {
    stem: q.stem,
    media: q.media,
    optionMedia: q.optionMedia ?? null,
    explanation: q.explanation,
    data:
      q.data.kind === "essay"
        ? { kind: "short", mode: "text", answers: [""], tolerance: null }
        : q.data,
  };
}

export function fromExamBody(id: string, body: QuestionBody, essay: boolean): GameQuestion {
  return {
    id,
    stem: body.stem,
    media: body.media,
    optionMedia: essay ? null : (body.optionMedia ?? null),
    explanation: body.explanation,
    data: essay ? { kind: "essay" } : body.data,
  };
}

export const QUESTION_KIND_LABEL: Record<GameData["kind"], string> = {
  mcq: "Trắc nghiệm",
  tf: "Đúng/Sai",
  short: "Trả lời ngắn",
  essay: "Tự luận",
};

/** What still has to be fixed for one question in this game. */
export function gameQuestionGaps(q: GameQuestion, kind: GameKind, style?: GameStyle): string[] {
  // a ready game takes every question the web can judge by itself
  if (style)
    return q.data.kind === "essay"
      ? ["Trò chơi không dùng câu tự luận (web không tự chấm được)"]
      : questionGaps(asExamBody(q));
  if (kind === "race" && q.data.kind !== "mcq")
    return ["AI NHANH HƠN chỉ dùng câu trắc nghiệm 4 lựa chọn"];
  if (q.data.kind === "essay") return q.stem.trim() ? [] : ["Chưa có đề bài"];
  return questionGaps(asExamBody(q));
}

/** Everything that keeps the activity from being handed out (empty = ready). */
export function gameIssues(game: SlideGame): string[] {
  const out: string[] = [];
  if (!game.questions.length) out.push("Chưa có câu hỏi nào");
  if (game.kind === "race" && game.seconds === null)
    out.push("AI NHANH HƠN cần thời gian cho mỗi câu");
  if (game.style && game.kind !== "race") out.push("Trò chơi mẫu phải là kiểu thi đua");
  if (game.style === "keyword" && keywordLetterCount(game.keyword ?? "") < 2)
    out.push("Ô chữ bí mật cần từ khóa có ít nhất 2 chữ cái");
  game.questions.forEach((q, i) => {
    for (const g of gameQuestionGaps(q, game.kind, game.style)) out.push(`Câu ${i + 1}: ${g}`);
  });
  return out;
}

/** Letters (and digits) of a keyword; spaces and marks between words are not cells to open. */
export function keywordLetterCount(keyword: string): number {
  return [...keyword].filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
}

/** One line for the slide list and the canvas badge. */
export function gameSummary(game: SlideGame): string {
  const who =
    game.grouping === "team"
      ? game.play === "vote"
        ? "đồng đội cùng làm"
        : "theo tổ"
      : game.entry === "exam_account"
        ? "cá nhân (tài khoản thi)"
        : "cá nhân (mã lớp + họ tên)";
  const time = game.seconds === null ? "không giới hạn" : `${game.seconds} giây/câu`;
  const name = game.style ? STYLE_NAME[game.style] : GAME_KIND_LABEL[game.kind];
  return `${name} · ${who} · ${game.questions.length} câu · ${time}`;
}

/** The title shown to the class: the game's own, else the activity's, else a plain default. */
export function gameTitle(
  game: Pick<SlideGame, "title" | "kind"> & { style?: GameStyle | undefined },
  activityTitle = "",
): string {
  return (
    game.title.trim() ||
    activityTitle.trim() ||
    (game.style ? STYLE_NAME[game.style] : GAME_KIND_LABEL[game.kind])
  );
}

/**
 * Lesson content as students may receive it: every slide's questions and keys removed. Questions reach students solely through the game
 * run after F1, answers after F2.
 */
export function stripGames<T>(content: T): T {
  if (!content || typeof content !== "object") return content;
  const c = content as { activities?: unknown };
  if (!Array.isArray(c.activities)) return content;
  const { folder: _folder, taught: _taught, ...lesson } = c as Record<string, unknown>;
  const out = {
    ...lesson,
    activities: (c.activities as unknown[]).map((a: unknown) => {
      if (!a || typeof a !== "object" || !Array.isArray((a as { slides?: unknown }).slides))
        return a;
      const act = a as { slides: unknown[] };
      return {
        ...act,
        slides: act.slides.map((s) => {
          if (!s || typeof s !== "object" || !("game" in s || "notes" in s)) return s;
          const { game: _game, notes: _notes, ...rest } = s as Record<string, unknown>;
          return rest;
        }),
      };
    }),
  };
  return out as T;
}
