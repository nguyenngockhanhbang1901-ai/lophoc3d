// "Trò chơi mẫu" page: a game the teacher makes there is saved as an ordinary slide lesson (folder
// "Trò chơi") holding one cover slide with the game, so it runs in a classroom like any lesson and
// can be copied into another lesson as its own activity. Pure; storage is done by the page.
import { newSlide } from "./model";
import { DEFAULT_SECONDS, GAME_STYLES, STYLE_NAME, type GameStyle, type SlideGame } from "./game";
import { STYLE_RULE } from "./game-styles";
import { SLIDE_CONTENT_VERSION, type IdFactory, type Slide, type SlideContent } from "./types";

export const GAME_FOLDER = "Trò chơi";

/** Each game's cover colours (top-left → bottom-right). */
const COVER: Record<GameStyle, [string, string]> = {
  arena: ["#4f46e5", "#0ea5e9"],
  survival: ["#e11d48", "#fb923c"],
  wheel: ["#f59e0b", "#ec4899"],
  keyword: ["#059669", "#2dd4bf"],
  streak: ["#f97316", "#dc2626"],
  relay: ["#0284c7", "#65a30d"],
  boat: ["#0369a1", "#1d4ed8"],
  climb: ["#57534e", "#0ea5e9"],
  tug: ["#4d7c0f", "#a3e635"],
  rocket: ["#0f172a", "#4338ca"],
};

/** The cover slide of a game: its title, the game's name and rule, and the game itself. */
export function gameSlide(game: SlideGame, title: string, id: IdFactory): Slide {
  const style = game.style ?? "arena";
  const slide = newSlide("cover", id);
  const [from, to] = COVER[style];
  return {
    ...slide,
    bg: {
      gradient: {
        angle: 135,
        stops: [
          { at: 0, color: from },
          { at: 100, color: to },
        ],
      },
    },
    elements: slide.elements.map((e) =>
      e.slot === "title"
        ? { ...e, text: title, color: "#ffffff", anim: "immediate" as const }
        : e.slot === "subtitle"
          ? {
              ...e,
              text: `${STYLE_NAME[style]} · ${STYLE_RULE[style]}`,
              color: "#ffffff",
              fontSize: 24,
              anim: "immediate" as const,
            }
          : e,
    ),
    game: { ...game, title },
  };
}

export function gameLessonContent(game: SlideGame, title: string, id: IdFactory): SlideContent {
  return {
    kind: "slides",
    version: SLIDE_CONTENT_VERSION,
    folder: GAME_FOLDER,
    activities: [{ id: id(), title, slides: [gameSlide(game, title, id)] }],
  };
}

/** The first slide with a ready game, with its activity's title. */
export function findGame(
  content: SlideContent,
): { slide: Slide; game: SlideGame; title: string } | null {
  for (const a of content.activities)
    for (const s of a.slides)
      if (s.game?.style) return { slide: s, game: s.game, title: s.game.title.trim() || a.title };
  return null;
}

const anyGame = (content: SlideContent) =>
  content.activities
    .flatMap((a) => a.slides.map((slide) => ({ slide, title: a.title })))
    .find((x) => x.slide.game);

/**
 * Lessons made on the "Trò chơi mẫu" page: filed under Trò chơi and holding a game, even one that
 * lost its ready look (it must never drop out of the list, see `restored`).
 */
export function isGameLesson(content: SlideContent): boolean {
  return content.folder === GAME_FOLDER && anyGame(content) !== undefined;
}

/**
 * A game saved while its kind was switched to "Trả lời câu hỏi" has no ready look left. It gets the
 * game its title names back (Chạy tiếp sức if none); null when nothing is missing.
 */
export function restored(content: SlideContent, title: string, id: IdFactory): SlideContent | null {
  if (!isGameLesson(content) || findGame(content)) return null;
  const lost = anyGame(content)!;
  const old = lost.slide.game!;
  const named = `${old.title} ${title} ${lost.title}`.toLocaleLowerCase("vi");
  const style =
    GAME_STYLES.find((s) => named.includes(STYLE_NAME[s].toLocaleLowerCase("vi"))) ?? "relay";
  const game: SlideGame = {
    ...old,
    kind: "race",
    style,
    seconds: old.seconds ?? DEFAULT_SECONDS.race,
  };
  return {
    ...content,
    activities: content.activities.map((a) => ({
      ...a,
      slides: a.slides.map((s) =>
        s.id === lost.slide.id
          ? { ...gameSlide(game, old.title.trim() || title, id), id: s.id }
          : s,
      ),
    })),
  };
}

/** The game lesson after its game was edited: the cover slide is drawn again, its id kept. */
export function withGame(
  content: SlideContent,
  game: SlideGame,
  title: string,
  id: IdFactory,
): SlideContent {
  const found = findGame(content);
  if (!found) return gameLessonContent(game, title, id);
  return {
    ...content,
    activities: content.activities.map((a) =>
      a.slides.some((s) => s.id === found.slide.id)
        ? {
            ...a,
            title,
            slides: a.slides.map((s) =>
              s.id === found.slide.id ? { ...gameSlide(game, title, id), id: s.id } : s,
            ),
          }
        : a,
    ),
  };
}

/** Puts a copy of the game (new ids) at the end of another lesson, as its own activity. */
export function appendGame(
  target: SlideContent,
  game: SlideGame,
  title: string,
  id: IdFactory,
): SlideContent {
  return {
    ...target,
    activities: [...target.activities, { id: id(), title, slides: [gameSlide(game, title, id)] }],
  };
}
