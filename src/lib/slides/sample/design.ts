// How the sample lessons look. Every lesson has a design of its own: a ground (grounds.ts) in a set
// of colours, a way to set the heading, and one of several arrangements of the slides around it.
// "Góc học tập" follows the teacher's own Bài 12 (dotted ground, a sheet with a coloured top).
import type { SlideBackground, SlideElement } from "../types";
import { art, svgAddress, type ArtName } from "./art";
import { GROUNDS, type Frame, type Ground, type Paint } from "./grounds";

export type Part = Omit<SlideElement, "id">;
/** What a slide is for: its colour and its little pictures follow from it. */
export type Kind = "start" | "act" | "know" | "example" | "work" | "race" | "apply" | "end";
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Look {
  id: string;
  name: string;
  bg: SlideBackground;
  /** colours of the words that lie on the ground or on the sheet */
  title: string;
  text: string;
  frame: Frame;
  sheet: string;
  edge: string;
  tones: Record<Kind, string>;
  /** where the lesson itself goes */
  body: Box;
  dark?: boolean;
  /** which arrangement of the greeting, name, contents, sections */
  turn: number;
}
export const TITLE_FONT = "Baloo 2";

const PAINTS: (Paint & { id: string; know: string; act: string; sheet: string })[] = [
  {
    id: "bien",
    a: "#dff1fa",
    b: "#a5def4",
    c: "#63b3da",
    d: "#ffcf5c",
    ink: "#1f4468",
    know: "#1f6f9f",
    act: "#0f766e",
    sheet: "#fffaea",
  },
  {
    id: "la",
    a: "#e4f3dc",
    b: "#b2dca6",
    c: "#6fb57a",
    d: "#ffd76a",
    ink: "#1f5140",
    know: "#2f7a48",
    act: "#1f7285",
    sheet: "#fffef6",
  },
  {
    id: "cam",
    a: "#ffeedd",
    b: "#ffcfa3",
    c: "#f19a55",
    d: "#ef6f6c",
    ink: "#6b3216",
    know: "#b4531c",
    act: "#1f6f7a",
    sheet: "#fffdf8",
  },
  {
    id: "tim",
    a: "#efe8fb",
    b: "#cfc0f1",
    c: "#a18bdc",
    d: "#ffc46b",
    ink: "#3b2f73",
    know: "#5b4bb0",
    act: "#a03a72",
    sheet: "#fdfbff",
  },
  {
    id: "hong",
    a: "#fdeaf0",
    b: "#f8bfce",
    c: "#e78aa3",
    d: "#5fb8ae",
    ink: "#6d2444",
    know: "#b03a63",
    act: "#2a7371",
    sheet: "#fffcfd",
  },
  {
    id: "bac-ha",
    a: "#def4ef",
    b: "#a4e0d5",
    c: "#56b9ad",
    d: "#ff9e6d",
    ink: "#12504c",
    know: "#12756d",
    act: "#9a4a86",
    sheet: "#fbfffd",
  },
  {
    id: "nang",
    a: "#fff7d8",
    b: "#ffe394",
    c: "#efb93f",
    d: "#4f9dc4",
    ink: "#54410f",
    know: "#8a6410",
    act: "#2b6a94",
    sheet: "#fffdf5",
  },
  {
    id: "cham",
    a: "#e3e9fa",
    b: "#b4c4f0",
    c: "#7690dc",
    d: "#ff8f7d",
    ink: "#26305e",
    know: "#3f55b0",
    act: "#a3462f",
    sheet: "#fbfcff",
  },
];
const BODY: Record<Frame, Box> = {
  sheet: { x: 5, y: 18.6, w: 90, h: 75.2 },
  open: { x: 5, y: 20, w: 90, h: 73 },
  card: { x: 5.5, y: 20.5, w: 89, h: 73.5 },
  tab: { x: 5.5, y: 20.5, w: 89, h: 73.5 },
  band: { x: 5.5, y: 20.5, w: 89, h: 73.5 },
  clip: { x: 6, y: 20, w: 88, h: 73 },
};
export function lookFrom(ground: Ground, paint: number, turn: number): Look {
  const p = PAINTS[paint % PAINTS.length]!;
  const dark = ground.dark;
  return {
    id: `${ground.id}-${p.id}`,
    name: ground.name,
    bg: {
      color: ground.base(p),
      image: svgAddress(
        `<svg xmlns='http://www.w3.org/2000/svg' width='1280' height='720' viewBox='0 0 1280 720' preserveAspectRatio='xMidYMid slice'><rect width='1280' height='720' fill='${ground.base(p)}'/>${ground.draw(p)}</svg>`,
      ),
    },
    title: dark ? "#ffe08a" : p.ink,
    text: dark ? "#f8fafc" : "#1f2328",
    frame: ground.frame,
    sheet: dark ? p.ink : p.sheet,
    edge: p.c,
    tones: {
      start: "#c2571a",
      act: p.act,
      know: p.know,
      example: "#2c7a51",
      work: "#b7472a",
      race: "#a92f52",
      apply: "#6b4aa0",
      end: "#4b5a78",
    },
    // the spiral of the notebook takes the left edge
    body: ground.id === "vo-o-li" ? { x: 8.5, y: 20, w: 87.5, h: 74 } : BODY[ground.frame],
    turn,
    ...(dark ? { dark } : {}),
  };
}
/** To choose by hand in the dialog. */
export const LOOKS: Look[] = GROUNDS.map((g, i) => lookFrom(g, i, i));

