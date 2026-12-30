import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { inkSchema, keySchema, lineSchema, SOURCES } from "./ink";
import { modelSchema } from "./model";

const server = () => import("./ink.server");

export const listInkSources = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => (await server()).listSources(context.userId));

export const inkLinks = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      photos: z.array(z.object({ src: z.enum(SOURCES), path: z.string().max(300) })).max(200),
    }),
  )
  .handler(async ({ data, context }) => (await server()).linksFor(context.userId, data.photos));

export const readInk = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ key: keySchema }))
  .handler(async ({ data, context }) => (await server()).readInk(context.userId, data.key));

export const readInks = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ keys: z.array(keySchema).max(200) }))
  .handler(async ({ data, context }) => (await server()).readInks(context.userId, data.keys));

export const saveInk = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ key: keySchema, photo: inkSchema }))
  .handler(async ({ data, context }) =>
    (await server()).saveInk(context.userId, data.key, data.photo),
  );

export const readInkModel = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => (await server()).readModel(context.userId));

export const saveInkModel = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ model: modelSchema }))
  .handler(async ({ data, context }) => {
    await (await server()).saveModel(context.userId, data.model);
    return { ok: true };
  });

const lines = z.array(lineSchema).max(80);
/** What a marking request in the browser read on its photos ("Chấm bài viết tay"). */
export const saveGradedInk = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      items: z
        .array(z.object({ path: z.string().max(300), title: z.string().max(200), lines }))
        .max(24),
      by: z.string().max(40),
    }),
  )
  .handler(async ({ data, context }) => ({
    saved: await (await server()).saveGraded(context.userId, "mark", data.items, data.by),
  }));

/** The same for "Báo cáo bài tập" in the browser: photos by their ids. */
export const saveGradedHwInk = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      photos: z.array(z.object({ id: z.string().uuid(), lines })).max(24),
      by: z.string().max(40),
    }),
  )
  .handler(async ({ data, context }) => ({
    saved: await (await server()).saveGradedHw(context.userId, data.photos, data.by),
  }));

export const inkHwRef = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => (await server()).hwRef(context.userId, data.id));

export const oldInkReadings = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => (await server()).oldReadings(context.userId));

const markPath = z.string().max(300);
/** A photo of a paper was turned into a new file: its lines go with it. */
export const moveInk = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      from: markPath,
      to: markPath,
      quarters: z.number().int().min(0).max(3),
      /** the old photo's size, to tell lines that stood on their end */
      w: z.number().positive().max(20000),
      h: z.number().positive().max(20000),
    }),
  )
  .handler(async ({ data, context }) => ({
    moved: await (
      await server()
    ).moveInk(context.userId, data.from, data.to, data.quarters, {
      w: data.w,
      h: data.h,
    }),
  }));

/** Readings left behind by earlier photos of the same paper, turned before lines followed. */
export const inkOrphans = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ path: markPath }))
  .handler(async ({ data, context }) => (await server()).inkOrphans(context.userId, data.path));
