// The standby site's own calls. Each refuses on the live site; all but the first need the owner.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { BUCKET_NAMES, TABLE_NAMES } from "@/lib/backup/backup";
import { requireOwner } from "@/lib/owner-middleware";

const server = () => import("./standby.server");

export const standbyTeacher = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      code: z.string().min(1).max(200),
      email: z.string().email().max(200),
      password: z.string().min(8).max(72),
      ids: z.array(z.string().uuid()).min(1).max(2),
    }),
  )
  .handler(async ({ data }) => {
    await (await server()).makeTeacher(data);
    return { ok: true };
  });

export const standbyWipe = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async () => {
    await (await server()).wipe();
    return { ok: true };
  });

export const standbyRows = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ table: z.enum(TABLE_NAMES), rows: z.string().max(4_200_000) }))
  .handler(async ({ data }) =>
    (await server()).putRows(
      data.table,
      z.array(z.record(z.unknown())).parse(JSON.parse(data.rows)),
    ),
  );

export const standbyFinish = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async () => (await server()).finish());

export const standbySlots = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      bucket: z.enum(BUCKET_NAMES),
      paths: z
        .array(
          z
            .string()
            .min(1)
            .max(1024)
            .refine((p) => !p.split("/").includes("..")),
        )
        .min(1)
        .max(30),
    }),
  )
  .handler(async ({ data }) => (await server()).uploadSlots(data.bucket, data.paths));

export const standbyPasswords = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      rows: z
        .array(z.object({ username: z.string().max(100), password: z.string().max(200) }))
        .max(100),
    }),
  )
  .handler(async ({ data }) => (await server()).putPasswords(data.rows));
