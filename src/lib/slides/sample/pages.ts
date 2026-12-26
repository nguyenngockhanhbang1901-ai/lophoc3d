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

export function welcome(look: Look): Part[] {
  return [
    ...board(look, look.tones.know, { x: 11, y: 11, w: 74, h: 78 }),
    big("CHÀO MỪNG CÁC EM\nĐẾN VỚI TIẾT HỌC HÔM NAY!", { x: 14, y: 27, w: 56, h: 48 }, 54, {
      color: look.title,
    }),
    picture("teacher", 67, 43, 32),
    picture("protractor", 4, 4, 13, -14),
    picture("clip", 44, 1, 9, 12),
    picture("eraser", 83, 9, 12, 8),
    picture("book", 4, 71, 14, -8),
  ];
}
export function cover(
  look: Look,
  topic: ArtName,
  name: string,
  chapter: string,
  about: string,
  measure: Measure,
): Part[] {
  // "Bài 12: …": the number in a badge, the name large
  const [, n = "", title = name] = name.match(/^(Bài \d+): (.*)$/) ?? [];
  const box = { x: 13, y: 36, w: 50, h: 34 };
  const upper = title.toLocaleUpperCase("vi");
  return [
    ...board(look, look.tones.example, { x: 9, y: 9, w: 82, h: 82 }),
    words(chapter, { x: 13, y: 20, w: 50.5, h: 14 }, 27, {
      align: "left",
      bold: true,
      color: look.dark ? look.title : look.tones.work,
    }),
    big(upper, box, sizeFor(upper, box, [64, 58, 52, 48, 44, 40, 36, 34], measure), {
      align: "left",
      color: look.title,
    }),
    panel(
      { x: 13.5, y: 72.5, w: 16, h: 9 },
      {
        fill: look.tones.work,
        radius: 50,
        text: n,
        fontSize: 32,
        bold: true,
        color: "#ffffff",
        align: "center",
        valign: "middle",
        font: TITLE_FONT,
      },
    ),
    words(about, { x: 31, y: 72.5, w: 34, h: 9 }, 25, { align: "left", color: look.text }),
    ...(look.dark ? [panel({ x: 64.5, y: 24, w: 25, h: 48 }, { fill: "#ffffff" })] : []),
    picture(topic, 65.5, 27, 23),
    picture("cup", 85, 2, 11),
    picture("ruler", 2, 72, 13, -8),
    picture("lens", 83, 74, 13),
  ];
}
export function contents(
  look: Look,
  sections: string[],
  topic: ArtName[],
  measure: Measure,
): Part[] {
  const tones = [look.tones.know, look.tones.example, look.tones.work, look.tones.apply];
  const { x, y, h } = look.body;
  const each = Math.min(21, (h - 2) / sections.length);
  const top = y + (h - each * sections.length) / 2;
  return [
    ...sections.flatMap((s, i): Part[] => {
      const box = { x: x + 7, y: top + i * each + 1, w: 54, h: each - 2.5 };
      const tone = tones[i % tones.length]!;
      const size = sizeFor(s, { w: box.w - 7, h: box.h }, [34, 30, 27, 24, 22], measure);
      return [
        panel(box, { fill: "#ffffff", stroke: tone, strokeW: 3, radius: 25, anim: "enter" }),
        words(s, { ...box, x: box.x + 5, w: box.w - 6 }, size, {
          align: "left",
          bold: true,
          color: "#1f2937",
          anim: "with",
        }),
        {
          ...badge(`${i + 1}`, box.x - 4.4, box.y + box.h / 2 - 7.1, 8, tone),
          anim: "with",
        },
      ];
    }),
    picture(topic[0]!, 72.5, 29, 21),
    picture(topic[1] ?? "sparks", 76, 71, 12),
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
  const box = { x: 36, y: 33, w: 48, h: 30 };
  const upper = title.toLocaleUpperCase("vi");
  return [
    panel({ x: 13, y: 24, w: 76, h: 54 }, { fill: tone, radius: 12 }),
    sheet(look, { x: 11, y: 21, w: 76, h: 54 }, { strokeW: 4, stroke: tone, radius: 12 }),
    badge(n, 14.5, 33, 17, tone),
    big(upper, box, sizeFor(upper, box, [60, 54, 48, 44, 40, 36, 32], measure), {
      align: "left",
      color: look.title,
    }),
    panel({ x: 36.8, y: 65.5, w: 24, h: 1.4 }, { fill: tone, radius: 50 }),
    ...(look.dark ? [panel({ x: 78.5, y: 2.5, w: 18, h: 32 }, { fill: "#ffffff" })] : []),
    picture(topic, 79, 3, 17),
    picture("pencil", 4, 66, 13),
    picture("sparks", 80, 66, 12),
  ];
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
  return [
    ...board(look, look.tones.end, { x: 12, y: 11, w: 76, h: 78 }),
    big("CẢM ƠN CÁC EM\nĐÃ CHÚ Ý LẮNG NGHE!", { x: 18, y: 25, w: 64, h: 34 }, 60, {
      color: look.title,
    }),
    picture("team", 38, 52.5, 18.5),
    picture("plane", 3, 6, 14),
    picture("clip", 46, 1, 9, 12),
    picture("bag", 84, 62, 13),
    picture("book", 4, 71, 14, -8),
  ];
}
