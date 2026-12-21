// Photos of the scanned cards of a paper exam ("Quét bài" keeps one picture per card with the
// paper). The teacher can save them all to this computer (one .zip, built here from links the
// server only signs) and then delete the pictures from the server. Only the pictures are
// removed: the students' papers, answers and scores are not touched.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, ImageOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { deletePaperScanPhotos, paperScanPhotos } from "@/lib/exam/paper.functions";

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

export function ScanPhotos({
  assignmentId,
  title,
  onClose,
}: {
  assignmentId: string;
  title: string;
  onClose: () => void;
}) {
  const list = useServerFn(paperScanPhotos);
  const remove = useServerFn(deletePaperScanPhotos);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function download() {
    setBusy("Đang lấy danh sách…");
    setError("");
    setNote("");
    try {
      const links = await list({ data: { assignmentId } });
      if (!links.length) {
        setNote("Không có ảnh phiếu nào được lưu.");
        return;
      }
      const { inParallel } = await import("@/lib/offline/offline");
      const { safeFileName, saveBlob, zipPapers } = await import("@/lib/offline/download");
      let got = 0;
      const files = await inParallel(links, 4, async (l, i) => {
        const res = await fetch(l.url);
        if (!res.ok) throw new Error(`Không tải được ảnh của ${l.studentName}`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        setBusy(`Đang tải ${++got}/${links.length}…`);
        const width = Math.max(2, String(links.length).length);
        return {
          name: `${String(i + 1).padStart(width, "0")} ${safeFileName(l.studentName)}.jpg`,
          bytes,
        };
      });
      saveBlob(
        zipPapers(files) as BlobPart,
        `${safeFileName(title)} - anh phieu.zip`,
        "application/zip",
      );
      setSaved(true);
      setNote(`Đã tải ${files.length} ảnh phiếu về máy (file .zip).`);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }

  async function wipe() {
    if (
      !window.confirm(
        saved
          ? "Xóa các ảnh phiếu đã quét khỏi máy chủ? Bài làm, đáp án và điểm của học sinh vẫn giữ nguyên."
          : "Bạn chưa tải ảnh về máy. Vẫn xóa ảnh phiếu khỏi máy chủ? Bài làm, đáp án và điểm của học sinh vẫn giữ nguyên.",
      )
    )
      return;
    setBusy("Đang xóa…");
    setError("");
    try {
      const r = await remove({ data: { assignmentId } });
      setNote(
        r.removed ? `Đã xóa ${r.removed} ảnh phiếu khỏi máy chủ.` : "Không còn ảnh nào để xóa.",
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Ảnh phiếu đã quét</DialogTitle>
        <DialogDescription>
          {title}: mỗi phiếu quét được lưu kèm một ảnh để xem lại. Tải về máy rồi xóa khỏi máy chủ
          cho đỡ nặng; chỉ xóa ảnh, không xóa bài làm hay điểm của học sinh.
        </DialogDescription>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void download()} disabled={!!busy}>
            <Download />{" "}
            {busy.startsWith("Đang tải") || busy.startsWith("Đang lấy")
              ? busy
              : "Tải ảnh về máy (.zip)"}
          </Button>
          <Button
            variant="outline"
            className="border-red-200 text-red-700 hover:bg-red-50"
            onClick={() => void wipe()}
            disabled={!!busy}
          >
            <ImageOff /> {busy === "Đang xóa…" ? busy : "Xóa ảnh khỏi máy chủ"}
          </Button>
        </div>
        {note && <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-800">{note}</p>}
        {error && <p className="error-note">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
