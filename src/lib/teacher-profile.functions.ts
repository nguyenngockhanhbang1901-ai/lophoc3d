// Teacher avatar upload. The picture is already cropped and shrunk in the browser (square JPEG);
// the server stores it in a public Storage bucket made on first use (no schema change) and
// returns its URL, which the browser then saves in the teacher's own user metadata.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";

const BUCKET = "teacher-avatars";
const MAX_BYTES = 400_000;

async function ensureBucket() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.storage.getBucket(BUCKET);
  if (data) return;
  const { error } = await supabaseAdmin.storage.createBucket(BUCKET, {
    public: true,
    fileSizeLimit: MAX_BYTES,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  });
  if (error && !/already exists/i.test(error.message)) throw new Error("Không tạo được kho ảnh");
}

export const uploadTeacherAvatar = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      dataUrl: z
        .string()
        .max(Math.ceil((MAX_BYTES * 4) / 3) + 64)
        .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/),
    }),
  )
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [, type, b64] = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(data.dataUrl)!;
    const bytes = Buffer.from(b64!, "base64");
    if (!bytes.length || bytes.length > MAX_BYTES) throw new Error("Ảnh quá lớn (tối đa 400 KB)");
    await ensureBucket();
    const folder = context.userId;
    const ext = type === "jpeg" ? "jpg" : type;
    const path = `${folder}/${Date.now()}.${ext}`;
    const { error } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: `image/${type}`, upsert: false });
    if (error) throw new Error("Không tải ảnh lên được");
    // Keep only the newest picture of this teacher.
    const { data: old } = await supabaseAdmin.storage.from(BUCKET).list(folder, { limit: 100 });
    const stale = (old ?? []).map((f) => `${folder}/${f.name}`).filter((p) => p !== path);
    if (stale.length) await supabaseAdmin.storage.from(BUCKET).remove(stale);
    const { data: pub } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path);
    return { url: pub.publicUrl };
  });
