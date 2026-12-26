// How the sample lessons look: six designs, each with its own ground, frame and colours. "Góc học
// tập" follows the teacher's own Bài 12 (dotted ground, a sheet with a coloured top, school things).
import type { SlideBackground, SlideElement } from "../types";
import { art, svgAddress, type ArtName } from "./art";

export type Part = Omit<SlideElement, "id">;
/** What a slide is for: its colour and its little pictures follow from it. */
export type Kind = "start" | "know" | "example" | "work" | "race" | "apply" | "end";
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
  /** "sheet": a paper with a coloured top; "open": straight on the ground */
  frame: "sheet" | "open";
  sheet: string;
  edge: string;
  tones: Record<Kind, string>;
  /** where the lesson itself goes */
  body: Box;
  /** heading of an open slide */
  head: { x: number; y: number };
  dark?: boolean;
  /** an open slide with a sheet under the lesson only */
  card?: Box;
}
export const TITLE_FONT = "Baloo 2";

const ground = (color: string, inside: string): SlideBackground => ({
  color,
  image: svgAddress(
    `<svg xmlns='http://www.w3.org/2000/svg' width='1280' height='720' viewBox='0 0 1280 720' preserveAspectRatio='xMidYMid slice'><rect width='1280' height='720' fill='${color}'/>${inside}</svg>`,
  ),
});
const dots = (color: string, gap: number, r: number) =>
  `<pattern id='d' width='${gap}' height='${gap}' patternUnits='userSpaceOnUse'><circle cx='${gap / 2}' cy='${gap / 2}' r='${r}' fill='${color}'/></pattern><rect width='1280' height='720' fill='url(#d)'/>`;
const stars = [
  [60, 90, 3],
  [190, 30, 2],
  [330, 60, 3],
  [520, 22, 2],
  [700, 44, 3],
  [860, 18, 2],
  [1010, 50, 3],
  [1240, 200, 3],
  [1262, 420, 2],
  [30, 300, 2],
  [18, 520, 3],
  [90, 690, 2],
  [400, 702, 3],
  [640, 706, 2],
  [900, 698, 3],
  [1100, 706, 2],
  [1250, 640, 3],
]
  .map(([x, y, r]) => `<circle cx='${x}' cy='${y}' r='${r}' fill='#fff' fill-opacity='.8'/>`)
  .join("");

