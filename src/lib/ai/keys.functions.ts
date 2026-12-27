import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { MAX_KEYS } from "./keys";

/** The keys kept with the account, the main one first. */
export const myAiKeys = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }): Promise<string[]> => {
    const m = await import("./keys.server");
    return m.readAiKeys(context.userId);
  });

export const saveMyAiKeys = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ keys: z.array(z.string().trim().min(1).max(256)).max(MAX_KEYS) }))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const m = await import("./keys.server");
    await m.writeAiKeys(context.userId, data.keys);
    return { ok: true };
  });
