// "Lịch sử": earlier copies of the open lesson, looked at before one is brought back.
import { useEffect, useState } from "react";
import { allSlides, parseSlideContent, type SlideContent } from "@/lib/slides/model";
import { listLessonVersions, readLessonVersion } from "@/lib/slides/versions.functions";
import type { Version } from "@/lib/slides/versions";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { SlideCanvas } from "./SlideCanvas";

const when = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

export function VersionsDialog({
  lessonKey,
  onClose,
  onRestore,
  onCopy,
}: {
  lessonKey: string;
  onClose: () => void;
  onRestore: (c: SlideContent) => void;
  onCopy: (title: string, c: SlideContent) => void;
}) {
  const [list, setList] = useState<Version[] | null>(null);
  const [open, setOpen] = useState<{ at: number; title: string; content: SlideContent } | null>(
    null,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(0);
  useEffect(() => {
    listLessonVersions({ data: { key: lessonKey } })
      .then(setList)
      .catch((e) => setError(message(e)));
  }, [lessonKey]);
  const look = async (at: number) => {
    setBusy(at);
    setError("");
    try {
      const v = await readLessonVersion({ data: { key: lessonKey, at } });
      const content = parseSlideContent(JSON.parse(v.content));
      if (!content) throw new Error("Phiên bản này không đọc được");
      setOpen({ at, title: v.title, content });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(0);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col">
        <DialogTitle>Lịch sử của bài</DialogTitle>
        <DialogDescription>
          Web tự giữ một bản trước khi bạn sửa và cứ 15 phút khi đang soạn. Giữ 12 bản mới nhất và
          mỗi ngày một bản trong 20 ngày trước đó.
        </DialogDescription>
        {error && <p className="error-note">{error}</p>}
        <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[220px_1fr]">
          <ul className="overflow-y-auto rounded-md border">
            {!list && !error && <li className="p-3 text-sm text-muted-foreground">Đang tải…</li>}
            {list?.length === 0 && (
              <li className="p-3 text-sm text-muted-foreground">
                Chưa có bản nào. Bản đầu tiên được giữ khi bạn sửa bài.
              </li>
            )}
            {list?.map((v) => (
              <li key={v.at}>
                <button
                  type="button"
                  className={`w-full px-3 py-2 text-left text-sm hover:bg-muted ${open?.at === v.at ? "bg-primary/10 font-semibold" : ""}`}
                  onClick={() => void look(v.at)}
                >
                  {when.format(v.at)}
                  {busy === v.at && " …"}
                </button>
              </li>
            ))}
          </ul>
          <div className="min-h-0 overflow-y-auto">
            {open ? (
              <ol className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {allSlides(open.content).map((s, i) => (
                  <li key={s.id} className="text-xs text-muted-foreground">
                    <SlideCanvas slide={s} step={999} lite />
                    {i + 1}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Chọn một bản để xem trước.
              </p>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
          <Button
            variant="outline"
            disabled={!open}
            onClick={() => open && onCopy(`${open.title} (bản cũ)`, open.content)}
          >
            Mở thành bài riêng
          </Button>
          <Button disabled={!open} onClick={() => open && onRestore(open.content)}>
            Lấy lại bản này
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
