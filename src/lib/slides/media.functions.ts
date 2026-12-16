// Pictures of slide lessons (PowerPoint import, uploads in the editor) live in the public Storage
// bucket "lesson-media" (made on first use, no schema change) at <owner>/<random id>.<ext>, and
// the lesson keeps only the picture's address, so a lesson with many pictures stays small. The
// address cannot be guessed; only someone given the lesson sees it. The browser uploads each file
// straight to Storage with a signed upload link from here.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";

import {
  LESSON_MEDIA_BUCKET,
  LESSON_MEDIA_EXT as TYPES,
  LESSON_MEDIA_TYPES,
  MAX_LESSON_MEDIA_BYTES,
  type LessonMediaType,
  type MediaUploadSlot,
} from "./media-store";

async function storage() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin.storage;
}

async function ensureBucket() {
  const s = await storage();
  const { data } = await s.getBucket(LESSON_MEDIA_BUCKET);
  if (data) return;
  const { error } = await s.createBucket(LESSON_MEDIA_BUCKET, {
    public: true,
    fileSizeLimit: MAX_LESSON_MEDIA_BYTES,
    allowedMimeTypes: LESSON_MEDIA_TYPES,
  });
  if (error && !/already exists/i.test(error.message)) throw new Error("Không tạo được kho ảnh");
}

/** One signed upload link (and the picture's future address) per file to send. */
export const lessonMediaUploads = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      files: z
        .array(
          z.object({
            type: z.enum(LESSON_MEDIA_TYPES as [LessonMediaType, ...LessonMediaType[]]),
            size: z.number().int().min(1).max(MAX_LESSON_MEDIA_BYTES),
          }),
        )
        .min(1)
        .max(200),
    }),
  )
  .handler(async ({ data, context }): Promise<MediaUploadSlot[]> => {
    await ensureBucket();
    const s = await storage();
    const out: MediaUploadSlot[] = [];
    for (const f of data.files) {
      const path = `${context.userId}/${crypto.randomUUID()}.${TYPES[f.type]}`;
      const { data: up, error } = await s
        .from(LESSON_MEDIA_BUCKET)
        .createSignedUploadUrl(path, { upsert: false });
      if (error || !up) throw new Error("Không tạo được đường gửi ảnh");
      const { data: pub } = s.from(LESSON_MEDIA_BUCKET).getPublicUrl(path);
      out.push({ path, token: up.token, url: pub.publicUrl });
    }
    return out;
  });
