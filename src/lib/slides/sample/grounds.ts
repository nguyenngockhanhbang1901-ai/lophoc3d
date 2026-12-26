// The grounds of the sample lessons: each is drawn in the colours it is given, so one ground can
// serve several lessons without them looking alike. Drawn for this site.
export interface Paint {
  /** light, middle and strong colour of the ground, a second bright colour, and a dark one */
  a: string;
  b: string;
  c: string;
  d: string;
  ink: string;
}
export type Frame = "sheet" | "open" | "card" | "tab" | "band" | "clip";
export interface Ground {
  id: string;
  name: string;
  frame: Frame;
  /** light words on a dark ground */
  dark?: boolean;
  /** colour under the drawing */
  base: (p: Paint) => string;
  draw: (p: Paint) => string;
}
const all = (fill: string) => `<rect width='1280' height='720' fill='${fill}'/>`;
/** a small tile repeated over the whole slide */
const tile = (w: number, h: number, inside: string, more = "") =>
  `<pattern id='t' width='${w}' height='${h}' patternUnits='userSpaceOnUse'${more}>${inside}</pattern>${all("url(#t)")}`;
const at = (x: number, y: number, inside: string, s = 1, r = 0) =>
  `<g transform='translate(${x} ${y}) scale(${s}) rotate(${r})'>${inside}</g>`;
const dot = (x: number, y: number, r: number, f: string, o = 1) =>
  `<circle cx='${x}' cy='${y}' r='${r}' fill='${f}'${o < 1 ? ` fill-opacity='${o}'` : ""}/>`;
const path = (d: string, f: string, more = "") => `<path d='${d}' fill='${f}'${more}/>`;
const line = (d: string, c: string, w: number, more = "") =>
  `<path d='${d}' fill='none' stroke='${c}' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'${more}/>`;
const cloud = (x: number, y: number, s: number, f: string) =>
  at(x, y, path("M0 60a30 30 0 0 1 22-50a44 44 0 0 1 84-6a34 34 0 0 1 24 56Z", f), s);
const pine = (x: number, y: number, s: number, f: string, trunk: string) =>
  at(
    x,
    y,
    `${path("M-9 0H9V-34H-9Z", trunk)}${path("M0-190L46-110H22L58-60H26L66-20H-66L-26-60H-58L-22-110H-46Z", f)}`,
    s,
  );
const leaf = (x: number, y: number, s: number, r: number, f: string, vein: string) =>
  at(
    x,
    y,
    `${path("M0 0C-46-40-40-110 0-150C40-110 46-40 0 0Z", f)}${line("M0 14V-120M0-40L20-66M0-40L-20-66M0-74L15-94M0-74L-15-94", vein, 4)}`,
    s,
    r,
  );

