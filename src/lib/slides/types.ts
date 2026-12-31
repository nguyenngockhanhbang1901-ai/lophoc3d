import { z } from "zod";
import { slideGameSchema } from "./game";
import { graphSchema } from "./graph";
import { trigSchema } from "./trig";
import { varTableSchema } from "./var-table";
import { videoSchema, geogebraSchema } from "./embeds";
import { solidExtraSchema } from "@/lib/solids/extras";
import { labFigureSchema } from "@/lib/lab3d/figure-schema";

/**
 * Slide lesson data, version 2. Stored as JSON in `lessons.content` (no schema change):
 * Bài học → Hoạt động → Slide → Phần tử. Every element is a box whose position and size are
 * percentages of a fixed 16:9 slide (x, y, w, h in 0–100), so a slide scales as one picture.
 */
export const SLIDE_CONTENT_VERSION = 2;
export const SLIDE_KEY_PREFIX = "slides:";
export const MAX_ACTIVITIES = 50;
export const MAX_SLIDES_PER_ACTIVITY = 100;
export const MAX_ELEMENTS_PER_SLIDE = 100;
export const MAX_TEXT_LENGTH = 5000;
export const MAX_IMAGE_SRC_LENGTH = 400_000;
/** Text sizes are stored in px of a 1280px-wide slide and drawn in cqw, so they scale with the slide. */
export const REFERENCE_WIDTH = 1280;

export const ELEMENT_TYPES = [
  "title",
  "text",
  "image",
  "model3d",
  "shape",
  "line",
  "table",
  "graph",
  "video",
  "geogebra",
  "vartable",
  "trig",
] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];
export const ANIM_MODES = ["enter", "with", "immediate"] as const;
export type AnimMode = (typeof ANIM_MODES)[number];
export const ALIGNS = ["left", "center", "right"] as const;
export type Align = (typeof ALIGNS)[number];

export type Box = { x: number; y: number; w: number; h: number };

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/**
 * Rich text (kept beside the plain `text`, which stays the text of all paragraphs joined by new
 * lines so labels, search and older code keep working). Sizes are px of the 1280px slide, like
 * `fontSize`; a run's text may hold formulas in $…$ as everywhere else.
 */
const runSchema = z.object({
  t: z.string().max(MAX_TEXT_LENGTH),
  b: z.boolean().optional(),
  i: z.boolean().optional(),
  u: z.boolean().optional(),
  /** struck through */
  s: z.boolean().optional(),
  color: color.optional(),
  /** highlight behind the text */
  hl: color.optional(),
  size: z.number().min(4).max(300).optional(),
  font: z.string().max(60).optional(),
  va: z.enum(["sup", "sub"]).optional(),
});
export const BULLET_NUMBERS = ["1.", "1)", "a.", "a)", "A.", "I.", "i."] as const;
const paragraphSchema = z.object({
  runs: z.array(runSchema).max(300),
  align: z.enum(["left", "center", "right", "justify"]).optional(),
  /** 0 = no indent; each level indents a little more (outline levels of PowerPoint) */
  level: z.number().int().min(0).max(8).optional(),
  /** a bullet character, or a numbering style */
  bullet: z
    .union([
      z.object({ char: z.string().min(1).max(4), color: color.optional() }),
      z.object({ num: z.enum(BULLET_NUMBERS), start: z.number().int().min(0).max(999).optional() }),
    ])
    .optional(),
  /** line height as a multiple (1 = single) */
  lh: z.number().min(0.5).max(4).optional(),
  /** space above the paragraph, px of the 1280px slide */
  before: z.number().min(0).max(200).optional(),
});
export type TextRun = z.infer<typeof runSchema>;
export type Paragraph = z.infer<typeof paragraphSchema>;
export const MAX_PARAGRAPHS = 200;
const richSchema = z.array(paragraphSchema).max(MAX_PARAGRAPHS);

/** Drawn shapes: PowerPoint's common presets by name, or a free path ("path", `d` in 0–1000). */
export const SHAPE_KINDS = [
  "rect",
  "roundRect",
  "ellipse",
  "triangle",
  "rtTriangle",
  "diamond",
  "parallelogram",
  "trapezoid",
  "pentagon",
  "hexagon",
  "octagon",
  "star5",
  "star4",
  "plus",
  "rightArrow",
  "leftArrow",
  "upArrow",
  "downArrow",
  "leftRightArrow",
  "chevron",
  "homePlate",
  "heart",
  "callout",
  "roundCallout",
  "ovalCallout",
  "cloud",
  "path",
] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
export const DASHES = ["solid", "dash", "dot", "dashDot"] as const;
export const ARROW_HEADS = ["none", "arrow", "triangle", "stealth", "oval", "diamond"] as const;
export type ArrowHead = (typeof ARROW_HEADS)[number];

