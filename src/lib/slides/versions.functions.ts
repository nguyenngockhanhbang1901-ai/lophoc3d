// Earlier copies of slide lessons: gzipped JSON in the private Storage bucket "lesson-versions"
// (made on first use, no schema change) at <owner>/<lesson>/<ms>.json.gz. Only the owner's server
// functions touch it.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { versionsToDrop, type Version } from "./versions";

const BUCKET = "lesson-versions";
const key = z
  .string()
  .regex(/^slides:[\w-]{1,80}$/)
  .transform((k) => k.replace(":", "_"));

async function bucket(make = false) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const s = supabaseAdmin.storage;
  if (make) {
    const { data } = await s.getBucket(BUCKET);
    if (!data) {
      const { error } = await s.createBucket(BUCKET, { public: false });
      if (error && !/already exists/i.test(error.message))
        throw new Error("Không tạo được kho lưu phiên bản");
    }
  }
  return s.from(BUCKET);
}
async function zip(text: string): Promise<ArrayBuffer> {
  return new Response(
    new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")),
  ).arrayBuffer();
}

async function times(folder: string): Promise<Version[]> {
  const { data } = await (await bucket()).list(folder, { limit: 1000 });
  return (data ?? [])
    .flatMap((f) => {
      const m = /^(\d{13})\.json\.gz$/.exec(f.name);
      return m
        ? [{ at: Number(m[1]), bytes: Number((f.metadata as { size?: number } | null)?.size ?? 0) }]
        : [];
    })
    .sort((a, b) => b.at - a.at);
}

export const keepLessonVersion = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({ key, title: z.string().max(200), content: z.string().min(2).max(8_000_000) }),
  )
  .handler(async ({ data, context }) => {
    const b = await bucket(true);
    const folder = `${context.userId}/${data.key}`;
    const { error } = await b.upload(
      `${folder}/${Date.now()}.json.gz`,
      await zip(JSON.stringify({ title: data.title, content: data.content })),
      { contentType: "application/gzip" },
    );
    if (error) throw new Error("Không lưu được phiên bản");
    const drop = versionsToDrop((await times(folder)).map((v) => v.at));
    if (drop.length) await b.remove(drop.map((t) => `${folder}/${t}.json.gz`));
    return { ok: true };
  });

export const listLessonVersions = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ key }))
  .handler(async ({ data, context }): Promise<Version[]> => times(`${context.userId}/${data.key}`));

/** The copy as text; the browser checks it like any lesson before showing it. */
export const readLessonVersion = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ key, at: z.number().int().positive() }))
  .handler(async ({ data, context }): Promise<{ title: string; content: string }> => {
    const { data: file } = await (
      await bucket()
    ).download(`${context.userId}/${data.key}/${data.at}.json.gz`);
    if (!file) throw new Error("Phiên bản này không còn");
    const text = await new Response(
      file.stream().pipeThrough(new DecompressionStream("gzip")),
    ).text();
    return JSON.parse(text) as { title: string; content: string };
  });
