// Small drawings for the sample lessons, made for this site: school things, people, one picture for
// each topic. Every drawing is one svg picture on the slide, so the teacher can move, resize or
// delete it like any other picture.

const INK = "#40342f";
const C = {
  cream: "#fff3d6",
  sand: "#f3dcae",
  orange: "#f59f5a",
  yellow: "#ffd166",
  green: "#8cc99a",
  leaf: "#4f9d69",
  teal: "#58bfc4",
  blue: "#5b9bd5",
  navy: "#34608f",
  red: "#ef6f6c",
  purple: "#a98fdc",
  pink: "#f9bccb",
  white: "#ffffff",
  grey: "#d9dee4",
  skin: "#fbd3b4",
  hair: "#4a322b",
} as const;
type Paint = keyof typeof C | "none";
const ink = (f: Paint) => (f === "none" ? "none" : C[f]);
/** a closed or open line; `w` 0 = no outline */
const P = (d: string, f: Paint = "none", w = 4, more = "") =>
  `<path d='${d}' fill='${ink(f)}'${w ? ` stroke-width='${w}'` : " stroke='none'"}${more}/>`;
const O = (x: number, y: number, r: number, f: Paint = "none", w = 4, ry = r) =>
  `<ellipse cx='${x}' cy='${y}' rx='${r}' ry='${ry}' fill='${ink(f)}'${w ? ` stroke-width='${w}'` : " stroke='none'"}/>`;
const R = (x: number, y: number, w: number, h: number, f: Paint, r = 0, s = 4) =>
  `<rect x='${x}' y='${y}' width='${w}' height='${h}' rx='${r}' fill='${ink(f)}'${s ? ` stroke-width='${s}'` : " stroke='none'"}/>`;
/** thin lines of the ink colour */
const L = (d: string, w = 3) => P(d, "none", w);
const T = (x: number, y: number, size: number, words: string, f = INK, more = "") =>
  `<text x='${x}' y='${y}' font-size='${size}' font-weight='700' font-family='Arial,sans-serif' text-anchor='middle' stroke='none' fill='${f}'${more}>${words}</text>`;
const turn = (deg: number, inside: string) => `<g transform='rotate(${deg} 100 100)'>${inside}</g>`;
const face = (x: number, y: number) =>
  O(x - 11, y, 3.2, "none", 0).replace("fill='none'", `fill='${INK}'`) +
  O(x + 11, y, 3.2, "none", 0).replace("fill='none'", `fill='${INK}'`) +
  P(`M${x - 9} ${y + 12}Q${x} ${y + 21} ${x + 9} ${y + 12}Z`, "red", 2.5) +
  O(x - 19, y + 10, 5, "pink", 0) +
  O(x + 19, y + 10, 5, "pink", 0);

