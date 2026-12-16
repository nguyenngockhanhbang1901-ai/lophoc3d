// "Nhập từ PowerPoint": read a .pptx in the browser, show every slide as it will look on the web
// with a report of what changed, then send its pictures to the lessons' picture store and hand
// the finished lesson to the editor. Nothing is saved before "Lưu thành bài giảng".
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileUp, TriangleAlert } from "lucide-react";
import type { ImportResult, PptxMedia } from "@/lib/slides/pptx/convert";
import { lessonMediaUploads } from "@/lib/slides/media.functions";
import type { SlideContent } from "@/lib/slides/types";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { SlideCanvas } from "./SlideCanvas";
import { uploadLessonImages } from "./media-files";

const MAX_FILE = 100 * 1024 * 1024;
const MEDIA_PREFIX = "pptx:";

/** Every picture address in a lesson changed by `fn` (elements and backgrounds). */
export function mapPictures(content: SlideContent, fn: (src: string) => string): SlideContent {
  return {
    ...content,
    activities: content.activities.map((a) => ({
      ...a,
      slides: a.slides.map((s) => ({
        ...s,
        ...(s.bg?.image ? { bg: { ...s.bg, image: fn(s.bg.image) } } : {}),
        elements: s.elements.map((e) => (e.src ? { ...e, src: fn(e.src) } : e)),
      })),
    })),
  };
}

/** Large pictures are made smaller (≤ 1920 px, WebP) before they are sent; small ones go as they are. */
async function shrink(m: PptxMedia): Promise<Blob> {
  const raw = new Blob([m.bytes as BlobPart], { type: m.mime });
  if (m.mime === "image/gif" || (m.bytes.length < 700_000 && m.mime !== "image/bmp")) return raw;
  try {
    const bmp = await createImageBitmap(raw);
    const scale = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const out = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/webp", 0.85));
    return out && out.type === "image/webp" && out.size < raw.size ? out : raw;
  } catch {
    return raw;
  }
}

export function ImportPptxDialog({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (title: string, content: SlideContent) => void;
}) {
  const slots = useServerFn(lessonMediaUploads);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const urls = useRef<string[]>([]);

  // pictures shown from the file itself until they are sent
  const preview = useMemo(() => {
    if (!result) return null;
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    const local = new Map(
      result.media.map((m) => {
        const u = URL.createObjectURL(new Blob([m.bytes as BlobPart], { type: m.mime }));
        urls.current.push(u);
        return [`${MEDIA_PREFIX}${m.path}`, u];
      }),
    );
    return mapPictures(result.content, (s) => local.get(s) ?? s);
  }, [result]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function read(f: File) {
    setFile(f);
    setResult(null);
    setError("");
    if (!/\.pptx$/i.test(f.name)) {
      setError(
        /\.ppt$/i.test(f.name)
          ? "File .ppt cũ: hãy mở bằng PowerPoint, chọn Lưu thành (Save As) dạng .pptx rồi gửi lại."
          : "Hãy chọn file PowerPoint .pptx",
      );
      return;
    }
    if (f.size > MAX_FILE) {
      setError(
        "File lớn hơn 100 MB. Hãy nén ảnh trong PowerPoint (Compress Pictures) rồi thử lại.",
      );
      return;
    }
    setBusy(true);
    setProgress("Đang đọc file…");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      // let the page draw "Đang đọc" before the work starts
      await new Promise((r) => setTimeout(r, 30));
      const { importPptx } = await import("@/lib/slides/pptx/convert");
      const r = importPptx(bytes, f.name);
      setResult(r);
      setTitle(r.title);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được file");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  async function save() {
    if (!result) return;
    setBusy(true);
    setError("");
    try {
      let content = result.content;
      if (result.media.length) {
        setProgress(`Đang chuẩn bị ${result.media.length} ảnh…`);
        const blobs: Blob[] = [];
        for (const m of result.media) blobs.push(await shrink(m));
        const addresses = await uploadLessonImages(
          blobs,
          (files) => slots({ data: { files } }),
          (done, total) => setProgress(`Đang gửi ảnh ${done}/${total}…`),
        );
        const byKey = new Map(
          result.media.map((m, i) => [`${MEDIA_PREFIX}${m.path}`, addresses[i] ?? ""]),
        );
        content = mapPictures(content, (s) => byKey.get(s) ?? s);
      }
      onImported(title.trim() || "Bài giảng", content);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được, hãy thử lại");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  const slides = preview?.activities.flatMap((a) => a.slides.map((s) => ({ s, a: a.title }))) ?? [];
  const dropped = result ? Object.entries(result.report.dropped) : [];
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[94vh] max-w-5xl flex-col gap-3">
        <DialogTitle>Nhập bài giảng từ PowerPoint</DialogTitle>
        <DialogDescription>
          Chọn file .pptx. Web chuyển từng slide thành bài giảng số: chữ, công thức, hình vẽ, ảnh,
          bảng, nền; mọi hiệu ứng xuất hiện thành hiệu ứng chung của web (bấm Enter để hiện) theo
          đúng thứ tự trong PowerPoint. Sau khi lưu vẫn sửa được mọi thứ trên web.
        </DialogDescription>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
            <FileUp size={16} />
            {file ? file.name : "Chọn file PowerPoint (.pptx)"}
            <input
              type="file"
              accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void read(f);
                e.target.value = "";
              }}
            />
          </label>
          {progress && <span className="text-sm text-muted-foreground">{progress}</span>}
        </div>
        {error && <p className="error-note">{error}</p>}

        {result && preview && (
          <>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="grid gap-1 text-sm">
                <span className="font-medium">Tên bài giảng</span>
                <Input value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <p className="text-sm text-muted-foreground">
                {result.report.slides} slide · {result.report.elements} phần tử ·{" "}
                {result.report.pictures} ảnh · {result.report.formulas} công thức
              </p>
            </div>
            {(dropped.length > 0 || result.report.fonts.length > 0) && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                <p className="flex items-center gap-1 font-medium">
                  <TriangleAlert size={14} /> Khác với PowerPoint
                </p>
                <ul className="ml-5 list-disc">
                  {dropped.map(([what, n]) => (
                    <li key={what}>
                      {what}: {n}
                    </li>
                  ))}
                  {result.report.fonts.length > 0 && (
                    <li>
                      Phông chữ dùng trong file: {result.report.fonts.join(", ")}. Máy nào không có
                      phông này sẽ hiện bằng phông gần nhất.
                    </li>
                  )}
                </ul>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <ol className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-4">
                {slides.map(({ s }, i) => (
                  <li key={s.id} className="text-xs">
                    <SlideCanvas slide={s} step={999} />
                    <span className="text-muted-foreground">Slide {i + 1}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                Hủy
              </Button>
              <Button type="button" disabled={busy} onClick={() => void save()}>
                {busy ? "Đang lưu…" : "Lưu thành bài giảng"}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
