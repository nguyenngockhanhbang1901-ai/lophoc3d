// History of "Gọi tên": app-data <owner>/call-log/<class>.json (no schema change).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { callLogSchema, callSchema, withCall, type Call } from "./call-log";

const classOf = z.object({ classId: z.string().uuid() });
const file = (owner: string, classId: string) => `${owner}/call-log/${classId}.json`;

async function read(owner: string, classId: string): Promise<Call[]> {
  const { readKept } = await import("@/lib/kept/kept.server");
  const v = callLogSchema.safeParse(await readKept(file(owner, classId)));
  return v.success ? v.data : [];
}
async function write(owner: string, classId: string, log: Call[]) {
  const { writeKept, dropKept } = await import("@/lib/kept/kept.server");
  if (log.length) await writeKept(file(owner, classId), log);
  else await dropKept([file(owner, classId)]);
}

export const readCalls = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(classOf)
  .handler(({ data, context }) => read(context.userId, data.classId));

export const addCall = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(classOf.extend({ call: callSchema }))
  .handler(async ({ data, context }) => {
    await write(
      context.userId,
      data.classId,
      withCall(await read(context.userId, data.classId), data.call),
    );
    return { ok: true };
  });

/** One call taken out, or (no id) all of them. */
export const dropCalls = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(classOf.extend({ id: z.string().max(40).nullable() }))
  .handler(async ({ data, context }) => {
    const log = data.id === null ? [] : await read(context.userId, data.classId);
    await write(
      context.userId,
      data.classId,
      log.filter((c) => c.id !== data.id),
    );
    return { ok: true };
  });