export const GROUNDS: Ground[] = [
  {
    id: "goc-hoc-tap",
    name: "Góc học tập",
    frame: "sheet",
    base: (p) => p.b,
    draw: (p) => tile(22, 22, dot(11, 11, 4, p.c, 0.65)),
  },
  {
    id: "hinh-khoi",
    name: "Hình khối",
    frame: "card",
    base: (p) => p.a,
    draw: (p) =>
      `${path("M1280 0V150A150 150 0 0 1 1130 0Z", p.d)}${path("M0 720V560A160 160 0 0 1 160 720Z", p.c)}${dot(1262, 690, 74, p.b)}${path("M1100 720V690H1190V720ZM1100 676V662H1190V676Z", p.ink)}${path("M0 0H26V230H0Z", p.ink)}${dot(13, 258, 13, p.d)}`,
  },
  {
    id: "bang-phan",
    name: "Bảng phấn",
    frame: "open",
    dark: true,
    base: (p) => p.ink,
    draw: () =>
      `<g fill='none' stroke='#fff' stroke-opacity='.1' stroke-width='3' stroke-linecap='round'><path d='M1130 560L1236 672H1040ZM1130 560V672M60 610Q100 540 140 610T220 610'/><circle cx='1180' cy='180' r='46'/><path d='M1180 134V226M1134 180H1226'/></g><path d='M0 0H1280V720H0ZM18 18V702H1262V18Z' fill='#a8743f' fill-rule='evenodd'/><path d='M18 18H1262V702H18Z' fill='none' stroke='#7b5229' stroke-width='4'/><rect x='980' y='697' width='70' height='11' rx='4' fill='#fff'/><rect x='1064' y='697' width='46' height='11' rx='4' fill='#ffd166'/><rect x='1124' y='694' width='84' height='15' rx='4' fill='#4a6fa5'/>`,
  },
  {
    id: "vo-o-li",
    name: "Vở ô li",
    frame: "open",
    base: () => "#fffdf6",
    draw: (p) =>
      `${tile(32, 32, line("M32 0H0V32", p.b, 1.4))}${line("M84 0V720", p.d, 3)}${[
        40, 120, 200, 280, 360, 440, 520, 600, 680,
      ]
        .map(
          (y) =>
            `${dot(44, y, 11, p.b)}${line(`M44 ${y}C-30 ${y - 34} -30 ${y + 6} 20 ${y + 4}`, p.ink, 5)}`,
        )
        .join("")}`,
  },
  {
    id: "bau-troi-dem",
    name: "Bầu trời đêm",
    frame: "sheet",
    base: (p) => p.ink,
    draw: (p) =>
      `${[60, 190, 330, 520, 700, 860, 1010, 1250, 30, 18, 400, 640, 900, 1100]
        .map((x, i) =>
          dot(
            x,
            [90, 14, 12, 10, 14, 9, 12, 260, 300, 520, 706, 710, 706, 711][i]!,
            2 + (i % 2),
            "#ffffff",
            0.85,
          ),
        )
        .join(
          "",
        )}${dot(1190, 70, 92, p.d)}${dot(1160, 44, 15, p.ink, 0.25)}${dot(1222, 104, 21, p.ink, 0.25)}${dot(40, 664, 90, p.c)}${line("M-90 700Q40 600 170 628", p.a, 11)}`,
  },
  {
    id: "doi-xanh",
    name: "Đồi núi",
    frame: "sheet",
    base: (p) => p.a,
    draw: (p) =>
      `${dot(1180, 84, 66, p.d)}${cloud(30, 40, 1, "#fff")}${cloud(800, 4, 0.7, "#fff")}${path("M0 560Q240 430 520 560T1280 500V720H0Z", p.b)}${path("M0 650Q300 540 700 650T1280 610V720H0Z", p.c)}`,
  },
  {
    id: "song-bien",
    name: "Sóng biển",
    frame: "open",
    base: () => "#ffffff",
    draw: (p) =>
      `${all(p.a)}${path("M0 0H1280V700Q1120 660 960 690T640 690T320 690T0 690Z", "#ffffff", " fill-opacity='.72'")}${path("M0 676Q80 640 160 676T320 676T480 676T640 676T800 676T960 676T1120 676T1280 676V720H0Z", p.b)}${path("M0 696Q80 668 160 696T320 696T480 696T640 696T800 696T960 696T1120 696T1280 696V720H0Z", p.c)}${path("M1280 0V96Q1190 110 1160 50T1060 0Z", p.b)}${path("M1280 0V52Q1220 66 1200 24T1140 0Z", p.c)}`,
  },
  {
    id: "phao-giay",
    name: "Pháo giấy",
    frame: "card",
    base: (p) => p.a,
    draw: (p) =>
      [
        [30, 60, p.c],
        [14, 210, p.d],
        [34, 340, p.b],
        [16, 470, p.ink],
        [30, 610, p.d],
        [90, 706, p.c],
        [240, 700, p.d],
        [420, 708, p.b],
        [610, 700, p.c],
        [800, 707, p.ink],
        [990, 700, p.d],
        [1160, 706, p.b],
        [1262, 640, p.c],
        [1258, 500, p.d],
        [1264, 360, p.b],
        [1256, 220, p.ink],
        [900, 16, p.d],
        [720, 24, p.b],
        [560, 12, p.c],
      ]
        .map(([x, y, f], i) =>
          i % 3 === 0
            ? at(
                x as number,
                y as number,
                `<rect x='-9' y='-9' width='18' height='18' rx='3' fill='${f}'/>`,
                1,
                i * 23,
              )
            : i % 3 === 1
              ? dot(x as number, y as number, 9, f as string)
              : at(
                  x as number,
                  y as number,
                  line("M-14 0Q-7-12 0 0T14 0", f as string, 6),
                  1,
                  i * 31,
                ),
        )
        .join(""),
  },
  {
    id: "thanh-pho",
    name: "Thành phố",
    frame: "card",
    base: (p) => p.a,
    draw: (p) =>
      `${dot(140, 70, 54, p.d)}${cloud(620, 6, 0.6, "#fff")}${path("M0 720V470H70V420H150V520H210V390H290V720ZM990 720V430H1060V380H1130V500H1190V350H1280V720Z", p.b)}${path("M0 720V600H50V560H120V640H260V610H340V680H520V650H640V690H800V640H930V670H1020V590H1100V560H1170V630H1280V720Z", p.c)}${[20, 84, 230, 1034, 1118, 1210].map((x) => `<rect x='${x}' y='${x > 1000 ? 604 : 650}' width='14' height='18' fill='${p.d}'/>`).join("")}`,
  },
  {
    id: "dai-duong",
    name: "Đại dương",
    frame: "tab",
    base: (p) => p.b,
    draw: (p) =>
      `${path("M0 0H1280V50Q1200 84 1120 50T960 50T800 50T640 50T480 50T320 50T160 50T0 50Z", p.a)}${path("M0 720V640Q30 560 20 500Q70 560 56 640Q90 580 96 540Q120 620 92 720ZM1280 720V610Q1240 560 1258 480Q1206 560 1226 640Q1196 600 1190 560Q1164 640 1196 720Z", p.c)}${[
        [1238, 150, 12],
        [1256, 200, 8],
        [1232, 240, 6],
        [24, 300, 10],
        [40, 340, 6],
      ]
        .map(
          ([x, y, r]) =>
            `<circle cx='${x}' cy='${y}' r='${r}' fill='none' stroke='#fff' stroke-width='3'/>`,
        )
        .join(
          "",
        )}${at(1190, 62, `${path("M-40 0Q0-34 40 0Q0 34-40 0Z", p.d)}${path("M-34 0L-66-22V22Z", p.d)}${dot(20, -5, 4, p.ink)}`)}`,
  },
  {
    id: "hoang-hon",
    name: "Hoàng hôn",
    frame: "tab",
    base: (p) => p.a,
    draw: (p) =>
      `<linearGradient id='g' x2='0' y2='1'><stop stop-color='${p.b}'/><stop offset='1' stop-color='${p.a}'/></linearGradient>${all("url(#g)")}${dot(1150, 90, 74, p.d)}${dot(1150, 90, 100, p.d, 0.25)}${path("M0 720V610Q200 540 430 640T900 620T1280 560V720Z", p.c)}${path("M0 720V680Q260 620 560 690T1280 640V720Z", p.ink, " fill-opacity='.55'")}${line("M930 60q14-14 28 0q14-14 28 0M1010 34q10-10 20 0q10-10 20 0", p.ink, 4)}`,
  },
  {
    id: "rung-thong",
    name: "Rừng thông",
    frame: "card",
    base: (p) => p.a,
    draw: (p) =>
      `${dot(1010, 40, 34, p.d)}${path("M0 720V600Q320 520 640 600T1280 580V720Z", p.b)}${pine(20, 700, 1.5, p.c, p.ink)}${pine(84, 724, 1, p.ink, p.ink)}${pine(1264, 704, 1.6, p.c, p.ink)}${pine(1196, 726, 1, p.ink, p.ink)}`,
  },
  {
    id: "mat-ban-go",
    name: "Mặt bàn gỗ",
    frame: "clip",
    base: () => "#d9a66f",
    draw: (p) =>
      `${tile(1280, 120, `<rect width='1280' height='120' fill='#d9a66f'/><path d='M0 118H1280' stroke='#a87443' stroke-width='4'/><path d='M0 40Q300 26 620 44T1280 34M0 82Q360 96 760 78T1280 88' fill='none' stroke='#c48f58' stroke-width='3'/>`)}${at(1236, 60, `<rect x='-60' y='-54' width='120' height='120' fill='${p.d}'/>`, 1, 8)}${at(26, 660, `<rect x='-60' y='-60' width='120' height='120' fill='${p.b}'/>`, 1, -9)}`,
  },
  {
    id: "ban-ve",
    name: "Bản vẽ kĩ thuật",
    frame: "open",
    dark: true,
    base: (p) => p.ink,
    draw: () =>
      `${tile(40, 40, line("M40 0H0V40", "#ffffff", 1, " stroke-opacity='.13'"))}<path d='M22 22H1258V698H22Z' fill='none' stroke='#fff' stroke-opacity='.55' stroke-width='3'/><g fill='none' stroke='#fff' stroke-opacity='.2' stroke-width='3'><circle cx='1160' cy='590' r='76'/><path d='M1160 500V680M1070 590H1250M1106 536L1214 644' stroke-dasharray='12 8'/></g>`,
  },
  {
    id: "giay-xi-mang",
    name: "Giấy thủ công",
    frame: "clip",
    base: () => "#e2c9a4",
    draw: (p) =>
      `${tile(46, 46, `<path d='M6 10h7M30 26h5M18 38h6' stroke='#c9a877' stroke-width='2'/>`)}${path("M0 0H190L0 130Z", p.c)}${path("M1280 720H1090L1280 590Z", p.d)}${line("M0 146L206 6M1280 574L1074 714", "#ffffff", 4, " stroke-dasharray='14 12'")}`,
  },
  {
    id: "keo-ngot",
    name: "Sọc kẹo",
    frame: "sheet",
    base: (p) => p.a,
    draw: (p) =>
      tile(
        56,
        56,
        `<rect width='56' height='56' fill='${p.a}'/><rect width='28' height='56' fill='${p.b}'/>`,
        " patternTransform='rotate(45)'",
      ),
  },
  {
    id: "to-ong",
    name: "Tổ ong",
    frame: "band",
    base: (p) => p.a,
    draw: (p) =>
      `${tile(84, 146, line("M42 0V24L0 48V98L42 122V146M42 24L84 48V98L42 122", p.b, 3))}${path("M1238 560L1280 584V632L1238 656L1196 632V584Z", p.d)}${path("M1196 632L1238 656V704L1196 728L1154 704V656Z", p.c)}`,
  },
  {
    id: "may-troi",
    name: "Mây trời",
    frame: "band",
    base: (p) => p.a,
    draw: (p) =>
      `${cloud(-30, 610, 1.6, "#fff")}${cloud(1090, 600, 1.7, "#fff")}${cloud(560, 650, 1, "#fff")}${cloud(300, 660, 0.8, p.b)}${cloud(860, 664, 0.7, p.b)}`,
  },
  {
    id: "dong-lua",
    name: "Sông nước miền Tây",
    frame: "tab",
    base: (p) => p.a,
    draw: (p) =>
      `${dot(1170, 70, 56, p.d)}${path("M0 600Q300 560 640 590T1280 570V720H0Z", p.b)}${path("M0 650Q180 630 360 650T720 650T1080 650T1280 650V720H0Z", p.c)}${at(1090, 668, `${path("M-110 0Q0 44 130-6Q100 40 0 40Q-80 40-110 0Z", p.ink)}${path("M-30 6V-46Q10-70 50-46V6Z", p.d)}`, 0.8)}${line("M40 690h60M260 700h80M560 696h70", "#ffffff", 4, " stroke-opacity='.7'")}${[14, 40, 66].map((x) => line(`M${x} 600q-8-60 6-110M${x} 560q14-14 22-34`, p.ink, 5)).join("")}`,
  },
  {
    id: "la-thu",
    name: "Lá mùa thu",
    frame: "open",
    base: () => "#fffdf8",
    draw: (p) =>
      `${all(p.a)}<rect width='1280' height='720' fill='#fff' fill-opacity='.6'/>${leaf(1262, 110, 0.8, 30, p.c, p.ink)}${leaf(1180, 40, 0.6, 80, p.d, p.ink)}${leaf(34, 716, 0.5, 40, p.b, p.ink)}${leaf(8, 668, 0.42, 14, p.d, p.ink)}${leaf(1270, 716, 0.6, -40, p.b, p.ink)}`,
  },
  {
    id: "ky-hieu-toan",
    name: "Kí hiệu toán",
    frame: "sheet",
    base: (p) => p.b,
    draw: (p) =>
      tile(
        128,
        96,
        `<g fill='none' stroke='${p.c}' stroke-width='5' stroke-linecap='round'><path d='M14 26h22M25 15v22M78 26h22M52 62l16 16M68 62L52 78M98 70h22M4 72h20'/></g><circle cx='109' cy='62' r='3.5' fill='${p.c}'/><circle cx='109' cy='79' r='3.5' fill='${p.c}'/>`,
      ),
  },
  {
    id: "day-co",
    name: "Dây cờ lễ hội",
    frame: "open",
    base: () => "#fffefb",
    draw: (p) =>
      `${all(p.a)}<rect width='1280' height='720' fill='#fff' fill-opacity='.72'/>${line("M0 4Q640 52 1280 4", p.ink, 4)}${Array.from(
        { length: 16 },
        (_, i) => {
          const x = 20 + i * 82;
          const y = 4 + 48 * (1 - ((x - 640) / 640) ** 2) * 0.5;
          return path(
            `M${x - 24} ${y | 0}H${x + 24}L${x} ${(y | 0) + 34}Z`,
            [p.c, p.d, p.b, p.ink][i % 4]!,
          );
        },
      ).join("")}${path("M0 706H1280V720H0Z", p.c)}`,
  },
  {
    id: "net-ve-vui",
    name: "Nét vẽ vui",
    frame: "band",
    base: (p) => p.a,
    draw: (p) =>
      `${line("M10 560l22-26l22 26l22-26l22 26", p.ink, 7)}${dot(40, 660, 34, p.d)}${line("M1190 640q16-26 32 0t32 0t32 0", p.c, 8)}${path("M1190 720L1236 672L1280 720Z", p.d)}${tile(26, 26, "")}${[0, 1, 2, 3].flatMap((i) => [0, 1, 2].map((k) => dot(1150 + i * 18, 690 + k * 14, 4, p.ink))).join("")}${line("M330 706h90", p.b, 14)}${line("M760 708h140", p.c, 14)}`,
  },
  {
    id: "gach-bong",
    name: "Gạch bông",
    frame: "sheet",
    base: (p) => p.a,
    draw: (p) =>
      tile(
        80,
        80,
        `<rect width='80' height='80' fill='${p.a}'/><path d='M40 4Q54 26 76 40Q54 54 40 76Q26 54 4 40Q26 26 40 4Z' fill='${p.b}'/><circle cx='40' cy='40' r='10' fill='${p.d}'/><path d='M0 0L16 0L0 16ZM80 0V16L64 0ZM0 80V64L16 80ZM80 80H64L80 64Z' fill='${p.c}'/>`,
      ),
  },
];