const cellSchema = z.object({
  text: z.string().max(MAX_TEXT_LENGTH).default(""),
  rich: richSchema.optional(),
  fill: color.optional(),
  /** a cell spanning several columns / rows; the cells it covers are `covered` */
  colSpan: z.number().int().min(1).max(50).optional(),
  rowSpan: z.number().int().min(1).max(100).optional(),
  covered: z.boolean().optional(),
  valign: z.enum(["top", "middle", "bottom"]).optional(),
});
const tableSchema = z.object({
  /** relative column widths and row heights */
  cols: z.array(z.number().min(0.01).max(1000)).min(1).max(50),
  rows: z
    .array(z.object({ h: z.number().min(0.01).max(1000), cells: z.array(cellSchema).max(50) }))
    .min(1)
    .max(100),
  border: color.optional(),
  /** px of the 1280px slide; 0 = no lines */
  borderW: z.number().min(0).max(20).optional(),
});
export type TableData = z.infer<typeof tableSchema>;
export type TableCell = z.infer<typeof cellSchema>;

const backgroundSchema = z.object({
  color: color.optional(),
  /** a linear gradient: angle in degrees (CSS), stops at 0–100 % */
  gradient: z
    .object({
      angle: z.number().min(-360).max(360),
      stops: z
        .array(z.object({ at: z.number().min(0).max(100), color }))
        .min(2)
        .max(10),
    })
    .optional(),
  image: z.string().max(MAX_IMAGE_SRC_LENGTH).optional(),
});
export type SlideBackground = z.infer<typeof backgroundSchema>;

