// "Bộ màu": background, colours and font of a whole lesson at once. Written into the slides
// themselves, so every screen draws them as it always did; the theme is kept beside them for
// slides made later. Colours the teacher chose by hand stay.
import type { Slide, SlideContent, SlideElement, SlideTheme } from "./types";

export const THEMES: (SlideTheme & { name: string })[] = [
  { id: "trang", name: "Trắng", title: "#0f172a", text: "#0f172a" },
  {
    id: "xanh-duong",
    name: "Xanh dương",
    title: "#1d4ed8",
    text: "#0f172a",
    bg: { color: "#eff6ff" },
  },
  {
    id: "bang-den",
    name: "Bảng đen",
    title: "#fde68a",
    text: "#f8fafc",
    bg: { color: "#14342b" },
  },
  { id: "dem", name: "Xanh đêm", title: "#7dd3fc", text: "#f1f5f9", bg: { color: "#0f1f3d" } },
  { id: "kem", name: "Giấy kem", title: "#9a3412", text: "#292524", bg: { color: "#fdf6e3" } },
  { id: "xanh-la", name: "Xanh lá", title: "#047857", text: "#14261f", bg: { color: "#ecfdf5" } },
  {
    id: "tim",
    name: "Tím nhạt",
    title: "#6d28d9",
    text: "#1e1b2e",
    bg: {
      gradient: {
        angle: 160,
        stops: [
          { at: 0, color: "#ffffff" },
          { at: 100, color: "#ede9fe" },
        ],
      },
    },
  },
  {
    id: "binh-minh",
    name: "Bình minh",
    title: "#be123c",
    text: "#27171b",
    bg: {
      gradient: {
        angle: 135,
        stops: [
          { at: 0, color: "#fff7ed" },
          { at: 100, color: "#ffe4e6" },
        ],
      },
    },
  },
];
export const FONTS = [
  "Be Vietnam Pro",
  "Baloo 2",
  "Times New Roman",
  "Arial",
  "Cambria",
  "Calibri",
  "Georgia",
  "Verdana",
] as const;

/** Text the theme colours: not the words of a filled shape or box, which have their own ground. */
const plain = (e: SlideElement) =>
  (e.type === "title" || e.type === "text") && !e.fill && !e.gradient;
const lettered = (e: SlideElement) =>
  e.type === "title" || e.type === "text" || e.type === "shape" || e.type === "table";

/** The sheet under the words (slot "giay", see sample/design.ts) follows the ground of the theme. */
const paperOf = (theme: SlideTheme) => {
  const ground = theme.bg?.color ?? "#ffffff";
  const [r = 255, g = 255, b = 255] = [1, 3, 5].map((i) => parseInt(ground.slice(i, i + 2), 16));
  if (r * 0.3 + g * 0.59 + b * 0.11 > 110) return "#ffffff";
  return `#${[r, g, b]
    .map((v) =>
      Math.round(v * 0.75)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};
export function themeSlide(slide: Slide, theme: SlideTheme, before?: SlideTheme): Slide {
  const elements = slide.elements.map((e) => {
    const next = { ...e };
    if (plain(e)) {
      const was = before && (e.type === "title" ? before.title : before.text);
      if (!e.color || e.color === was) next.color = e.type === "title" ? theme.title : theme.text;
    }
    if (e.slot === "giay") next.fill = paperOf(theme);
    if (lettered(e) && (!e.font || e.font === before?.font)) {
      if (theme.font) next.font = theme.font;
      else delete next.font;
    }
    return next;
  });
  const { bg: _bg, ...rest } = slide;
  void _bg;
  // a background put on this slide alone stays
  const own = slide.bg && JSON.stringify(slide.bg) !== JSON.stringify(before?.bg);
  const bg = own && before ? slide.bg : theme.bg;
  return { ...rest, elements, ...(bg ? { bg } : {}) };
}

export function applyTheme(content: SlideContent, theme: SlideTheme): SlideContent {
  const { id, bg, title, text, font } = theme;
  const kept: SlideTheme = { id, title, text, ...(bg ? { bg } : {}), ...(font ? { font } : {}) };
  return {
    ...content,
    theme: kept,
    activities: content.activities.map((a) => ({
      ...a,
      slides: a.slides.map((s) => themeSlide(s, kept, content.theme)),
    })),
  };
}

/** Slides that were not in the lesson before get its theme. */
export function themeNew(before: SlideContent, after: SlideContent): SlideContent {
  const theme = after.theme;
  if (!theme || before === after) return after;
  const known = new Set(before.activities.flatMap((a) => a.slides.map((s) => s.id)));
  let changed = false;
  const activities = after.activities.map((a) => ({
    ...a,
    slides: a.slides.map((s) => {
      if (known.has(s.id)) return s;
      changed = true;
      return s.bg ? { ...themeSlide(s, theme), bg: s.bg } : themeSlide(s, theme);
    }),
  }));
  return changed ? { ...after, activities } : after;
}
