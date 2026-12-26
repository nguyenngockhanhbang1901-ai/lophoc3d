// The slides around a lesson, in the order of the teacher's own lessons: greeting, name of the
// lesson, contents, a slide in front of every section, homework, thanks.
import type { Measure } from "../fit";
import type { ArtName } from "./art";
import {
  TITLE_FONT,
  panel,
  picture,
  sheet,
  type Box,
  type Kind,
  type Look,
  type Part,
} from "./design";

const words = (text: string, box: Box, size: number, more: Partial<Part> = {}): Part => ({
  type: "text",
  ...box,
  text,
  fontSize: size,
  align: "center",
  valign: "middle",
  anim: "immediate",
  ...more,
});
const big = (text: string, box: Box, size: number, more: Partial<Part> = {}): Part =>
  words(text, box, size, { type: "title", bold: true, font: TITLE_FONT, ...more });
export const badge = (text: string, x: number, y: number, w: number, fill: string): Part => ({
  type: "shape",
  shape: "ellipse",
  x,
  y,
  w,
  h: Math.round(w * (16 / 9) * 100) / 100,
  text,
  fontSize: Math.round(w * 6.4),
  bold: true,
  align: "center",
  valign: "middle",
  color: "#ffffff",
  fill,
  font: TITLE_FONT,
  anim: "immediate",
});
/** the largest size at which the words take no more than `h` percent of the slide */
export function sizeFor(
  text: string,
  box: { w: number; h: number },
  sizes: number[],
  measure: Measure,
  more: Partial<Part> = {},
): number {
  return (
    sizes.find(
      (s) =>
        measure({ ...words(text, { x: 0, y: 0, ...box }, s, { bold: true, ...more }), id: "do" }) <=
        box.h,
    ) ?? sizes.at(-1)!
  );
}

/** a big sheet with a coloured top, as in Bài 12 */
const board = (look: Look, tone: string, box: Box): Part[] => [
  panel({ x: box.x, y: box.y, w: box.w, h: box.h }, { fill: tone, radius: 7 }),
  sheet(look, { x: box.x + 1, y: box.y + 9, w: box.w - 2, h: box.h - 10.8 }, { strokeW: 0 }),
  ...[0, 1, 2].map((i): Part => ({
    ...badge("", box.x + 2.5 + i * 2.6, box.y + 2.8, 1.7, ["#ef6f6c", "#ffd166", "#8cc99a"][i]!),
  })),
];

/** a picture, on a white ground of its own when the slide is dark */
const shown = (look: Look, name: ArtName, x: number, y: number, w: number, rot = 0): Part[] => [
  ...(look.dark
    ? [panel({ x: x - 1, y: y - 1.8, w: w + 2, h: w * (16 / 9) + 3.6 }, { fill: "#ffffff" })]
    : []),
  picture(name, x, y, w, rot),
];
/** words in a bar with rounded ends */
const pill = (text: string, box: Box, size: number, fill: string): Part =>
  panel(box, {
    fill,
    radius: 50,
    text,
    fontSize: size,
    bold: true,
    color: "#ffffff",
    align: "center",
    valign: "middle",
    font: TITLE_FONT,
  });

