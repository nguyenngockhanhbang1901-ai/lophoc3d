// What a teacher draws on top of a library solid inside one slide: points built from existing
// ones (so they stay exact), segments, shaded planes and angle marks. Stored on the slide element
// as `solid`; applyExtras turns figure + extras into one figure that both the 3D model and the
// captured picture draw with the usual visibility rule.
import { z } from "zod";
import {
  centroid,
  cross,
  dot,
  figureRadius,
  foot,
  footOnPlane,
  len,
  lerp,
  mid,
  sub,
  unit,
  type Mark,
  type PlanePatch,
  type Segment,
  type SolidFigure,
  type V3,
} from "./figure";

const name = z
  .string()
  .trim()
  .min(1)
  .max(4)
  .regex(
    /^[A-Za-z][A-Za-z0-9₀-₉']*$/,
    "Tên điểm: chữ cái, có thể thêm số hoặc dấu phẩy trên (M, N1, H')",
  );
const ref = z.string().min(1).max(4);
const tone = z.enum(["edge", "accent", "second", "third"]);
const shade = z.enum(["accent", "second", "third"]);

export const pointSpecSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("mid"), name, a: ref, b: ref }),
  /** M on line AB with AM = t·AB (t may be negative or above 1: a point on the extension) */
  z.object({ kind: z.literal("ratio"), name, a: ref, b: ref, t: z.number().min(-5).max(5) }),
  z.object({ kind: z.literal("centroid"), name, of: z.array(ref).min(3).max(4) }),
  z.object({ kind: z.literal("footLine"), name, p: ref, a: ref, b: ref }),
  z.object({ kind: z.literal("footPlane"), name, p: ref, a: ref, b: ref, c: ref }),
  z.object({ kind: z.literal("meet"), name, a: ref, b: ref, c: ref, d: ref }),
]);
export type PointSpec = z.infer<typeof pointSpecSchema>;

export const solidExtraSchema = z.object({
  points: z.array(pointSpecSchema).max(20).default([]),
  segments: z
    .array(z.object({ from: ref, to: ref, tone: tone.default("edge") }))
    .max(30)
    .default([]),
  planes: z
    .array(z.object({ points: z.array(ref).min(3).max(4), tone: shade }))
    .max(6)
    .default([]),
  marks: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("right"), at: ref, a: ref, b: ref }),
        z.object({
          kind: z.literal("angle"),
          at: ref,
          a: ref,
          b: ref,
          tone: shade.default("second"),
        }),
      ]),
    )
    .max(10)
    .default([]),
  /** helper points drawn without a name (ends of a line drawn past the figure) */
  unlabeled: z.array(ref).max(20).default([]),
});
export type SolidExtra = z.infer<typeof solidExtraSchema>;
export const EMPTY_EXTRA: SolidExtra = {
  points: [],
  segments: [],
  planes: [],
  marks: [],
  unlabeled: [],
};

export const POINT_KIND_LABEL: Record<PointSpec["kind"], string> = {
  mid: "Trung điểm",
  ratio: "Điểm chia đoạn theo tỉ số",
  centroid: "Trọng tâm",
  footLine: "Chân đường vuông góc xuống đường thẳng",
  footPlane: "Hình chiếu vuông góc lên mặt phẳng",
  meet: "Giao điểm hai đường thẳng",
};

/** "1/3", "0,5", "2" → number; null when it is not a number. */
export function parseRatio(text: string): number | null {
  const t = text.trim().replace(",", ".");
  const m = /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(t);
  const v = m ? Number(m[1]) / Number(m[2]) : Number(t);
  return t && Number.isFinite(v) ? v : null;
}

/** How a point was built, in words, e.g. "M là trung điểm của SA". */
export function describePoint(p: PointSpec): string {
  switch (p.kind) {
    case "mid":
      return `${p.name} là trung điểm của ${p.a}${p.b}`;
    case "ratio":
      return `${p.name} trên đường thẳng ${p.a}${p.b}, ${p.a}${p.name} = ${+p.t.toFixed(4)}·${p.a}${p.b}`;
    case "centroid":
      return `${p.name} là trọng tâm của ${p.of.join("")}`;
    case "footLine":
      return `${p.name} là chân đường vuông góc kẻ từ ${p.p} đến ${p.a}${p.b}`;
    case "footPlane":
      return `${p.name} là hình chiếu vuông góc của ${p.p} lên (${p.a}${p.b}${p.c})`;
    case "meet":
      return `${p.name} là giao điểm của ${p.a}${p.b} và ${p.c}${p.d}`;
  }
}

export type ApplyResult = { figure: SolidFigure; errors: string[] };

/**
 * The figure with the teacher's additions. Points are computed in order (a point may use earlier
 * ones); one that cannot be built (unknown name, skew lines, collinear plane points) is skipped
 * with a message, and so is anything that refers to it.
 */
