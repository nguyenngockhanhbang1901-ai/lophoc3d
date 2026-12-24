// What the exam screen reports from a paper running on the student's device.
import { z } from "zod";
import { studentAnswerSchema } from "./assignment";

/** ms since the attempt started */
const at = z.number().min(0).max(1e9);
const index = z.number().int().min(0).max(199);

export const localEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("answer"), at, index, answer: studentAnswerSchema }),
  z.object({
    type: z.literal("skip"),
    at,
    index,
    stepNo: z.number().int().min(0).max(800),
    answer: studentAnswerSchema.nullable(),
  }),
  z.object({
    type: z.literal("leave"),
    at,
    kind: z.enum(["fullscreen_exit", "tab_hidden", "window_blur"]),
    awayMs: z.number().min(0).max(1e9).nullable(),
  }),
  /** a question shown for the first time */
  z.object({ type: z.literal("open"), at, index }),
  z.object({ type: z.literal("finish"), at }),
]);
export type LocalEvent = z.infer<typeof localEventSchema>;

/** Events in one request (each takes a few database round trips). */
export const LOCAL_BATCH = 10;
