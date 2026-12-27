// "Trò chơi mẫu" page: a game the teacher makes there is saved as an ordinary slide lesson (folder
// "Trò chơi") holding one cover slide with the game, so it runs in a classroom like any lesson and
// can be copied into another lesson as its own activity. Pure; storage is done by the page.
import { newSlide } from "./model";
import { STYLE_NAME, type GameStyle, type SlideGame } from "./game";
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

/** Lessons made on the "Trò chơi mẫu" page (filed under Trò chơi and holding a ready game). */
export function isGameLesson(content: SlideContent): boolean {
  return content.folder === GAME_FOLDER && findGame(content) !== null;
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
