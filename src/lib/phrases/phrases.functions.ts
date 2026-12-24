import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { FIRST_PHRASES, phrasesSchema } from "./phrases";

const kept = () => import("@/lib/kept/kept.server");
const file = (owner: string) => `${owner}/phrases.json`;

export const getPhrases = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => {
    const r = phrasesSchema.safeParse(await (await kept()).readKept(file(context.userId)));
    return { phrases: r.success ? r.data : FIRST_PHRASES };
  });

export const setPhrases = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ phrases: phrasesSchema }))
  .handler(async ({ data, context }) => {
    await (await kept()).writeKept(file(context.userId), data.phrases);
    return { phrases: data.phrases };
  });
