// Toán 11 Kết nối tri thức · Chương IV (Quan hệ song song) và Chương VII (Quan hệ vuông góc):
// the textbook's standard figures. Derived points (midpoints, centroids, feet of perpendiculars,
// intersections) are computed, never placed by eye, so every relation shown is exact.
import {
  centroid,
  foot,
  footOnPlane,
  lerp,
  meet,
  mid,
  type Segment,
  type SolidFigure,
  type V3,
} from "./figure";

export const LESSONS = {
  b10: "Bài 10. Đường thẳng và mặt phẳng trong không gian",
  b11: "Bài 11. Hai đường thẳng song song",
  b12: "Bài 12. Đường thẳng và mặt phẳng song song",
  b13: "Bài 13. Hai mặt phẳng song song",
  b14: "Bài 14. Phép chiếu song song",
  b22: "Bài 22. Hai đường thẳng vuông góc",
  b23: "Bài 23. Đường thẳng vuông góc với mặt phẳng",
  b24: "Bài 24. Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng",
  b25: "Bài 25. Hai mặt phẳng vuông góc",
  b26: "Bài 26. Khoảng cách",
  b27: "Bài 27. Thể tích",
} as const;
export const CHAPTER_TITLE = {
  IV: "Chương IV. Quan hệ song song trong không gian",
  VII: "Chương VII. Quan hệ vuông góc trong không gian",
} as const;

const seg = (pairs: string, tone?: Segment["tone"]): Segment[] =>
  pairs
    .trim()
    .split(/\s+/)
    .map((p) => {
      const [from, to] = p.split("-") as [string, string];
      return tone ? { from, to, tone } : { from, to };
    });
const pyramidFaces = (apex: string, base: string[]) => [
  base,
  ...base.map((b, i) => [apex, b, base[(i + 1) % base.length]!]),
];
const prismFaces = (base: string[], top: string[]) => [
  base,
  top,
  ...base.map((b, i) => {
    const j = (i + 1) % base.length;
    return [b, base[j]!, top[j]!, top[i]!];
  }),
];
const pyramidEdges = (apex: string, base: string[]) =>
  seg(
    [
      ...base.map((b) => `${apex}-${b}`),
      ...base.map((b, i) => `${b}-${base[(i + 1) % base.length]}`),
    ].join(" "),
  );
const prismEdges = (base: string[], top: string[]) =>
  seg(
    [
      ...base.map((b, i) => `${b}-${base[(i + 1) % base.length]}`),
      ...top.map((t, i) => `${t}-${top[(i + 1) % top.length]}`),
      ...base.map((b, i) => `${b}-${top[i]}`),
    ].join(" "),
  );

// ── Building blocks ──
const SQ = { A: [0, 0, 0], B: [3, 0, 0], C: [3, 3, 0], D: [0, 3, 0] } as const satisfies Record<
  string,
  V3
>;
/** Parallelogram base, slanted like the textbook drawings. */
const PG = { A: [0, 0, 0], B: [3, 0, 0], C: [4, 2.6, 0], D: [1, 2.6, 0] } as const satisfies Record<
  string,
  V3
>;
const up = (p: V3, h: number): V3 => [p[0], p[1], p[2] + h];
const CUBE: Record<string, V3> = {
  ...SQ,
  "A'": up(SQ.A, 3),
  "B'": up(SQ.B, 3),
  "C'": up(SQ.C, 3),
  "D'": up(SQ.D, 3),
};
const CUBE_FACES = prismFaces(["A", "B", "C", "D"], ["A'", "B'", "C'", "D'"]);
const CUBE_EDGES = prismEdges(["A", "B", "C", "D"], ["A'", "B'", "C'", "D'"]);
const BOX: Record<string, V3> = {
  A: [0, 0, 0],
  B: [4, 0, 0],
  C: [4, 2.6, 0],
  D: [0, 2.6, 0],
  "A'": [0, 0, 2.2],
  "B'": [4, 0, 2.2],
  "C'": [4, 2.6, 2.2],
  "D'": [0, 2.6, 2.2],
};
/** Slanted parallelepiped (hình hộp): top = base shifted by one vector. */
const shift: V3 = [0.8, 0.6, 2.6];
const PAR: Record<string, V3> = {
  ...PG,
  "A'": [PG.A[0] + shift[0], PG.A[1] + shift[1], shift[2]],
  "B'": [PG.B[0] + shift[0], PG.B[1] + shift[1], shift[2]],
  "C'": [PG.C[0] + shift[0], PG.C[1] + shift[1], shift[2]],
  "D'": [PG.D[0] + shift[0], PG.D[1] + shift[1], shift[2]],
};
const TETRA: Record<string, V3> = {
  A: [1.3, 1.1, 3.2],
  B: [0, 1.8, 0],
  C: [1.4, 0, 0],
  D: [3.4, 2, 0],
};
const TETRA_FACES = [
  ["B", "C", "D"],
  ["A", "B", "C"],
  ["A", "C", "D"],
  ["A", "B", "D"],
];
const TETRA_EDGES = seg("A-B A-C A-D B-C C-D B-D");
const ABCD = ["A", "B", "C", "D"];
const ABC = ["A", "B", "C"];

