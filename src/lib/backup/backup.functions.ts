// "Sao lưu" for the browser. Every call checks that the owner of the site asks; nothing is written.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { BUCKET_NAMES, TABLE_NAMES } from "./backup";

const server = () => import("./backup.server");
const bucket = z.enum(BUCKET_NAMES);
const path = z
  .string()
  .max(1024)
  .refine((p) => !p.split("/").includes(".."), "Đường dẫn không hợp lệ");

export const backupList = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bucket, cursor: z.string().max(4000).optional() }))
  .handler(async ({ data }) => (await server()).listFlat(data.bucket, data.cursor));

export const backupFolders = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bucket, folders: z.array(path).min(1).max(20) }))
  .handler(async ({ data }) => (await server()).listFolders(data.bucket, data.folders));

export const backupLinks = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bucket, paths: z.array(path).min(1).max(100) }))
  .handler(async ({ data }) => (await server()).linksTo(data.bucket, data.paths));

export const backupRows = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ table: z.enum(TABLE_NAMES), from: z.number().int().min(0) }))
  .handler(async ({ data }) => (await server()).readRows(data.table, data.from));