const HELLO = "CHÀO MỪNG CÁC EM\nĐẾN VỚI TIẾT HỌC HÔM NAY!";
export function welcome(look: Look): Part[] {
  const { know, example, act } = look.tones;
  switch (look.turn % 4) {
    case 0:
      return [
        ...board(look, know, { x: 11, y: 11, w: 74, h: 78 }),
        big(HELLO, { x: 14, y: 27, w: 56, h: 48 }, 54, { color: look.title }),
        picture("teacher", 67, 43, 32),
        picture("protractor", 4, 4, 13, -14),
        picture("clip", 44, 1, 9, 12),
        picture("eraser", 83, 9, 12, 8),
        picture("book", 4, 71, 14, -8),
      ];
    case 1:
      // two pupils hold up a wide sign
      return [
        panel({ x: 9, y: 9, w: 82, h: 46 }, { fill: example, radius: 14 }),
        sheet(look, { x: 11, y: 12.5, w: 78, h: 39 }, { strokeW: 0, radius: 12 }),
        big(HELLO, { x: 13, y: 15, w: 74, h: 34 }, 58, { color: look.title }),
        picture("girl", 14, 52, 27),
        picture("boy", 59, 52, 27),
        picture("sparks", 43.5, 60, 13),
        picture("bulb", 82, 1, 12, 10),
        picture("plane", 5, 2, 12, -8),
      ];
    case 2:
      // the greeting said by a group of pupils
      return [
        {
          ...panel({ x: 34, y: 10, w: 60, h: 48 }),
          shape: "callout",
          fill: look.dark ? look.sheet : "#ffffff",
          slot: "giay",
          stroke: act,
          strokeW: 6,
        },
        big(HELLO, { x: 36, y: 14, w: 56, h: 36 }, 50, { color: look.title }),
        picture("team", 6, 42, 34),
        picture("ruler", 82, 68, 14),
        picture("compasses", 66, 66, 13, 8),
        picture("cup", 50, 68, 12),
      ];
    default:
      // a big round sign with the teacher beside it
      return [
        { ...badge("", 38, -4, 64, know), fontSize: 20 },
        { ...badge("", 40, -0.5, 60, look.sheet), slot: "giay", fontSize: 20 },
        big(HELLO.replace("ĐẾN VỚI ", "ĐẾN VỚI\n"), { x: 45, y: 26, w: 50, h: 52 }, 56, {
          color: look.title,
        }),
        picture("teacher", 4, 32, 38),
        picture("star", 34, 6, 10, -12),
        picture("book", 86, 74, 12, 8),
      ];
  }
}
export function cover(
  look: Look,
  topic: ArtName[],
  name: string,
  chapter: string,
  about: string,
  measure: Measure,
): Part[] {
  // "Bài 12: …": the number in a badge, the name large
  const [, n = "", title = name] = name.match(/^(Bài \d+): (.*)$/) ?? [];
  const upper = title.toLocaleUpperCase("vi");
  const sizes = [64, 58, 52, 48, 44, 40, 36, 32];
  const red = look.dark ? look.title : look.tones.work;
  const pic = topic[0]!;
  // a long chapter name takes smaller words
  const less = chapter.length > 60 ? 4 : 0;
  switch (look.turn % 5) {
    case 0: {
      const box = { x: 13, y: 36, w: 50, h: 34 };
      return [
        ...board(look, look.tones.example, { x: 9, y: 9, w: 82, h: 82 }),
        words(chapter, { x: 13, y: 20, w: 50.5, h: 14 }, 27 - less, {
          align: "left",
          bold: true,
          color: red,
        }),
        big(upper, box, sizeFor(upper, box, sizes, measure), { align: "left", color: look.title }),
        pill(n, { x: 13.5, y: 72.5, w: 16, h: 9 }, 32, look.tones.work),
        words(about, { x: 31, y: 72.5, w: 34, h: 9 }, 25, { align: "left", color: look.text }),
        ...shown(look, pic, 65.5, 27, 23),
        picture("cup", 85, 2, 11),
        picture("ruler", 2, 72, 13, -8),
        picture("lens", 83, 74, 13),
      ];
    }
    case 1: {
      // the left side is one block of colour
      const box = { x: 5, y: 33, w: 48, h: 40 };
      return [
        panel({ x: -2, y: -4, w: 60, h: 108 }, { fill: look.tones.know, radius: 8 }),
        pill(n, { x: 6, y: 8, w: 17, h: 10 }, 34, look.tones.work),
        words(chapter, { x: 5, y: 19, w: 48, h: 14 }, 26 - less, {
          align: "left",
          bold: true,
          color: "#ffffff",
          fill: look.tones.know,
        }),
        big(upper, box, sizeFor(upper, box, sizes, measure), {
          align: "left",
          color: "#ffffff",
          fill: look.tones.know,
        }),
        words(about, { x: 5, y: 80, w: 48, h: 9 }, 25, {
          align: "left",
          color: "#ffffff",
          fill: look.tones.know,
        }),
        { ...badge("", 61, 19, 35, "#ffffff"), fontSize: 20 },
        picture(pic, 66, 28, 25),
        picture(topic[1]!, 88, 74, 11, 8),
        picture("sparks", 60, 6, 9),
      ];
    }
    case 2: {
      // everything in the middle, the picture on top
      const box = { x: 16, y: 52, w: 68, h: 26 };
      return [
        sheet(
          look,
          { x: 11, y: 34, w: 78, h: 58 },
          { stroke: look.tones.act, strokeW: 7, radius: 10 },
        ),
        { ...badge("", 38.5, 4, 23, "#ffffff"), stroke: look.tones.act, strokeW: 7, fontSize: 20 },
        picture(pic, 42, 10, 16),
        words(chapter, { x: 14, y: 45, w: 72, h: 8 }, 25 - less, { bold: true, color: red }),
        big(upper, box, sizeFor(upper, box, sizes.slice(1), measure), { color: look.title }),
        pill(`${n} · ${about}`, { x: 26, y: 80, w: 48, h: 8.6 }, 25, look.tones.act),
        picture("pencil", 5, 24, 13, -10),
        picture("eraser", 82, 24, 13, 10),
        picture("plane", 80, 80, 13),
        picture("compasses", 5, 72, 12, -8),
      ];
    }
    case 3: {
      // a sheet pinned a little askew, the title beside it
      const box = { x: 45, y: 36, w: 47, h: 36 };
      return [
        sheet(look, { x: 41, y: 13, w: 55, h: 76 }, { strokeW: 5, radius: 7 }),
        panel({ x: 6, y: 13, w: 36, h: 68 }, { fill: look.tones.know, radius: 4, rot: -4 }),
        panel({ x: 7.5, y: 16, w: 33, h: 62 }, { fill: "#ffffff", radius: 3, rot: -4 }),
        picture(pic, 11, 24, 26, -4),
        picture("clip", 18, 3, 10),
        words(chapter, { x: 45, y: 19, w: 47, h: 15 }, 26 - less, {
          align: "left",
          bold: true,
          color: red,
        }),
        big(upper, box, sizeFor(upper, box, sizes, measure), { align: "left", color: look.title }),
        pill(n, { x: 45.5, y: 75, w: 15, h: 9 }, 31, look.tones.work),
        words(about, { x: 62, y: 75, w: 31, h: 9 }, 22, { align: "left", color: look.text }),
        picture(topic[1]!, 87, 2, 11, 8),
      ];
    }
    default: {
      // a wide ribbon across the slide
      const box = { x: 9, y: 36, w: 58, h: 28 };
      return [
        sheet(look, { x: 6, y: 9, w: 88, h: 82 }, { strokeW: 6, radius: 8 }),
        words(chapter, { x: 9, y: 16, w: 58, h: 14 }, 28 - less, {
          align: "left",
          bold: true,
          color: red,
        }),
        panel({ x: 0, y: 34, w: 70, h: 32 }, { fill: look.tones.act, radius: 0 }),
        big(upper, box, sizeFor(upper, box, sizes, measure), {
          align: "left",
          color: "#ffffff",
          fill: look.tones.act,
        }),
        pill(n, { x: 9.5, y: 73, w: 16, h: 9.4 }, 32, look.tones.work),
        words(about, { x: 27, y: 73, w: 38, h: 9 }, 25, { align: "left", color: look.text }),
        ...shown(look, pic, 72, 30, 20),
        picture(topic[1]!, 84, 2, 12, 8),
        picture("cup", 85, 74, 11),
      ];
    }
  }
}
export function contents(
  look: Look,
  sections: string[],
  topic: ArtName[],
  measure: Measure,
): Part[] {
  const tones = [
    look.tones.know,
    look.tones.example,
    look.tones.work,
    look.tones.apply,
    look.tones.act,
  ];
  const { x, y, w, h } = look.body;
  if (look.turn % 2 && sections.length < 5) {
    // cards side by side
    const n = sections.length;
    const gap = 3;
    const cw = Math.min(30, (w - gap * (n - 1)) / n);
    const x0 = x + (w - cw * n - gap * (n - 1)) / 2;
    const box = { w: cw - 3, h: 24 };
    const size = Math.min(...sections.map((s) => sizeFor(s, box, [32, 29, 26, 23, 20], measure)));
    const arts: ArtName[] = [topic[0]!, topic[1] ?? "lens", "compasses", "calc"];
    return sections.flatMap((s, i): Part[] => {
      const cx = x0 + i * (cw + gap);
      const tone = tones[i % 5]!;
      const aw = Math.min(13, cw - 5);
      return [
        panel(
          { x: cx, y: y + 9, w: cw, h: 58 },
          { fill: "#ffffff", stroke: tone, strokeW: 4, anim: "enter" },
        ),
        { ...badge(`${i + 1}`, cx + cw / 2 - 4, y + 2, 8, tone), anim: "with" },
        { ...picture(arts[i % 4]!, cx + (cw - aw) / 2, y + 17.5, aw), anim: "with" },
        words(s, { x: cx + 1.5, y: y + 41, ...box }, size, {
          bold: true,
          color: "#1f2937",
          anim: "with",
        }),
      ];
    });
  }
  const each = Math.min(21, (h - 2) / sections.length);
  const top = y + (h - each * sections.length) / 2;
  return [
    ...sections.flatMap((s, i): Part[] => {
      const box = { x: x + 7, y: top + i * each + 1, w: 54, h: each - 2.5 };
      const tone = tones[i % 5]!;
      const size = sizeFor(s, { w: box.w - 7, h: box.h }, [34, 30, 27, 24, 22], measure);
      return [
        panel(box, { fill: "#ffffff", stroke: tone, strokeW: 3, radius: 25, anim: "enter" }),
        words(s, { ...box, x: box.x + 5, w: box.w - 6 }, size, {
          align: "left",
          bold: true,
          color: "#1f2937",
          anim: "with",
        }),
        { ...badge(`${i + 1}`, box.x - 4.4, box.y + box.h / 2 - 7.1, 8, tone), anim: "with" },
      ];
    }),
    ...shown(look, topic[0]!, 72.5, 27, 20),
    ...shown(look, topic[1] ?? "sparks", 77, 72, 11),
  ];
}
export function section(
  look: Look,
  n: string,
  title: string,
  topic: ArtName,
  kind: Kind,
  measure: Measure,
): Part[] {
  const tone = look.tones[kind];
  const upper = title.toLocaleUpperCase("vi");
  const sizes = [60, 54, 48, 44, 40, 36, 32];
  switch (look.turn % 4) {
    case 0: {
      const box = { x: 36, y: 33, w: 48, h: 30 };
      return [
        panel({ x: 13, y: 24, w: 76, h: 54 }, { fill: tone, radius: 12 }),
        sheet(look, { x: 11, y: 21, w: 76, h: 54 }, { strokeW: 4, stroke: tone, radius: 12 }),
        badge(n, 14.5, 33, 17, tone),
        big(upper, box, sizeFor(upper, box, sizes, measure), { align: "left", color: look.title }),
        panel({ x: 36.8, y: 65.5, w: 24, h: 1.4 }, { fill: tone, radius: 50 }),
        ...shown(look, topic, 79, 3, 17),
        picture("pencil", 4, 66, 13),
        picture("sparks", 80, 66, 12),
      ];
    }
    case 1: {
      // a full block of colour with the number very large
      const box = { x: 34, y: 34, w: 40, h: 34 };
      return [
        panel({ x: 5, y: 12, w: 90, h: 76 }, { fill: tone, radius: 9 }),
        big(n, { x: 8, y: 20, w: 24, h: 60 }, 230, { color: "#ffffff", fill: tone }),
        panel({ x: 31.5, y: 26, w: 0.6, h: 48 }, { fill: "#ffffff", radius: 50 }),
        big(upper, box, sizeFor(upper, box, sizes.slice(1), measure), {
          align: "left",
          color: "#ffffff",
          fill: tone,
        }),
        { ...badge("", 74, 30, 19, "#ffffff"), fontSize: 20 },
        picture(topic, 77, 35, 13),
        picture("sparks", 86, 6, 11),
      ];
    }
    case 2: {
      // in the middle, the number on top
      const box = { x: 20, y: 44, w: 60, h: 28 };
      return [
        sheet(look, { x: 15, y: 28, w: 70, h: 52 }, { strokeW: 6, stroke: tone, radius: 10 }),
        badge(n, 42, 12, 16, tone),
        big(upper, box, sizeFor(upper, box, sizes, measure), { color: look.title }),
        ...shown(look, topic, 4.5, 50, 17),
        picture("lens", 80, 62, 14),
      ];
    }
    default: {
      // the picture in a round window, the title on a ribbon
      const box = { x: 41, y: 38, w: 50, h: 24 };
      return [
        panel({ x: 26, y: 35, w: 74, h: 30 }, { fill: tone, radius: 0 }),
        { ...badge("", 7, 18, 34, "#ffffff"), stroke: tone, strokeW: 9, fontSize: 20 },
        picture(topic, 13.5, 30, 21),
        badge(n, 32, 10, 12, look.tones.start),
        big(upper, box, sizeFor(upper, box, sizes.slice(1), measure), {
          align: "left",
          color: "#ffffff",
          fill: tone,
        }),
        picture("ruler", 82, 72, 13),
      ];
    }
  }
}
export function homework(look: Look, tasks: string[], y: number, measure: Measure): Part[] {
  const arts: ArtName[] = ["book", "pencil", "bag"];
  const tones = [look.tones.know, look.tones.example, look.tones.work];
  const n = tasks.length;
  const gap = 2.5;
  const w = Math.min(34, (look.body.w - gap * (n - 1)) / n);
  const x0 = look.body.x + (look.body.w - w * n - gap * (n - 1)) / 2;
  const text = { w: w - 3, h: 34 };
  const size = Math.min(...tasks.map((t) => sizeFor(t, text, [30, 27, 24, 22, 20], measure)));
  return tasks.flatMap((t, i): Part[] => {
    const x = x0 + i * (w + gap);
    const tone = tones[i % 3]!;
    return [
      panel(
        { x, y: y + 13, w, h: 53 },
        { fill: "#ffffff", stroke: tone, strokeW: 4, anim: "enter" },
      ),
      picture(arts[i % 3]!, x + w / 2 - 6.5, y + 1, 13),
      words(t, { x: x + 1.5, y: y + 27, ...text }, size, { color: "#1f2937", anim: "with" }),
      panel(
        { x: x + w / 2 - 5, y: y + 62, w: 10, h: 1.4 },
        { fill: tone, radius: 50, anim: "with" },
      ),
    ].map((p) => (p.type === "image" ? { ...p, anim: "with" as const } : p));
  });
}
export function thanks(look: Look): Part[] {
  const bye = "CẢM ƠN CÁC EM\nĐÃ CHÚ Ý LẮNG NGHE!";
  switch (look.turn % 3) {
    case 0:
      return [
        ...board(look, look.tones.end, { x: 12, y: 11, w: 76, h: 78 }),
        big(bye, { x: 18, y: 25, w: 64, h: 34 }, 60, { color: look.title }),
        picture("team", 38, 52.5, 18.5),
        picture("plane", 3, 6, 14),
        picture("clip", 46, 1, 9, 12),
        picture("bag", 84, 62, 13),
        picture("book", 4, 71, 14, -8),
      ];
    case 1:
      return [
        panel({ x: 8, y: 14, w: 84, h: 44 }, { fill: look.tones.know, radius: 14 }),
        big(bye, { x: 12, y: 18, w: 76, h: 36 }, 64, { color: "#ffffff", fill: look.tones.know }),
        picture("girl", 12, 54, 26),
        picture("teacher", 37, 54, 26),
        picture("boy", 62, 54, 26),
        picture("star", 86, 4, 11, 12),
        picture("star", 3, 6, 9, -12),
      ];
    default:
      return [
        sheet(
          look,
          { x: 7, y: 16, w: 86, h: 66 },
          { stroke: look.tones.act, strokeW: 7, radius: 12 },
        ),
        big(bye, { x: 34, y: 24, w: 56, h: 50 }, 56, { color: look.title }),
        picture("star", 9, 24, 24),
        picture("rocket", 82, 3, 13),
        picture("bag", 82, 68, 13),
        picture("pencil", 4, 68, 12),
      ];
  }
}