const PICTURES: Record<string, [ArtName, ArtName][]> = {
  "10-1": [
    ["ask", "book"],
    ["venn", "lens"],
  ],
  "10-2": [
    ["region", "scale"],
    ["region", "target"],
  ],
  "10-3": [
    ["protractor", "calc"],
    ["hill", "ruler"],
  ],
  "10-4": [
    ["arrows", "plane"],
    ["arrows", "flag"],
    ["arrows", "stairs"],
    ["axes", "plane"],
    ["arrows", "protractor"],
  ],
  "10-5": [
    ["lens", "ruler"],
    ["bars", "scale"],
    ["bars", "target"],
  ],
  "10-6": [
    ["axes", "book"],
    ["parabola", "rocket"],
    ["parabola", "region"],
    ["near", "calc"],
  ],
  "10-7": [
    ["axes", "plane"],
    ["axes", "protractor"],
    ["compasses", "target"],
    ["sphere", "rocket"],
  ],
  "10-8": [
    ["tree", "lock"],
    ["lock", "team"],
    ["calc", "stairs"],
  ],
  "10-9": [
    ["dice", "tree"],
    ["dice", "target"],
  ],
  "11-1": [
    ["wheel", "clock"],
    ["protractor", "calc"],
    ["wheel", "near"],
    ["wheel", "target"],
  ],
  "11-2": [
    ["stairs", "book"],
    ["stairs", "ruler"],
    ["plant", "stairs"],
  ],
  "11-3": [
    ["bars", "lens"],
    ["bars", "scale"],
  ],
  "11-4": [
    ["room", "ruler"],
    ["cube", "arrows"],
    ["cube", "room"],
    ["room", "stairs"],
    ["lens", "cube"],
  ],
  "11-5": [
    ["near", "clock"],
    ["near", "target"],
    ["slope", "near"],
  ],
  "11-6": [
    ["rocket", "calc"],
    ["scale", "calc"],
    ["plant", "slope"],
    ["plant", "scale"],
  ],
  "11-7": [
    ["room", "cube"],
    ["flag", "tower"],
    ["tower", "bulb"],
    ["book", "room"],
    ["ruler", "tower"],
    ["tower", "cube"],
  ],
  "11-8": [
    ["venn", "dice"],
    ["dice", "venn"],
    ["tree", "dice"],
  ],
  "11-9": [
    ["slope", "clock"],
    ["calc", "slope"],
    ["rocket", "slope"],
  ],
  "12-1": [
    ["peak", "flag"],
    ["peak", "target"],
    ["near", "axes"],
    ["peak", "pencil"],
    ["target", "slope"],
  ],
  "12-2": [
    ["arrows", "cube"],
    ["space", "plane"],
    ["space", "calc"],
  ],
  "12-3": [
    ["bars", "clock"],
    ["bars", "scale"],
  ],
  "12-4": [
    ["area", "slope"],
    ["area", "calc"],
    ["area", "cup"],
  ],
  "12-5": [
    ["space", "room"],
    ["space", "plane"],
    ["protractor", "space"],
    ["sphere", "target"],
  ],
  "12-6": [
    ["tree", "dice"],
    ["tree", "lens"],
  ],
};
/**
 * Lesson `at` (0, 1, 2… through the three books): steps through the grounds and the colours at
 * different paces, so no two lessons get the same pair and neighbours share neither.
 */
export function lookAt(at: number): Look {
  // ten further on, so that Bài 12 of Toán 11 gets the teacher's own style
  const k = at + 10;
  const paint = k * 3 + Math.floor(k / GROUNDS.length) + 6;
  return lookFrom(GROUNDS[(k * 7) % GROUNDS.length]!, paint, at + 2);
}
export const topicOf = (chapter: string, nth = 0): [ArtName, ArtName] =>
  PICTURES[chapter]?.[nth] ?? ["ruler", "compasses"];

export const picture = (name: ArtName, x: number, y: number, w: number, rot = 0): Part => ({
  type: "image",
  src: art(name),
  alt: "Hình minh họa",
  text: "",
  x,
  y,
  w,
  h: Math.round(w * (16 / 9) * 100) / 100,
  ...(rot ? { rot } : {}),
  anim: "immediate",
});
export const panel = (box: Box, more: Partial<Part> = {}): Part => ({
  type: "shape",
  shape: "roundRect",
  radius: 6,
  ...box,
  text: "",
  anim: "immediate",
  ...more,
});
/** a rounded sheet the lesson lies on; "giay" lets a "Bộ màu" of the editor colour it */
export const sheet = (look: Look, box: Box, more: Partial<Part> = {}): Part =>
  panel(box, { fill: look.sheet, stroke: look.edge, strokeW: 5, slot: "giay", ...more });