const elementSchema = z.object({
  id: z.string().min(1),
  type: z.enum(ELEMENT_TYPES),
  x: z.number().min(-20).max(120),
  y: z.number().min(-20).max(120),
  w: z.number().min(0.5).max(150),
  h: z.number().min(0.5).max(150),
  text: z.string().max(MAX_TEXT_LENGTH).default(""),
  fontSize: z.number().min(6).max(300).optional(),
  fit: z.number().min(0.1).max(1).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  align: z.enum(ALIGNS).optional(),
  slot: z.string().max(40).optional(),
  custom: z.boolean().optional(),
  anim: z.enum(ANIM_MODES).default("enter"),
  src: z.string().max(MAX_IMAGE_SRC_LENGTH).optional(),
  alt: z.string().max(200).optional(),
  modelId: z.string().max(60).optional(),
  /** points, segments, planes and marks the teacher drew on a library solid ("solid:…" models) */
  solid: solidExtraSchema.optional(),
  /** the figure itself, when it was made in "Dựng hình 3D" (model "dung-hinh") */
  lab: labFigureSchema.optional(),
  /** the side the teacher turned the model to (KeepView) */
  view: z.tuple([z.number(), z.number(), z.number()]).optional(),
  /** formatted paragraphs of a title, text, shape (its text) */
  rich: richSchema.optional(),
  /** each Enter shows the next paragraph ("Từng đoạn"), the first one at the element's own step */
  byParagraph: z.boolean().optional(),
  /** rotation in degrees, clockwise, about the box centre */
  rot: z.number().min(-360).max(360).optional(),
  flipH: z.boolean().optional(),
  flipV: z.boolean().optional(),
  /** shape drawn ("shape"; a text box may also have a fill and outline) */
  shape: z.enum(SHAPE_KINDS).optional(),
  /** svg path of a "path" shape, in a 1000 × 1000 box */
  d: z.string().max(20000).optional(),
  /** roundness of roundRect (0–50 % of the short side) */
  radius: z.number().min(0).max(50).optional(),
  fill: color.optional(),
  /** fill with a linear gradient instead (angle in degrees, CSS) */
  gradient: backgroundSchema.shape.gradient,
  stroke: color.optional(),
  /** outline / line width, px of the 1280px slide */
  strokeW: z.number().min(0).max(50).optional(),
  dash: z.enum(DASHES).optional(),
  /** "line": the line runs corner to corner of its box (flipH / flipV choose the corners) */
  headStart: z.enum(ARROW_HEADS).optional(),
  headEnd: z.enum(ARROW_HEADS).optional(),
  table: tableSchema.optional(),
  /** "graph": axes and function curves, drawn from their formulas (graph.ts) */
  graph: graphSchema.optional(),
  /** "video": a YouTube film, "geogebra": a GeoGebra activity (only their ids, see embeds.ts) */
  video: videoSchema.optional(),
  geogebra: geogebraSchema.optional(),
  /** "vartable": bảng biến thiên / bảng xét dấu */
  vartable: varTableSchema.optional(),
  /** "trig": the unit circle with an angle to drag */
  trig: trigSchema.optional(),
  /** text: a worked solution, its lines lined up at their = or ⇔ sign */
  aligned: z.boolean().optional(),
  /** font of the whole element (runs of rich text may have their own) */
  font: z.string().max(60).optional(),
  valign: z.enum(["top", "middle", "bottom"]).optional(),
  /** 0–1, for a whole element */
  opacity: z.number().min(0).max(1).optional(),
  /** an image's cropped edges, percent of the picture cut from each side */
  crop: z
    .object({
      l: z.number().min(0).max(99),
      t: z.number().min(0).max(99),
      r: z.number().min(0).max(99),
      b: z.number().min(0).max(99),
    })
    .optional(),
});
const slideSchema = z.object({
  id: z.string().min(1),
  layout: z.string().min(1).default("title-content"),
  elements: z.array(elementSchema).max(MAX_ELEMENTS_PER_SLIDE),
  /** Element ids in the order they appear on Enter; always lists exactly the slide's elements. */
  order: z.array(z.string()).default([]),
  /** "Chế độ bài tập": the slide is handed out to teams or individuals (see game.ts). */
  game: slideGameSchema.optional(),
  /** background colour, gradient or picture (white when absent) */
  bg: backgroundSchema.optional(),
  /** the teacher's own notes: shown on the teacher's screen only, never sent to students */
  notes: z.string().max(MAX_TEXT_LENGTH).optional(),
});
const activitySchema = z.object({
  id: z.string().min(1),
  title: z.string().max(150),
  slides: z.array(slideSchema).max(MAX_SLIDES_PER_ACTIVITY),
});
/** "Bộ màu" of the lesson, kept so new slides get it too (theme.ts). */
const themeSchema = z.object({
  id: z.string().max(40),
  bg: backgroundSchema.optional(),
  title: color,
  text: color,
  font: z.string().max(60).optional(),
});
export type SlideTheme = z.infer<typeof themeSchema>;
/** How far a class has got in the lesson. */
const taughtSchema = z.object({
  classId: z.string().max(60),
  name: z.string().max(60),
  slideId: z.string().max(80),
  /** slide number when it was written down */
  n: z.number().int().min(1).max(100_000),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type Taught = z.infer<typeof taughtSchema>;
export const slideContentSchema = z.object({
  kind: z.literal("slides"),
  version: z.literal(SLIDE_CONTENT_VERSION),
  activities: z.array(activitySchema).max(MAX_ACTIVITIES),
  theme: themeSchema.optional(),
  /** "Thư mục" the lesson is filed under */
  folder: z.string().max(100).optional(),
  taught: z.array(taughtSchema).max(60).optional(),
});

export type SlideElement = z.infer<typeof elementSchema>;
export type Slide = z.infer<typeof slideSchema>;
export type Activity = z.infer<typeof activitySchema>;
export type SlideContent = z.infer<typeof slideContentSchema>;

export type IdFactory = () => string;
export const randomId: IdFactory = () => crypto.randomUUID();

/** Version 1 (phase 1–2): elements had no boxes; kept only so lessons saved then still open. */
export const slideContentV1Schema = z.object({
  kind: z.literal("slides"),
  version: z.literal(1),
  activities: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().max(150),
        slides: z
          .array(
            z.object({
              id: z.string().min(1),
              layout: z.string().min(1).default("title-content"),
              elements: z
                .array(
                  z.object({
                    id: z.string().min(1),
                    type: z.enum(["title", "text"]),
                    text: z.string().max(MAX_TEXT_LENGTH),
                  }),
                )
                .max(MAX_ELEMENTS_PER_SLIDE),
            }),
          )
          .max(MAX_SLIDES_PER_ACTIVITY),
      }),
    )
    .max(MAX_ACTIVITIES),
});
