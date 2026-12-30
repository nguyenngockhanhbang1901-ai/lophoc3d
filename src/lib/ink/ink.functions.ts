import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { inkSchema, keySchema, SOURCES } from "./ink";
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