export function applyExtras(base: SolidFigure, extra: SolidExtra | undefined): ApplyResult {
  if (!extra) return { figure: base, errors: [] };
  const points: Record<string, V3> = { ...base.points };
  const errors: string[] = [];
  const tol = figureRadius(base) * 1e-6;
  const get = (n: string) => points[n];
  const added: string[] = [];
  for (const p of extra.points) {
    if (points[p.name]) {
      errors.push(`Tên ${p.name} đã có trong hình`);
      continue;
    }
    const need = (...ns: string[]) => {
      const missing = ns.filter((n) => !get(n));
      if (missing.length) errors.push(`${p.name}: chưa có điểm ${missing.join(", ")}`);
      return missing.length ? null : ns.map((n) => get(n)!);
    };
    let v: V3 | null = null;
    if (p.kind === "mid") {
      const q = need(p.a, p.b);
      if (q) v = mid(q[0]!, q[1]!);
    } else if (p.kind === "ratio") {
      const q = need(p.a, p.b);
      if (q) v = lerp(q[0]!, q[1]!, p.t);
    } else if (p.kind === "centroid") {
      const q = need(...p.of);
      if (q) v = centroid(...q);
    } else if (p.kind === "footLine") {
      const q = need(p.p, p.a, p.b);
      if (q) {
        if (len(sub(q[2]!, q[1]!)) < tol)
          errors.push(`${p.name}: hai điểm ${p.a}, ${p.b} trùng nhau`);
        else v = foot(q[0]!, q[1]!, q[2]!);
      }
    } else if (p.kind === "footPlane") {
      const q = need(p.p, p.a, p.b, p.c);
      if (q) {
        if (len(cross(sub(q[2]!, q[1]!), sub(q[3]!, q[1]!))) < tol)
          errors.push(`${p.name}: ba điểm ${p.a}, ${p.b}, ${p.c} thẳng hàng`);
        else v = footOnPlane(q[0]!, q[1]!, q[2]!, q[3]!);
      }
    } else {
      const q = need(p.a, p.b, p.c, p.d);
      if (q) v = lineMeet(q[0]!, q[1]!, q[2]!, q[3]!, tol, (m) => errors.push(`${p.name}: ${m}`));
    }
    if (v) {
      points[p.name] = v;
      added.push(p.name);
    }
  }
  const has = (ns: string[]) => ns.every((n) => points[n]);
  const segments: Segment[] = [];
  for (const s of extra.segments) {
    if (!has([s.from, s.to])) errors.push(`Đoạn ${s.from}${s.to}: chưa có điểm`);
    else if (s.from === s.to) errors.push(`Đoạn ${s.from}${s.to}: hai đầu trùng nhau`);
    else
      segments.push(
        s.tone === "edge" ? { from: s.from, to: s.to } : { from: s.from, to: s.to, tone: s.tone },
      );
  }
  const planes: PlanePatch[] = [];
  for (const pl of extra.planes) {
    if (!has(pl.points)) errors.push(`Mặt (${pl.points.join("")}): chưa có điểm`);
    else planes.push({ points: pl.points, tone: pl.tone });
  }
  const marks: Mark[] = [];
  for (const m of extra.marks) {
    if (!has([m.at, m.a, m.b])) errors.push(`Kí hiệu góc tại ${m.at}: chưa có điểm`);
    else marks.push(m);
  }
  return {
    figure: {
      ...base,
      points,
      segments: [...base.segments, ...segments],
      planes: [...(base.planes ?? []), ...planes],
      marks: [...(base.marks ?? []), ...marks],
      dots: [...(base.dots ?? []), ...added.filter((n) => !extra.unlabeled.includes(n))],
      unlabeled: [...(base.unlabeled ?? []), ...extra.unlabeled],
    },
    errors,
  };
}

/** Intersection of lines AB and CD; reports parallel or skew lines instead of guessing. */
function lineMeet(a: V3, b: V3, c: V3, d: V3, tol: number, fail: (m: string) => void): V3 | null {
  const u = sub(b, a),
    v = sub(d, c),
    n = cross(u, v);
  if (len(n) < tol * Math.max(len(u), len(v), 1)) {
    fail("hai đường thẳng song song hoặc trùng nhau");
    return null;
  }
  if (Math.abs(dot(sub(c, a), unit(n))) > tol * 10) {
    fail("hai đường thẳng chéo nhau, không cắt nhau");
    return null;
  }
  const w = sub(a, c);
  const uu = dot(u, u),
    uv = dot(u, v),
    vv = dot(v, v),
    uw = dot(u, w),
    vw = dot(v, w);
  const t = (uv * vw - vv * uw) / (uu * vv - uv * uv);
  return lerp(a, b, t);
}