const SHEET: Box = { x: 5, y: 18.6, w: 90, h: 75.2 };
export const LOOKS: Look[] = [
  {
    id: "goc-hoc-tap",
    name: "Góc học tập",
    bg: ground("#a5def4", dots("#7cc4e2", 22, 4)),
    title: "#1f3a5f",
    text: "#1c1917",
    frame: "sheet",
    sheet: "#fffaea",
    edge: "#6b4f3a",
    tones: {
      start: "#d9622b",
      know: "#2474a8",
      example: "#3e7f4f",
      work: "#b5472f",
      race: "#a92f52",
      apply: "#6b4aa0",
      end: "#7a5a43",
    },
    body: SHEET,
    head: { x: 5, y: 4.6 },
  },
  {
    id: "hinh-khoi",
    name: "Hình khối",
    bg: ground(
      "#fbf6ea",
      "<path d='M1280 0V150A150 150 0 0 1 1130 0Z' fill='#f4a259'/><path d='M0 720V560A160 160 0 0 1 160 720Z' fill='#5fb0a5'/><circle cx='1262' cy='690' r='74' fill='#f3c0c8'/><path d='M1100 720V690H1190V720ZM1100 676V662H1190V676Z' fill='#bc4b51'/><path d='M0 0H26V230H0Z' fill='#2f6690'/><circle cx='13' cy='258' r='13' fill='#f2c14e'/>",
    ),
    title: "#1f3a5f",
    text: "#1f2328",
    frame: "open",
    sheet: "#ffffff",
    edge: "#2f6690",
    tones: {
      start: "#c8553d",
      know: "#2f6690",
      example: "#2d7a6f",
      work: "#b3541e",
      race: "#a8324a",
      apply: "#6a4c93",
      end: "#1f3a5f",
    },
    body: { x: 5.5, y: 20.5, w: 89, h: 73.5 },
    card: { x: 3.2, y: 17.6, w: 93.6, h: 79.4 },
    head: { x: 5, y: 5 },
  },
  {
    id: "bang-xanh",
    name: "Bảng phấn",
    bg: ground(
      "#255747",
      "<g fill='none' stroke='#fff' stroke-opacity='.1' stroke-width='3' stroke-linecap='round'><path d='M1130 560L1236 672H1040ZM1130 560V672M60 610Q100 540 140 610T220 610'/><circle cx='1180' cy='180' r='46'/><path d='M1180 134V226M1134 180H1226'/></g><path d='M0 0H1280V720H0ZM18 18V702H1262V18Z' fill='#a8743f' fill-rule='evenodd'/><path d='M18 18H1262V702H18Z' fill='none' stroke='#7b5229' stroke-width='4'/><rect x='980' y='697' width='70' height='11' rx='4' fill='#fff'/><rect x='1064' y='697' width='46' height='11' rx='4' fill='#ffd166'/><rect x='1124' y='694' width='84' height='15' rx='4' fill='#4a6fa5'/>",
    ),
    title: "#ffe08a",
    text: "#f8fafc",
    frame: "open",
    sheet: "#1d4a3b",
    edge: "#e7c793",
    tones: {
      start: "#c2571a",
      know: "#2b6cb0",
      example: "#2f855a",
      work: "#b7472a",
      race: "#b83258",
      apply: "#7a4fb5",
      end: "#8a5a2b",
    },
    body: { x: 5, y: 20, w: 90, h: 73 },
    head: { x: 5, y: 5.5 },
    dark: true,
  },
  {
    id: "vo-o-li",
    name: "Vở ô li",
    bg: ground(
      "#fffdf6",
      `<pattern id='o' width='32' height='32' patternUnits='userSpaceOnUse'><path d='M32 0H0V32' fill='none' stroke='#cfe3f1' stroke-width='1.5'/></pattern><rect width='1280' height='720' fill='url(#o)'/><path d='M84 0V720' stroke='#f2a3a3' stroke-width='3'/>${[
        40, 120, 200, 280, 360, 440, 520, 600, 680,
      ]
        .map(
          (y) =>
            `<circle cx='44' cy='${y}' r='11' fill='#d5dde4'/><path d='M44 ${y}C-30 ${y - 34} -30 ${y + 6} 20 ${y + 4}' fill='none' stroke='#7d8b99' stroke-width='6' stroke-linecap='round'/>`,
        )
        .join("")}`,
    ),
    title: "#243b6b",
    text: "#1f2937",
    frame: "open",
    sheet: "#ffffff",
    edge: "#8fb3d9",
    tones: {
      start: "#c2571a",
      know: "#2b5ea7",
      example: "#2c7a51",
      work: "#b7472a",
      race: "#ad2f56",
      apply: "#6d4bb0",
      end: "#4a5568",
    },
    body: { x: 8.5, y: 19.5, w: 87.5, h: 75 },
    head: { x: 8, y: 5 },
  },
  {
    id: "dem-sao",
    name: "Bầu trời đêm",
    bg: ground(
      "#26305e",
      `${stars}<circle cx='1190' cy='70' r='92' fill='#f2b36b'/><circle cx='1160' cy='44' r='15' fill='#d99550'/><circle cx='1222' cy='104' r='21' fill='#d99550'/><ellipse cx='40' cy='664' rx='92' ry='88' fill='#7c6cc4'/><path d='M-90 700Q40 600 170 628' fill='none' stroke='#c9bff2' stroke-width='12'/>`,
    ),
    title: "#2b2f66",
    text: "#1e2233",
    frame: "sheet",
    sheet: "#fcfbff",
    edge: "#8d83d8",
    tones: {
      start: "#c25a2c",
      know: "#4a4fae",
      example: "#23756f",
      work: "#b4483a",
      race: "#a5316a",
      apply: "#7a3fa8",
      end: "#39407c",
    },
    body: SHEET,
    head: { x: 5, y: 4.6 },
  },
  {
    id: "doi-xanh",
    name: "Đồi xanh",
    bg: ground(
      "#c9ecf5",
      "<circle cx='1180' cy='84' r='66' fill='#ffd76a'/><g fill='#fff'><path d='M40 90a34 34 0 0 1 60-20a40 40 0 0 1 74 14a26 26 0 0 1 4 50H52a24 24 0 0 1-12-44Z'/><path d='M820 40a26 26 0 0 1 46-14a30 30 0 0 1 56 10a20 20 0 0 1 2 38H830a18 18 0 0 1-10-34Z'/></g><path d='M0 560Q240 430 520 560T1280 500V720H0Z' fill='#9ed3a0'/><path d='M0 650Q300 540 700 650T1280 610V720H0Z' fill='#6fb57a'/>",
    ),
    title: "#1d4d3a",
    text: "#1c2321",
    frame: "sheet",
    sheet: "#fffef8",
    edge: "#4f9d69",
    tones: {
      start: "#c65f22",
      know: "#20758c",
      example: "#3b7d3f",
      work: "#b34a30",
      race: "#a93355",
      apply: "#6e4fa3",
      end: "#2f6b50",
    },
    body: SHEET,
    head: { x: 5, y: 4.6 },
  },
];

/** The design and the topic pictures of every chapter; neighbours never look the same. */
const CHAPTERS: Record<string, [look: string, ...topic: ArtName[]]> = {
  "10-1": ["vo-o-li", "venn", "ask"],
  "10-2": ["hinh-khoi", "region", "scale"],
  "10-3": ["doi-xanh", "hill", "protractor"],
  "10-4": ["goc-hoc-tap", "arrows", "plane"],
  "10-5": ["dem-sao", "bars", "scale"],
  "10-6": ["bang-xanh", "parabola", "axes"],
  "10-7": ["vo-o-li", "axes", "ruler"],
  "10-8": ["hinh-khoi", "lock", "tree"],
  "10-9": ["doi-xanh", "dice", "tree"],
  "11-1": ["doi-xanh", "wheel", "protractor"],
  "11-2": ["hinh-khoi", "stairs", "calc"],
  "11-3": ["vo-o-li", "bars", "scale"],
  "11-4": ["goc-hoc-tap", "cube", "room"],
  "11-5": ["dem-sao", "near", "target"],
  "11-6": ["doi-xanh", "plant", "calc"],
  "11-7": ["bang-xanh", "tower", "room"],
  "11-8": ["hinh-khoi", "dice", "venn"],
  "11-9": ["vo-o-li", "slope", "rocket"],
  "12-1": ["goc-hoc-tap", "peak", "slope"],
  "12-2": ["dem-sao", "space", "arrows"],
  "12-3": ["doi-xanh", "bars", "scale"],
  "12-4": ["bang-xanh", "area", "slope"],
  "12-5": ["hinh-khoi", "sphere", "space"],
  "12-6": ["vo-o-li", "tree", "dice"],
};
export const lookOf = (chapter: string): Look =>
  LOOKS.find((l) => l.id === CHAPTERS[chapter]?.[0]) ?? LOOKS[0]!;
export const topicOf = (chapter: string): ArtName[] =>
  (CHAPTERS[chapter]?.slice(1) as ArtName[] | undefined) ?? ["ruler", "compasses"];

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