const DRAWN = {
  // ---- school things
  cup:
    P("M82 92L66 22L82 16L100 90Z", "blue") +
    P("M66 22L68 6L82 16Z", "cream") +
    P("M104 92L108 14H126L124 92Z", "yellow") +
    P("M108 14L117 0L126 14Z", "cream") +
    P("M124 96L148 30L164 38L142 98Z", "red") +
    P("M54 84H152L142 176Q140 188 126 188H80Q66 188 64 176Z", "green") +
    P("M118 88H148L139 172Q137 182 126 184Q116 150 118 88Z", "leaf", 0) +
    P("M54 84H152L142 176Q140 188 126 188H80Q66 188 64 176Z"),
  protractor:
    P("M14 142A86 86 0 0 1 186 142V160H14Z", "yellow") +
    P("M58 142A42 42 0 0 1 142 142Z", "white") +
    L(
      "M100 56V72M57 67L65 81M143 67L135 81M26 99L40 107M174 99L160 107M30 160V152M50 160V150M70 160V152M90 160V150M110 160V152M130 160V150M150 160V152M170 160V150",
    ),
  lens:
    P("M122 122L136 108L184 158Q188 170 178 180Q168 186 158 182Z", "orange") +
    O(84, 80, 62, "orange") +
    O(84, 80, 46, "white") +
    P("M54 78Q58 54 82 50", "none", 6, ` stroke='${C.teal}'`),
  book:
    P("M10 60L98 82L190 58V154L98 180L10 156Z", "orange") +
    P("M18 48Q60 38 98 66V166Q60 140 18 148Z", "cream") +
    P("M182 46Q138 38 98 66V166Q138 140 182 146Z", "white") +
    L(
      "M34 70Q60 66 82 82M34 92Q60 88 82 104M34 114Q60 110 82 126M116 80Q138 66 164 68M116 104Q138 90 164 92M116 128Q138 114 164 116",
    ),
  clip:
    P(
      "M84 62V136Q84 156 100 156Q116 156 116 136V46Q116 14 90 14Q62 14 62 46V142Q62 186 100 186Q138 186 138 142V58",
      "none",
      13,
    ) +
    P(
      "M84 62V136Q84 156 100 156Q116 156 116 136V46Q116 14 90 14Q62 14 62 46V142Q62 186 100 186Q138 186 138 142V58",
      "none",
      6,
      ` stroke='${C.orange}'`,
    ),
  eraser: turn(
    24,
    R(20, 66, 160, 68, "cream", 14) +
      P("M70 66H150V134H70Z", "red") +
      P("M96 66H124V134H96Z", "white") +
      L("M150 66V134"),
  ),
  pencil: turn(
    45,
    R(30, 80, 112, 40, "yellow", 0) +
      P("M30 93H142V107H30Z", "orange", 0) +
      P("M142 80L186 100L142 120Z", "cream") +
      P("M172 94L186 100L172 106Z", "none", 4).replace("fill='none'", `fill='${INK}'`) +
      R(8, 80, 24, 40, "pink", 8) +
      R(30, 80, 112, 40, "none"),
  ),
  ruler:
    P("M24 24V176H176Z", "teal") +
    P("M58 104V142H96Z", "white") +
    L(
      "M24 48H36M24 68H42M24 88H36M24 108H42M24 128H36M24 148H42M52 176V164M72 176V158M92 176V164M112 176V158M132 176V164M152 176V160",
    ),
  calc:
    R(42, 12, 116, 176, "navy", 16) +
    R(56, 28, 88, 40, "green", 6) +
    T(100, 58, 30, "f(x)") +
    [0, 1, 2, 3]
      .flatMap((i) =>
        [0, 1, 2, 3].map((k) =>
          R(56 + k * 23, 82 + i * 25, 18, 17, k === 3 ? "orange" : i ? "white" : "yellow", 4, 3),
        ),
      )
      .join(""),
  compasses:
    P("M96 44L56 176L64 180L110 50Z", "grey") +
    P("M104 44L142 160L152 156L112 40Z", "grey") +
    P("M138 150L156 144L162 178L152 188L142 180Z", "yellow") +
    R(90, 8, 20, 26, "red", 6) +
    O(100, 46, 17, "orange") +
    P("M34 186Q100 150 176 186", "none", 4, ` stroke='${C.blue}' stroke-dasharray='10 9'`),
  bag:
    P("M66 50Q66 14 100 14Q134 14 134 50", "none", 9) +
    P("M34 90Q34 44 80 44H120Q166 44 166 90V168Q166 186 148 186H52Q34 186 34 168Z", "red") +
    R(54, 112, 92, 62, "orange", 14) +
    P("M54 132H146", "none", 4) +
    R(92, 124, 16, 20, "yellow", 4) +
    L("M58 74H142"),
  clock:
    P("M50 170L36 190M150 170L164 190", "none", 8) +
    O(48, 42, 24, "red") +
    O(152, 42, 24, "red") +
    O(100, 108, 74, "yellow") +
    O(100, 108, 57, "white") +
    P("M100 108V70M100 108L126 122", "none", 7) +
    L("M100 58V64M100 152V158M50 108H56M144 108H150", 5),
  // ---- moments of a lesson
  bulb:
    P(
      "M100 6V20M28 38L40 48M172 38L160 48M8 100H24M176 100H192",
      "none",
      6,
      ` stroke='${C.orange}'`,
    ) +
    P(
      "M100 32Q152 32 152 84Q152 110 130 128Q124 134 124 146H76Q76 134 70 128Q48 110 48 84Q48 32 100 32Z",
      "yellow",
    ) +
    P("M84 146L78 96L92 106L100 92L108 106L122 96L116 146") +
    R(76, 146, 48, 14, "grey", 5) +
    R(80, 160, 40, 13, "grey", 5) +
    P("M90 173H110L104 184H96Z", "navy") +
    P("M64 82Q66 54 88 48", "none", 6, ` stroke='${C.white}'`),
  ask:
    P(
      "M20 22H140Q156 22 156 38V104Q156 120 140 120H74L44 152V120H20Q6 120 6 104V38Q6 22 20 22Z",
      "teal",
    ) +
    T(81, 100, 88, "?", C.white) +
    P(
      "M122 134H180Q194 134 194 146V174Q194 184 182 184H176V198L158 184H122Q110 184 110 174V146Q110 134 122 134Z",
      "yellow",
    ) +
    L("M126 153H178M126 167H162", 5),
  phone:
    turn(
      8,
      R(50, 8, 100, 184, "navy", 18) +
        R(60, 28, 80, 138, "white", 6) +
        R(70, 40, 60, 12, "blue", 4, 0) +
        R(70, 62, 60, 18, "grey", 6, 2) +
        R(70, 86, 60, 18, "green", 6, 2) +
        R(70, 110, 60, 18, "grey", 6, 2) +
        R(70, 134, 60, 18, "grey", 6, 2) +
        L("M78 95L83 100L92 90", 4) +
        O(100, 179, 6, "white", 0),
    ) + P("M20 60Q8 84 18 112M182 78Q194 104 182 132", "none", 5, ` stroke='${C.orange}'`),
  trophy:
    P("M54 40H20Q18 92 66 98M146 40H180Q182 92 134 98", "none", 9) +
    P("M54 40H20Q18 92 66 98M146 40H180Q182 92 134 98", "none", 3, ` stroke='${C.yellow}'`) +
    P("M50 18H150Q152 104 116 122V142H84V122Q48 104 50 18Z", "yellow") +
    P("M124 18H150Q152 104 116 122Q132 80 124 18Z", "orange", 0) +
    P("M50 18H150Q152 104 116 122V142H84V122Q48 104 50 18Z") +
    P("M100 40L107 56L124 58L111 69L115 86L100 77L85 86L89 69L76 58L93 56Z", "white", 3) +
    R(64, 142, 72, 16, "orange", 4) +
    R(50, 158, 100, 28, "navy", 5),
  star:
    P("M100 12L126 68L188 76L142 118L154 180L100 150L46 180L58 118L12 76L74 68Z", "yellow") +
    face(100, 92),
  target:
    O(92, 106, 80, "red") +
    O(92, 106, 56, "white") +
    O(92, 106, 34, "red") +
    O(92, 106, 12, "yellow") +
    P("M92 106L164 34", "none", 7) +
    P("M150 48L154 20L176 4L178 24L198 28L182 48Z", "teal"),
  flag:
    P("M4 184L72 66L104 118L128 84L196 184Z", "teal") +
    P("M72 66L50 104L64 98L74 110L84 98L95 104Z", "white") +
    P("M128 84L114 104L128 100L141 104Z", "white") +
    P("M72 66V10", "none", 5) +
    P("M72 10L118 24L72 40Z", "red") +
    P("M22 184Q60 150 88 158Q120 164 104 184Z", "green", 3),
  rocket: turn(
    40,
    P("M84 156Q100 202 116 156Z", "orange") +
      P("M92 156Q100 184 108 156Z", "yellow", 0) +
      P("M70 104Q40 122 44 158L74 142Z", "red") +
      P("M130 104Q160 122 156 158L126 142Z", "red") +
      P("M100 4Q142 46 132 150H68Q58 46 100 4Z", "white") +
      P("M100 4Q120 24 128 52H72Q80 24 100 4Z", "red") +
      O(100, 86, 18, "teal"),
  ),
  plane:
    P("M8 84L192 20L132 160L92 118Z", "white") +
    P("M8 84L192 20L78 108Z", "cream") +
    P("M78 108L192 20L92 118L88 164Z", "orange") +
    P("M88 164L92 118L110 138Z", "sand") +
    P("M10 172Q36 138 64 156", "none", 4, ` stroke='${C.blue}' stroke-dasharray='9 9'`),
  sparks:
    P("M60 20Q64 62 104 66Q64 70 60 112Q56 70 16 66Q56 62 60 20Z", "yellow") +
    P("M148 92Q151 124 184 128Q151 132 148 164Q145 132 112 128Q145 124 148 92Z", "teal") +
    O(140, 40, 10, "red") +
    O(58, 156, 9, "purple"),
  // ---- people
  teacher:
    P("M60 74Q48 128 62 150H140Q152 124 138 70Z", "hair") +
    P("M44 200Q46 142 82 134H118Q154 142 156 200Z", "blue") +
    P("M84 118H116V138Q100 152 84 138Z", "skin") +
    P("M80 134Q100 152 120 134L122 146Q100 162 78 146Z", "navy") +
    P("M58 76Q56 36 100 36Q144 36 142 76Q142 122 100 124Q58 122 58 76Z", "skin") +
    P("M54 86Q44 24 100 22Q156 24 146 86Q138 58 112 50Q84 66 62 62Q56 72 54 86Z", "hair") +
    face(100, 84) +
    O(87, 83, 11, "none", 2.5) +
    O(113, 83, 11, "none", 2.5) +
    L("M98 82H102", 2.5) +
    P("M46 170L18 146L26 136L60 154Z", "blue") +
    O(20, 140, 9, "skin") +
    P("M18 142L4 74L12 72L26 138Z", "orange", 3),
  girl:
    P("M54 82Q38 118 46 142Q58 146 64 130M146 82Q162 118 154 142Q142 146 136 130", "hair") +
    P("M46 200Q48 144 84 138H116Q152 144 154 200Z", "white") +
    P("M84 138L100 158L116 138L112 128H88Z", "skin") +
    P("M100 156L88 146V166L100 160L112 166V146Z", "red", 3) +
    P("M58 80Q56 38 100 38Q144 38 142 80Q142 126 100 128Q58 126 58 80Z", "skin") +
    P("M54 88Q42 24 100 24Q158 24 146 88Q138 62 126 56Q100 70 74 56Q62 64 54 88Z", "hair") +
    face(100, 88) +
    P("M150 168L176 118L188 124L164 186Z", "white") +
    O(183, 112, 10, "skin"),
  boy:
    P("M46 200Q48 144 84 138H116Q152 144 154 200Z", "white") +
    P("M84 138L100 158L116 138L112 128H88Z", "skin") +
    P("M96 156H104L110 192L100 200L90 192Z", "red", 3) +
    P("M58 80Q56 38 100 38Q144 38 142 80Q142 126 100 128Q58 126 58 80Z", "skin") +
    P(
      "M54 78Q46 30 88 24Q134 14 146 50Q150 62 146 78Q138 66 134 56Q104 62 78 50Q64 58 54 78Z",
      "hair",
    ) +
    face(100, 88) +
    P("M50 168L24 118L12 124L36 186Z", "white") +
    O(17, 112, 10, "skin"),
  team:
    P("M66 200Q68 150 92 144H112Q136 150 138 200Z", "white") +
    O(102, 104, 34, "skin") +
    P("M66 108Q58 60 102 62Q146 60 138 108Q130 86 118 82Q100 92 84 82Q72 90 66 108Z", "hair") +
    face(102, 110) +
    P("M4 200Q4 164 28 158H50Q72 164 74 200Z", "teal") +
    O(40, 128, 28, "skin") +
    P("M12 124Q10 94 42 94Q72 94 68 124Q58 110 40 112Q22 110 12 124Z", "hair") +
    face(40, 132) +
    P("M130 200Q132 164 152 158H174Q198 164 198 200Z", "orange") +
    O(164, 128, 28, "skin") +
    P(
      "M134 146Q128 92 164 92Q200 92 194 146Q188 118 176 112Q160 122 148 112Q138 122 134 146Z",
      "hair",
    ) +
    face(164, 132),
  // ---- one picture for each topic
  venn:
    `<g fill-opacity='.75'>${O(74, 82, 56, "blue")}${O(126, 82, 56, "red")}${O(100, 126, 56, "yellow")}</g>` +
    O(74, 82, 56) +
    O(126, 82, 56) +
    O(100, 126, 56) +
    T(50, 74, 34, "A") +
    T(150, 74, 34, "B") +
    T(100, 168, 34, "C"),
  region:
    R(16, 16, 168, 168, "white", 12) +
    P("M46 158V84L88 52L140 96L112 158Z", "green", 0) +
    P("M46 178V26M26 158H176", "none", 5) +
    P("M28 98L104 40", "none", 5, ` stroke='${C.red}'`) +
    P("M74 40L166 118", "none", 5, ` stroke='${C.blue}'`) +
    P("M102 178L148 78", "none", 5, ` stroke='${C.purple}'`),
  hill:
    P("M10 168H190", "none", 5) +
    P("M118 168L156 44L192 168Z", "teal") +
    P("M156 44L144 84L156 78L168 86Z", "white") +
    P("M28 160L156 44", "none", 5, ` stroke='${C.red}' stroke-dasharray='11 9'`) +
    P("M62 160A40 40 0 0 0 52 138", "none", 5, ` stroke='${C.orange}'`) +
    T(84, 156, 30, "α") +
    P("M28 160L16 186M28 160L40 186M28 160V186", "none", 5) +
    R(14, 146, 28, 15, "yellow", 4),
  arrows:
    P("M26 168L92 132L164 34", "none", 3, ` stroke='${C.grey}'`) +
    P("M26 168L142 156", "none", 9, ` stroke='${C.blue}'`) +
    P("M168 153L136 140L139 172Z", "blue") +
    P("M26 168L62 76", "none", 9, ` stroke='${C.red}'`) +
    P("M72 50L48 78L78 90Z", "red") +
    P("M26 168L152 62", "none", 9, ` stroke='${C.leaf}'`) +
    P("M174 42L138 54L158 80Z", "leaf") +
    O(26, 168, 11, "yellow"),
  bars:
    R(12, 12, 176, 176, "white", 14) +
    R(34, 104, 26, 62, "blue", 4) +
    R(70, 70, 26, 96, "yellow", 4) +
    R(106, 46, 26, 120, "red", 4) +
    R(142, 88, 26, 78, "green", 4) +
    P("M26 166H178", "none", 5) +
    P("M46 84L83 48L119 26L155 66", "none", 4, ` stroke='${C.navy}' stroke-dasharray='7 6'`),
  parabola:
    R(12, 12, 176, 176, "white", 14) +
    P("M100 178V24M22 150H180", "none", 5) +
    P("M100 24L92 38M100 24L108 38M180 150L166 142M180 150L166 158", "none", 5) +
    P("M40 40Q100 262 160 40", "none", 8, ` stroke='${C.red}'`) +
    O(100, 150, 9, "yellow"),
  axes:
    R(12, 12, 176, 176, "white", 14) +
    L("M45 20V180M78 20V180M144 20V180M20 45H180M20 78H180M20 144H180", 2).replace(
      /stroke-width/,
      `stroke='${C.grey}' stroke-width`,
    ) +
    P("M111 180V22M20 111H180", "none", 5) +
    P("M28 164L172 48", "none", 7, ` stroke='${C.blue}'`) +
    O(78, 124, 9, "red") +
    O(144, 71, 9, "yellow"),
  lock:
    P("M62 92V60Q62 18 100 18Q138 18 138 60V92", "none", 16) +
    P("M62 92V60Q62 18 100 18Q138 18 138 60V92", "none", 8, ` stroke='${C.grey}'`) +
    R(34, 88, 132, 98, "orange", 16) +
    [0, 1, 2]
      .map(
        (i) => R(48 + i * 36, 112, 32, 48, "white", 6) + T(64 + i * 36, 148, 34, `${[7, 2, 5][i]}`),
      )
      .join(""),
  dice:
    P("M14 84L74 52L134 84L74 118Z", "white") +
    P("M14 84L74 118V188L14 152Z", "red") +
    P("M134 84L74 118V188L134 152Z", "orange") +
    O(74, 84, 9, "navy", 0, 6) +
    [
      [30, 108],
      [58, 124],
      [30, 138],
      [58, 156],
    ]
      .map(([x, y]) => O(x!, y!, 5.5, "white", 0, 7))
      .join("") +
    [
      [90, 156],
      [104, 134],
      [118, 112],
    ]
      .map(([x, y]) => O(x!, y!, 5.5, "white", 0, 7))
      .join("") +
    turn(
      12,
      R(124, 12, 62, 62, "yellow", 12) +
        O(142, 30, 6, "navy", 0) +
        O(168, 56, 6, "navy", 0) +
        O(142, 56, 6, "navy", 0) +
        O(168, 30, 6, "navy", 0),
    ),
  wheel:
    P("M100 96L56 188M100 96L144 188M42 188H158", "none", 8) +
    O(100, 96, 68) +
    O(100, 96, 52, "none", 3) +
    L("M100 28V164M32 96H168M52 48L148 144M148 48L52 144") +
    [0, 1, 2, 3, 4, 5, 6, 7]
      .map((i) => {
        const x = Math.round(100 + 68 * Math.cos((i * Math.PI) / 4));
        const y = Math.round(96 + 68 * Math.sin((i * Math.PI) / 4));
        const tone = (["red", "yellow", "teal", "purple"] as const)[i % 4]!;
        return P(
          `M${x - 13} ${y}H${x + 13}Q${x + 12} ${y + 20} ${x} ${y + 20}Q${x - 12} ${y + 20} ${x - 13} ${y}Z`,
          tone,
          3,
        );
      })
      .join("") +
    O(100, 96, 10, "orange"),
  stairs:
    [
      [16, 140, "blue"],
      [58, 104, "teal"],
      [100, 68, "yellow"],
      [142, 32, "red"],
    ]
      .map(([x, y, f]) => R(x as number, y as number, 42, 184 - (y as number), f as Paint, 4))
      .join("") +
    P(
      "M22 116Q30 86 48 114M64 82Q74 52 92 80M106 46Q116 16 134 44",
      "none",
      5,
      ` stroke='${C.navy}' stroke-dasharray='8 7'`,
    ) +
    T(37, 172, 26, "1") +
    T(79, 172, 26, "3") +
    T(121, 172, 26, "5") +
    T(163, 172, 26, "7"),
  cube:
    P("M30 72L110 92V186L30 160Z", "blue") +
    P("M110 92L176 62V148L110 186Z", "teal") +
    P("M30 72L98 44L176 62L110 92Z", "cream") +
    P("M10 26L128 8", "none", 7, ` stroke='${C.red}'`) +
    P("M30 72L98 44", "none", 7, ` stroke='${C.red}'`) +
    P("M30 160L98 132L176 148M98 132V44", "none", 3, " stroke-dasharray='8 7'"),
  room:
    P("M14 50L100 14L186 50V150L100 188L14 150Z", "cream") +
    P("M14 150L100 114L186 150L100 188Z", "orange") +
    P("M100 14V114M14 50L100 14L186 50", "none", 4) +
    P("M34 62L78 44V86L34 104Z", "teal") +
    P("M56 53V95M34 83L78 65", "none", 3) +
    P("M120 58L168 78V90L120 70Z", "red") +
    P("M100 114V14", "none", 4) +
    P("M14 150L100 114", "none", 7, ` stroke='${C.navy}'`),
  near:
    R(12, 40, 176, 120, "white", 14) +
    P("M26 118H176", "none", 5) +
    P(
      "M38 118Q58 40 78 118Q92 76 106 118Q116 96 126 118Q133 106 140 118Q145 111 150 118",
      "none",
      5,
      ` stroke='${C.blue}'`,
    ) +
    P("M156 58V138", "none", 6, ` stroke='${C.red}' stroke-dasharray='10 8'`) +
    O(38, 118, 7, "yellow") +
    O(78, 118, 7, "yellow") +
    O(106, 118, 7, "yellow") +
    O(126, 118, 6, "yellow") +
    O(140, 118, 5, "yellow") +
    T(168, 78, 26, "L"),
  plant:
    P("M100 146Q100 90 104 40", "none", 7, ` stroke='${C.leaf}'`) +
    P("M102 112Q60 116 46 80Q88 72 102 112Z", "green") +
    P("M103 86Q146 86 158 48Q116 46 103 86Z", "leaf") +
    P("M104 48Q78 40 80 10Q108 18 104 48Z", "green") +
    P("M50 140H150L138 188H62Z", "orange") +
    R(44, 130, 112, 18, "red", 5) +
    P("M150 128Q178 116 184 60M184 60L174 74M184 60L192 74", "none", 5, ` stroke='${C.navy}'`),
  tower:
    P("M100 16L168 150L104 184L22 156Z", "yellow") +
    P("M100 16L168 150L104 184Z", "orange") +
    P("M22 156L88 128L168 150M100 16L88 128", "none", 3, " stroke-dasharray='8 7'") +
    P("M100 16L97 152", "none", 6, ` stroke='${C.red}'`) +
    P("M97 138L109 141V155", "none", 4, ` stroke='${C.red}'`),
  slope:
    R(12, 12, 176, 176, "white", 14) +
    P("M22 166Q70 164 96 104T172 34", "none", 7, ` stroke='${C.blue}'`) +
    P("M56 178L146 32", "none", 6, ` stroke='${C.red}'`) +
    O(101, 105, 9, "yellow") +
    P("M118 124L156 124M156 124V68", "none", 4, " stroke-dasharray='8 6'") +
    T(138, 146, 18, "Δx") +
    T(170, 106, 18, "Δy"),
  area:
    R(12, 12, 176, 176, "white", 14) +
    P("M52 156V96Q86 30 118 74Q134 96 156 70V156Z", "teal", 0) +
    L("M66 156V74M80 156V60M94 156V56M108 156V64M122 156V80M136 156V84M150 156V76", 3) +
    P("M26 156H178M38 176V26", "none", 5) +
    P("M34 128Q52 96 52 96Q86 30 118 74Q138 102 172 50", "none", 7, ` stroke='${C.red}'`) +
    T(54, 180, 22, "a") +
    T(156, 180, 22, "b"),
  peak:
    R(12, 12, 176, 176, "white", 14) +
    P("M26 156H178M42 176V26", "none", 5) +
    P("M52 140Q78 6 104 92T170 46", "none", 8, ` stroke='${C.blue}'`) +
    O(79, 58, 9, "red") +
    O(125, 122, 9, "yellow") +
    P("M60 58H98M106 122H144", "none", 4, " stroke-dasharray='7 6'"),
  space:
    P("M84 116V18M84 116L184 146M84 116L14 178", "none", 6) +
    P("M84 8L75 26H93ZM194 149L174 152L180 134ZM8 184L14 166L27 180Z", "navy", 3) +
    P("M84 116L150 60", "none", 9, ` stroke='${C.red}'`) +
    P("M166 46L136 56L154 78Z", "red", 3) +
    P("M150 66V136M150 136L84 116", "none", 3, " stroke-dasharray='8 7'") +
    O(84, 116, 9, "yellow"),
  sphere:
    O(100, 100, 82, "blue") +
    P("M138 28Q190 72 166 148Q146 176 118 180Q164 118 138 28Z", "navy", 0) +
    O(100, 100, 82) +
    P("M18 100Q100 146 182 100", "none", 4) +
    P("M18 100Q100 56 182 100", "none", 3, " stroke-dasharray='8 7'") +
    P("M100 100L158 58", "none", 6, ` stroke='${C.yellow}'`) +
    O(100, 100, 7, "yellow"),
  tree:
    P(
      "M34 100L96 46M34 100L96 152M96 46L164 20M96 46L164 72M96 152L164 128M96 152L164 180",
      "none",
      5,
    ) +
    O(30, 100, 18, "yellow") +
    O(98, 46, 17, "red") +
    O(98, 152, 17, "teal") +
    O(170, 20, 14, "white") +
    O(170, 74, 14, "purple") +
    O(170, 126, 14, "purple") +
    O(170, 180, 14, "white"),
  scale:
    P("M100 30V166M60 186H140L126 166H74Z", "orange") +
    P("M28 56L172 40", "none", 7) +
    O(100, 32, 10, "yellow") +
    P("M34 56L12 112H60ZM166 41L142 96H190Z") +
    P("M8 112H64Q58 138 36 138Q14 138 8 112Z", "teal") +
    P("M138 96H194Q188 122 166 122Q144 122 138 96Z", "red"),
} as const;
export type ArtName = keyof typeof DRAWN;
export const ART_NAMES = Object.keys(DRAWN) as ArtName[];

/** An svg as the address of a picture: short, and safe inside url("…"). */
export const svgAddress = (svg: string) =>
  `data:image/svg+xml,${svg.replace(/"/g, "'").replace(/%/g, "%25").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/\n/g, " ")}`;
const made = new Map<ArtName, string>();
export function art(name: ArtName): string {
  let src = made.get(name);
  if (!src) {
    src = svgAddress(
      `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200' width='400' height='400' stroke='${INK}' stroke-linecap='round' stroke-linejoin='round'>${DRAWN[name]}</svg>`,
    );
    made.set(name, src);
  }
  return src;
}