function pyramidPG(extra: Record<string, V3> = {}): Record<string, V3> {
  return { ...PG, S: [1.6, 1.1, 3.4], ...extra };
}
function pyramidSqSA(): Record<string, V3> {
  return { ...SQ, S: up(SQ.A, 3.6) };
}
/** Triangle base right-angled at B, SA ⊥ (ABC). */
const TRI_B: Record<string, V3> = (() => {
  const A: V3 = [0, 0, 0],
    B: V3 = [2.6, 0.6, 0];
  // C = B + k·(perpendicular to BA in the base plane): the right angle at B is exact
  const C: V3 = [B[0] - 0.6 * 1.15, B[1] + 2.6 * 1.15, 0];
  return { A, B, C, S: [0, 0, 3.4] };
})();

function fig(f: SolidFigure): SolidFigure {
  return f;
}

export const SOLID_FIGURES: readonly SolidFigure[] = [
  // ───────── Chương IV ─────────
  fig({
    id: "tu-dien",
    name: "Tứ diện ABCD",
    chapter: "IV",
    lesson: LESSONS.b10,
    caption: "Tứ diện ABCD",
    points: TETRA,
    faces: TETRA_FACES,
    segments: TETRA_EDGES,
  }),
  fig({
    id: "chop-tu-giac",
    name: "Hình chóp S.ABCD đáy hình bình hành",
    chapter: "IV",
    lesson: LESSONS.b10,
    caption: "Hình chóp S.ABCD có đáy ABCD là hình bình hành",
    points: pyramidPG(),
    faces: pyramidFaces("S", ABCD),
    segments: pyramidEdges("S", ABCD),
  }),
  (() => {
    const p = pyramidPG();
    const O = meet(p["A"]!, p["C"]!, p["B"]!, p["D"]!);
    return fig({
      id: "giao-tuyen-sac-sbd",
      name: "Giao tuyến của (SAC) và (SBD)",
      chapter: "IV",
      lesson: LESSONS.b10,
      caption: "Hình chóp S.ABCD, O là giao điểm của AC và BD. Giao tuyến của (SAC) và (SBD) là SO",
      points: { ...p, O },
      faces: pyramidFaces("S", ABCD),
      segments: [...pyramidEdges("S", ABCD), ...seg("A-C B-D"), ...seg("S-O", "second")],
      planes: [
        { points: ["S", "A", "C"], tone: "accent" },
        { points: ["S", "B", "D"], tone: "third" },
      ],
      dots: ["O"],
      labelDir: { O: [0.6, 1] },
    });
  })(),
  (() => {
    // M on SA, N on SC; MN meets AC at the point of MN on the base plane (ABCD)
    const S: V3 = [1.6, 1.1, 3.4];
    const p = pyramidPG();
    const M = lerp(S, p["A"]!, 0.45),
      N = lerp(S, p["C"]!, 0.7);
    const I = meet(M, N, p["A"]!, p["C"]!);
    return fig({
      id: "giao-diem-mn-day",
      name: "Giao điểm của đường thẳng MN với mặt phẳng (ABCD)",
      chapter: "IV",
      lesson: LESSONS.b10,
      caption: "M ∈ SA, N ∈ SC. Trong (SAC), MN cắt AC tại I; I là giao điểm của MN và (ABCD)",
      points: { ...p, M, N, I },
      faces: pyramidFaces("S", ABCD),
      segments: [...pyramidEdges("S", ABCD), ...seg("A-I"), ...seg("M-I", "second")],
      planes: [{ points: ["S", "A", "C"], tone: "accent" }],
      dots: ["M", "N", "I"],
      labelDir: { M: [-1, -0.2], N: [1, -0.3], I: [0.4, 1] },
    });
  })(),
  (() => {
    const M = mid(TETRA["A"]!, TETRA["B"]!),
      N = mid(TETRA["A"]!, TETRA["C"]!),
      P = mid(TETRA["A"]!, TETRA["D"]!);
    return fig({
      id: "thiet-dien-tu-dien",
      name: "Thiết diện của tứ diện cắt bởi (MNP)",
      chapter: "IV",
      lesson: LESSONS.b10,
      caption:
        "Tứ diện ABCD; M, N, P lần lượt là trung điểm của AB, AC, AD. Thiết diện cắt bởi (MNP) là tam giác MNP",
      points: { ...TETRA, M, N, P },
      faces: TETRA_FACES,
      segments: [...TETRA_EDGES, ...seg("M-N N-P M-P", "second")],
      planes: [{ points: ["M", "N", "P"], tone: "second" }],
      dots: ["M", "N", "P"],
    });
  })(),
  fig({
    id: "lap-phuong",
    name: "Hình lập phương ABCD.A'B'C'D'",
    chapter: "IV",
    lesson: LESSONS.b11,
    caption: "Hình lập phương ABCD.A'B'C'D'",
    points: CUBE,
    faces: CUBE_FACES,
    segments: CUBE_EDGES,
  }),
  (() => {
    const M = mid(TETRA["A"]!, TETRA["B"]!),
      N = mid(TETRA["A"]!, TETRA["C"]!);
    return fig({
      id: "duong-trung-binh-tu-dien",
      name: "Đường trung bình MN song song với BC",
      chapter: "IV",
      lesson: LESSONS.b11,
      caption: "Tứ diện ABCD; M, N lần lượt là trung điểm của AB, AC. Khi đó MN ∥ BC",
      points: { ...TETRA, M, N },
      faces: TETRA_FACES,
      segments: [...seg("A-B A-C A-D C-D B-D"), ...seg("B-C M-N", "accent")],
      dots: ["M", "N"],
    });
  })(),
  (() => {
    const p = pyramidPG();
    const d1: V3 = [p["S"]![0] - 1.8, p["S"]![1], p["S"]![2]],
      d2: V3 = [p["S"]![0] + 1.8, p["S"]![1], p["S"]![2]];
    return fig({
      id: "giao-tuyen-song-song",
      name: "Giao tuyến của (SAB) và (SCD)",
      chapter: "IV",
      lesson: LESSONS.b11,
      caption:
        "Hình chóp S.ABCD đáy hình bình hành. Giao tuyến của (SAB) và (SCD) là đường thẳng d qua S, song song với AB và CD",
      points: { ...p, d: d2, "d₁": d1 },
      faces: pyramidFaces("S", ABCD),
      segments: [
        ...pyramidEdges("S", ABCD).filter((s) => !["A-B", "C-D"].includes(`${s.from}-${s.to}`)),
        ...seg("A-B C-D", "accent"),
        ...seg("d₁-d", "second"),
      ],
      unlabeled: ["d₁"],
      labelDir: { d: [1, -0.2] },
    });
  })(),
  (() => {
    const G1 = centroid(TETRA["A"]!, TETRA["B"]!, TETRA["C"]!),
      G2 = centroid(TETRA["A"]!, TETRA["C"]!, TETRA["D"]!);
    return fig({
      id: "trong-tam-song-song",
      name: "G₁G₂ song song với mặt phẳng (BCD)",
      chapter: "IV",
      lesson: LESSONS.b12,
      caption:
        "Tứ diện ABCD; G₁, G₂ lần lượt là trọng tâm các tam giác ABC, ACD. Khi đó G₁G₂ ∥ BD nên G₁G₂ ∥ (BCD)",
      points: {
        ...TETRA,
        "G₁": G1,
        "G₂": G2,
        M: mid(TETRA["B"]!, TETRA["C"]!),
        N: mid(TETRA["C"]!, TETRA["D"]!),
      },
      faces: TETRA_FACES,
      segments: [
        ...TETRA_EDGES.filter((s) => `${s.from}-${s.to}` !== "B-D"),
        ...seg("A-M A-N M-N"),
        ...seg("G₁-G₂ B-D", "accent"),
      ],
      planes: [{ points: ["B", "C", "D"], tone: "accent" }],
      dots: ["G₁", "G₂", "M", "N"],
    });
  })(),
  (() => {
    const p = pyramidPG();
    const O = meet(p["A"]!, p["C"]!, p["B"]!, p["D"]!),
      M = mid(p["S"]!, p["A"]!);
    return fig({
      id: "om-song-song-scd",
      name: "OM song song với mặt phẳng (SCD)",
      chapter: "IV",
      lesson: LESSONS.b12,
      caption:
        "Hình chóp S.ABCD đáy hình bình hành tâm O, M là trung điểm SA. Khi đó OM ∥ SC nên OM ∥ (SCD)",
      points: { ...p, O, M },
      faces: pyramidFaces("S", ABCD),
      segments: [
        ...pyramidEdges("S", ABCD).filter((s) => `${s.from}-${s.to}` !== "S-C"),
        ...seg("A-C B-D"),
        ...seg("O-M S-C", "accent"),
      ],
      planes: [{ points: ["S", "C", "D"], tone: "accent" }],
      dots: ["O", "M"],
      labelDir: { O: [0.6, 1], M: [-1, 0] },
    });
  })(),
  fig({
    id: "lang-tru-tam-giac",
    name: "Hình lăng trụ tam giác ABC.A'B'C'",
    chapter: "IV",
    lesson: LESSONS.b13,
    caption: "Hình lăng trụ tam giác ABC.A'B'C'",
    points: {
      A: [0, 1.2, 0],
      B: [1.6, 0, 0],
      C: [3.6, 1.8, 0],
      "A'": [0.7, 1.5, 3],
      "B'": [2.3, 0.3, 3],
      "C'": [4.3, 2.1, 3],
    },
    faces: prismFaces(ABC, ["A'", "B'", "C'"]),
    segments: prismEdges(ABC, ["A'", "B'", "C'"]),
  }),
  fig({
    id: "hinh-hop",
    name: "Hình hộp ABCD.A'B'C'D'",
    chapter: "IV",
    lesson: LESSONS.b13,
    caption: "Hình hộp ABCD.A'B'C'D' có các mặt là hình bình hành",
    points: PAR,
    faces: prismFaces(ABCD, ["A'", "B'", "C'", "D'"]),
    segments: prismEdges(ABCD, ["A'", "B'", "C'", "D'"]),
  }),
  (() => {
    const S: V3 = [1.5, 1.5, 5.4];
    const k = 0.45;
    const top = Object.fromEntries(
      ABCD.map((n) => [`${n}'`, lerp(S, SQ[n as keyof typeof SQ], 1 - k)]),
    ) as Record<string, V3>;
    return fig({
      id: "chop-cut",
      name: "Hình chóp cụt ABCD.A'B'C'D'",
      chapter: "IV",
      lesson: LESSONS.b13,
      caption: "Hình chóp cụt tứ giác ABCD.A'B'C'D'",
      points: { ...SQ, ...top },
      faces: prismFaces(ABCD, ["A'", "B'", "C'", "D'"]),
      segments: prismEdges(ABCD, ["A'", "B'", "C'", "D'"]),
    });
  })(),
  (() => {
    const p = pyramidPG();
    const M = mid(p["S"]!, p["A"]!),
      N = mid(p["S"]!, p["B"]!),
      P = mid(p["S"]!, p["C"]!),
      Q = mid(p["S"]!, p["D"]!);
    return fig({
      id: "mat-phang-song-song-chop",
      name: "Mặt phẳng (MNPQ) song song với (ABCD)",
      chapter: "IV",
      lesson: LESSONS.b13,
      caption:
        "Hình chóp S.ABCD; M, N, P, Q lần lượt là trung điểm SA, SB, SC, SD. Khi đó (MNPQ) ∥ (ABCD)",
      points: { ...p, M, N, P, Q },
      faces: pyramidFaces("S", ABCD),
      segments: [...pyramidEdges("S", ABCD), ...seg("M-N N-P P-Q Q-M", "second")],
      planes: [
        { points: ["M", "N", "P", "Q"], tone: "second" },
        { points: ABCD, tone: "accent" },
      ],
      dots: ["M", "N", "P", "Q"],
    });
  })(),
  fig({
    id: "hop-hai-mat-song-song",
    name: "Hai mặt phẳng (A'BD) và (CB'D') song song",
    chapter: "IV",
    lesson: LESSONS.b13,
    caption: "Hình hộp ABCD.A'B'C'D': (A'BD) ∥ (CB'D')",
    points: PAR,
    faces: prismFaces(ABCD, ["A'", "B'", "C'", "D'"]),
    segments: [
      ...prismEdges(ABCD, ["A'", "B'", "C'", "D'"]),
      ...seg("A'-B B-D D-A'", "accent"),
      ...seg("C-B' B'-D' D'-C", "second"),
    ],
    planes: [
      { points: ["A'", "B", "D"], tone: "accent" },
      { points: ["C", "B'", "D'"], tone: "second" },
    ],
  }),
  (() => {
    const p = { ...TETRA };
    return fig({
      id: "hinh-bieu-dien-tu-dien",
      name: "Hình biểu diễn của tứ diện (trọng tâm G)",
      chapter: "IV",
      lesson: LESSONS.b14,
      caption:
        "Hình biểu diễn của tứ diện ABCD và trọng tâm G của tam giác BCD: phép chiếu song song giữ trung điểm và trọng tâm",
      points: { ...p, G: centroid(p["B"]!, p["C"]!, p["D"]!), M: mid(p["C"]!, p["D"]!) },
      faces: TETRA_FACES,
      segments: [...TETRA_EDGES, ...seg("B-M"), ...seg("A-G", "accent")],
      dots: ["G", "M"],
    });
  })(),

  // ───────── Chương VII ─────────
  fig({
    id: "lap-phuong-vuong-goc",
    name: "Hai đường thẳng vuông góc trong hình lập phương",
    chapter: "VII",
    lesson: LESSONS.b22,
    caption: "Hình lập phương ABCD.A'B'C'D': A'C' ∥ AC và AC ⊥ BD nên A'C' ⊥ BD",
    points: CUBE,
    faces: CUBE_FACES,
    segments: [...CUBE_EDGES, ...seg("A'-C' B-D", "accent"), ...seg("A-C", "second")],
  }),
  (() => {
    // equilateral base turned so the back vertex D is clearly behind, apex A above its centre
    const s = 3.4;
    const at = (deg: number): V3 => [
      Math.cos((deg * Math.PI) / 180),
      Math.sin((deg * Math.PI) / 180),
      0,
    ];
    const B: V3 = [0, 1.1, 0];
    const C: V3 = [B[0] + s * at(-20)[0], B[1] + s * at(-20)[1], 0];
    const D: V3 = [B[0] + s * at(40)[0], B[1] + s * at(40)[1], 0];
    const G = centroid(B, C, D);
    const A: V3 = [G[0], G[1], s * Math.sqrt(2 / 3)];
    return fig({
      id: "tu-dien-deu",
      name: "Tứ diện đều ABCD: AB ⊥ CD",
      chapter: "VII",
      lesson: LESSONS.b22,
      caption: "Tứ diện đều ABCD, M là trung điểm CD: CD ⊥ (ABM) nên AB ⊥ CD",
      points: { A, B, C, D, M: mid(C, D) },
      faces: TETRA_FACES,
      segments: [
        ...seg("A-C A-D B-C B-D"),
        ...seg("A-B C-D", "accent"),
        ...seg("A-M B-M", "second"),
      ],
      planes: [{ points: ["A", "B", "M"], tone: "second" }],
      dots: ["M"],
    });
  })(),
  fig({
    id: "sa-vuong-goc-day-vuong",
    name: "Hình chóp S.ABCD, SA ⊥ (ABCD), đáy hình vuông",
    chapter: "VII",
    lesson: LESSONS.b23,
    caption: "Hình chóp S.ABCD có đáy là hình vuông và SA ⊥ (ABCD). Khi đó BC ⊥ (SAB), CD ⊥ (SAD)",
    points: pyramidSqSA(),
    faces: pyramidFaces("S", ABCD),
    segments: [
      ...pyramidEdges("S", ABCD).filter((s) => `${s.from}-${s.to}` !== "S-A"),
      ...seg("S-A", "accent"),
    ],
    marks: [
      { kind: "right", at: "A", a: "S", b: "B" },
      { kind: "right", at: "A", a: "S", b: "D" },
      { kind: "right", at: "B", a: "A", b: "C" },
    ],
  }),
  fig({
    id: "sa-vuong-goc-tam-giac-vuong",
    name: "Hình chóp S.ABC, SA ⊥ (ABC), đáy vuông tại B",
    chapter: "VII",
    lesson: LESSONS.b23,
    caption: "Hình chóp S.ABC có SA ⊥ (ABC), tam giác ABC vuông tại B. Khi đó BC ⊥ (SAB)",
    points: TRI_B,
    faces: pyramidFaces("S", ABC),
    segments: [
      ...seg("S-B S-C A-C"),
      ...seg("S-A", "accent"),
      ...seg("A-B"),
      ...seg("B-C", "second"),
    ],
    planes: [{ points: ["S", "A", "B"], tone: "second" }],
    marks: [
      { kind: "right", at: "A", a: "S", b: "C" },
      { kind: "right", at: "B", a: "A", b: "C" },
      { kind: "right", at: "B", a: "S", b: "C" },
    ],
  }),
  (() => {
    const O = centroid(SQ.A, SQ.B, SQ.C, SQ.D);
    return fig({
      id: "chop-tu-giac-deu",
      name: "Hình chóp tứ giác đều S.ABCD",
      chapter: "VII",
      lesson: LESSONS.b23,
      caption: "Hình chóp tứ giác đều S.ABCD, O là tâm của đáy: SO ⊥ (ABCD)",
      points: { ...SQ, S: up(O, 3.6), O },
      faces: pyramidFaces("S", ABCD),
      segments: [...pyramidEdges("S", ABCD), ...seg("A-C B-D"), ...seg("S-O", "accent")],
      marks: [{ kind: "right", at: "O", a: "S", b: "B" }],
      dots: ["O"],
      labelDir: { O: [0.6, 1] },
    });
  })(),
  fig({
    id: "tam-dien-vuong",
    name: "Tứ diện OABC có OA, OB, OC đôi một vuông góc",
    chapter: "VII",
    lesson: LESSONS.b23,
    caption: "Tứ diện OABC có OA, OB, OC đôi một vuông góc: OA ⊥ (OBC)",
    points: { O: [0, 0, 0], A: [0, 0, 3.2], B: [3.4, 0, 0], C: [0, 3.6, 0] },
    faces: [
      ["O", "B", "C"],
      ["O", "A", "B"],
      ["O", "A", "C"],
      ["A", "B", "C"],
    ],
    segments: seg("O-A O-B O-C A-B B-C A-C"),
    marks: [
      { kind: "right", at: "O", a: "A", b: "B" },
      { kind: "right", at: "O", a: "B", b: "C" },
      { kind: "right", at: "O", a: "A", b: "C" },
    ],
  }),
  fig({
    id: "goc-sc-day",
    name: "Góc giữa SC và mặt phẳng (ABCD)",
    chapter: "VII",
    lesson: LESSONS.b24,
    caption:
      "SA ⊥ (ABCD) nên AC là hình chiếu của SC trên (ABCD); góc giữa SC và (ABCD) là góc SCA",
    points: pyramidSqSA(),
    faces: pyramidFaces("S", ABCD),
    segments: [...pyramidEdges("S", ABCD), ...seg("A-C", "accent"), ...seg("S-C", "second")],
    marks: [
      { kind: "right", at: "A", a: "S", b: "C" },
      { kind: "angle", at: "C", a: "S", b: "A" },
    ],
  }),
  fig({
    id: "goc-duong-cheo-hop",
    name: "Góc giữa B'D và mặt phẳng (ABCD) trong hình hộp chữ nhật",
    chapter: "VII",
    lesson: LESSONS.b24,
    caption:
      "Hình hộp chữ nhật ABCD.A'B'C'D': BD là hình chiếu của B'D trên (ABCD); góc cần tìm là góc B'DB",
    points: BOX,
    faces: prismFaces(ABCD, ["A'", "B'", "C'", "D'"]),
    segments: [
      ...prismEdges(ABCD, ["A'", "B'", "C'", "D'"]),
      ...seg("B-D", "accent"),
      ...seg("B'-D", "second"),
    ],
    marks: [
      { kind: "right", at: "B", a: "B'", b: "D" },
      { kind: "angle", at: "D", a: "B'", b: "B" },
    ],
  }),
  fig({
    id: "hai-mat-phang-vuong-goc",
    name: "Mặt phẳng (SAB) vuông góc với (ABC)",
    chapter: "VII",
    lesson: LESSONS.b25,
    caption: "SA ⊥ (ABC), SA ⊂ (SAB) nên (SAB) ⊥ (ABC)",
    points: TRI_B,
    faces: pyramidFaces("S", ABC),
    segments: [...seg("S-B S-C A-C B-C A-B"), ...seg("S-A", "accent")],
    planes: [
      { points: ["S", "A", "B"], tone: "second" },
      { points: ["A", "B", "C"], tone: "accent" },
    ],
    marks: [{ kind: "right", at: "A", a: "S", b: "C" }],
  }),
  fig({
    id: "goc-nhi-dien",
    name: "Góc phẳng nhị diện [S, BC, A]",
    chapter: "VII",
    lesson: LESSONS.b25,
    caption: "SA ⊥ (ABC), AB ⊥ BC nên SB ⊥ BC; góc SBA là góc phẳng của góc nhị diện [S, BC, A]",
    points: TRI_B,
    faces: pyramidFaces("S", ABC),
    segments: [...seg("S-C A-C S-A"), ...seg("B-C", "accent"), ...seg("S-B A-B", "second")],
    marks: [
      { kind: "right", at: "A", a: "S", b: "C" },
      { kind: "right", at: "B", a: "A", b: "C" },
      { kind: "angle", at: "B", a: "S", b: "A" },
    ],
  }),
  fig({
    id: "hop-chu-nhat",
    name: "Hình hộp chữ nhật ABCD.A'B'C'D'",
    chapter: "VII",
    lesson: LESSONS.b25,
    caption: "Hình hộp chữ nhật ABCD.A'B'C'D'",
    points: BOX,
    faces: prismFaces(ABCD, ["A'", "B'", "C'", "D'"]),
    segments: prismEdges(ABCD, ["A'", "B'", "C'", "D'"]),
  }),
  fig({
    id: "lang-tru-dung",
    name: "Hình lăng trụ đứng ABC.A'B'C'",
    chapter: "VII",
    lesson: LESSONS.b25,
    caption: "Hình lăng trụ đứng ABC.A'B'C': các cạnh bên vuông góc với đáy",
    points: {
      A: [0, 1.4, 0],
      B: [1.8, 0, 0],
      C: [3.8, 2, 0],
      "A'": [0, 1.4, 3],
      "B'": [1.8, 0, 3],
      "C'": [3.8, 2, 3],
    },
    faces: prismFaces(ABC, ["A'", "B'", "C'"]),
    segments: prismEdges(ABC, ["A'", "B'", "C'"]),
    marks: [{ kind: "right", at: "B", a: "B'", b: "C" }],
  }),
  (() => {
    // equilateral base, turned like the regular tetrahedron so C sits clearly behind
    const s = 3.6;
    const at = (deg: number): V3 => [
      Math.cos((deg * Math.PI) / 180),
      Math.sin((deg * Math.PI) / 180),
      0,
    ];
    const A: V3 = [0, 1.1, 0];
    const B: V3 = [A[0] + s * at(-20)[0], A[1] + s * at(-20)[1], 0];
    const C: V3 = [A[0] + s * at(40)[0], A[1] + s * at(40)[1], 0];
    const O = centroid(A, B, C);
    const M = mid(B, C);
    return fig({
      id: "chop-tam-giac-deu",
      name: "Hình chóp tam giác đều S.ABC",
      chapter: "VII",
      lesson: LESSONS.b25,
      caption: "Hình chóp tam giác đều S.ABC, O là trọng tâm tam giác ABC: SO ⊥ (ABC)",
      points: { A, B, C, S: up(O, 3.4), O, M },
      faces: pyramidFaces("S", ABC),
      segments: [...pyramidEdges("S", ABC), ...seg("A-M"), ...seg("S-O", "accent")],
      marks: [{ kind: "right", at: "O", a: "S", b: "M" }],
      dots: ["O", "M"],
      labelDir: { O: [0.4, 1] },
    });
  })(),
  (() => {
    const H = foot(TRI_B["A"]!, TRI_B["S"]!, TRI_B["B"]!);
    return fig({
      id: "khoang-cach-diem-mat",
      name: "Khoảng cách từ A đến mặt phẳng (SBC)",
      chapter: "VII",
      lesson: LESSONS.b26,
      caption: "SA ⊥ (ABC), AB ⊥ BC; kẻ AH ⊥ SB. Khi đó AH ⊥ (SBC) và d(A, (SBC)) = AH",
      points: { ...TRI_B, H },
      faces: pyramidFaces("S", ABC),
      segments: [...seg("S-A S-B S-C A-B B-C A-C"), ...seg("A-H", "second")],
      planes: [{ points: ["S", "B", "C"], tone: "accent" }],
      marks: [
        { kind: "right", at: "A", a: "S", b: "C" },
        { kind: "right", at: "B", a: "A", b: "C" },
        { kind: "right", at: "H", a: "A", b: "S" },
      ],
      dots: ["H"],
    });
  })(),
  (() => {
    const O = meet(CUBE["A"]!, CUBE["C"]!, CUBE["B"]!, CUBE["D"]!);
    return fig({
      id: "khoang-cach-cheo-nhau",
      name: "Khoảng cách giữa hai đường thẳng chéo nhau AA' và BD",
      chapter: "VII",
      lesson: LESSONS.b26,
      caption: "Hình lập phương ABCD.A'B'C'D', O là tâm đáy: AO ⊥ AA', AO ⊥ BD nên d(AA', BD) = AO",
      points: { ...CUBE, O },
      faces: CUBE_FACES,
      segments: [
        ...CUBE_EDGES.filter((s) => `${s.from}-${s.to}` !== "A-A'"),
        ...seg("A-A' B-D", "accent"),
        ...seg("A-O", "second"),
      ],
      marks: [
        { kind: "right", at: "O", a: "A", b: "B" },
        { kind: "right", at: "A", a: "A'", b: "O" },
      ],
      dots: ["O"],
      labelDir: { O: [0.5, 1] },
    });
  })(),
  (() => {
    const p = { ...PG, S: [2.6, 2.2, 3.4] as V3 };
    const H = footOnPlane(p.S, p.A, p.B, p.C);
    return fig({
      id: "the-tich-chop",
      name: "Thể tích khối chóp V = ⅓·S·h",
      chapter: "VII",
      lesson: LESSONS.b27,
      caption: "Hình chóp S.ABCD có chiều cao SH: V = ⅓ · S(ABCD) · SH",
      points: { ...p, H },
      faces: pyramidFaces("S", ABCD),
      segments: [...pyramidEdges("S", ABCD), ...seg("S-H", "accent")],
      planes: [{ points: ABCD, tone: "accent" }],
      marks: [{ kind: "right", at: "H", a: "S", b: "A" }],
      dots: ["H"],
    });
  })(),
  (() => {
    const S: V3 = [1.5, 1.5, 5.6];
    const top = Object.fromEntries(
      ABCD.map((n) => [`${n}'`, lerp(S, SQ[n as keyof typeof SQ], 0.5)]),
    ) as Record<string, V3>;
    const O = centroid(SQ.A, SQ.B, SQ.C, SQ.D),
      O2 = centroid(...Object.values(top));
    return fig({
      id: "the-tich-chop-cut",
      name: "Thể tích khối chóp cụt đều",
      chapter: "VII",
      lesson: LESSONS.b27,
      caption: "Khối chóp cụt đều ABCD.A'B'C'D' có chiều cao h = OO': V = ⅓·h·(S + √(SS') + S')",
      points: { ...SQ, ...top, O, "O'": O2 },
      faces: prismFaces(ABCD, ["A'", "B'", "C'", "D'"]),
      segments: [...prismEdges(ABCD, ["A'", "B'", "C'", "D'"]), ...seg("O-O'", "accent")],
      dots: ["O", "O'"],
      labelDir: { O: [0.6, 1], "O'": [0.6, -1] },
    });
  })(),
];

export function solidFigure(id: string): SolidFigure | undefined {
  return SOLID_FIGURES.find((f) => f.id === id);
}
