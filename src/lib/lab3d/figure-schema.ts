// What a slide keeps of a figure of "Dựng hình 3D": plain numbers. Apart from figure.ts, because
// every page that shows a lesson reads it.
import { z } from "zod";

const v3 = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const tone = z.enum(["edge", "accent", "second", "third"]);
/** What a slide keeps of a figure. Sizes are kept small: a lesson holds many slides. */
export const labFigureSchema = z.object({
  v: z.literal(1),
  title: z.string().max(400),
  axes: z.boolean().default(false),
  points: z
    .array(
      z.object({ n: z.string().max(8), p: v3, dot: z.boolean(), corner: z.boolean().optional() }),
    )
    .max(80),
  /** faces of the solid as corners of `verts`; `round`: from here on the sides are one curved face */
  body: z
    .object({
      verts: z.array(v3).max(200),
      faces: z.array(z.array(z.number().int().min(0).max(199)).min(3).max(64)).max(80),
      /** the face each one hangs on when opened flat, −1 for the one that stays */
      parents: z.array(z.number().int().min(-1).max(79)).max(80),
      round: z.boolean(),
      names: z.array(z.string().max(4)).max(200),
    })
    .nullable(),
  balls: z.array(z.object({ o: v3, r: z.number().positive(), name: z.string().max(4) })).max(6),
  segs: z
    .array(
      z.object({
        a: v3,
        b: v3,
        tone,
        long: z.boolean().optional(),
        thin: z.boolean().optional(),
        arrow: z.boolean().optional(),
        name: z.string().max(12).optional(),
      }),
    )
    .max(120),
  planes: z
    .array(
      z.object({
        p: v3,
        n: v3,
        tone: z.enum(["accent", "second", "third"]),
        name: z.string().max(16),
        pts: z.array(v3).min(3).max(12).optional(),
      }),
    )
    .max(20),
  marks: z.array(z.object({ at: v3, a: v3, b: v3, right: z.boolean() })).max(40),
});
export type LabFigure = z.infer<typeof labFigureSchema>;
