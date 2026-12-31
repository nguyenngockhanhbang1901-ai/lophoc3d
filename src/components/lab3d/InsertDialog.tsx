// Puts the figure on the stage into a slide lesson, as a slide of its own at the end.
import { useEffect, useState } from "react";
import { BookPlus, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { appendSlide, labSlide } from "@/lib/lab3d/slide";
import type { LabFigure } from "@/lib/lab3d/figure";
import type { View } from "@/lib/lab3d/draw";
import { listSlideLessons, loadSlideLesson, saveSlideLesson } from "@/lib/slides/storage";
import { randomId } from "@/lib/slides/types";

export function InsertDialog({
  userId,
  figure,
  view,
  title,
  onClose,
}: {
  userId: string;
  figure: LabFigure;
  view: View;
  title: string;
  onClose: () => void;
}) {
  const [name, setName] = useState(title);
  const [lessons, setLessons] = useState<{ key: string; title: string; slides: number }[] | null>(
    null,
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ key: string; title: string } | null>(null);
  useEffect(() => {
    let live = true;
    listSlideLessons(supabase, userId)
      .then(({ lessons }) => {
        if (live)
          setLessons(
            lessons
              .map((l) => ({
                key: l.lesson_key,
                title: l.title,
                slides: l.content.activities.reduce((n, a) => n + a.slides.length, 0),
              }))
              .reverse(),
          );
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [userId]);
  async function put(key: string) {
    setBusy(key);
    setError("");
    setDone(null);
    try {
      // read again: the lesson may have been changed since the list was made
      const row = await loadSlideLesson(supabase, userId, key);
      if (!row) throw new Error("Bài học không còn nữa");
      const content = appendSlide(row.content, labSlide(figure, view, name, randomId), randomId);
      if (!content) throw new Error("Bài học này đã đầy, hãy chọn bài khác");
      await saveSlideLesson(supabase, userId, { ...row, content });
      setDone({ key, title: row.title });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thêm được");
    } finally {
      setBusy("");
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogTitle>Đưa hình vào bài giảng</DialogTitle>
        <DialogDescription>
          Hình thành một trang mới ở cuối bài, xoay được khi trình chiếu. Nếu bài đang mở trong Soạn
          bài giảng, hãy đóng trang đó trước.
        </DialogDescription>
        <label className="grid gap-1 text-sm font-semibold">
          Tiêu đề trang
          <Input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </label>
        {error ? (
          <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : null}
        {done ? (
          <p
            className="flex flex-wrap items-center gap-2 rounded bg-green-50 px-3 py-2 text-sm text-green-800"
            role="status"
          >
            Đã thêm hình vào cuối bài “{done.title}”.
            <a
              className="inline-flex items-center gap-1 font-semibold underline"
              href={`/soan-bai?lesson=${encodeURIComponent(done.key)}`}
            >
              Mở Soạn bài giảng <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </p>
        ) : null}
        {lessons === null && !error ? (
          <p className="text-sm text-muted-foreground">Đang tải danh sách bài…</p>
        ) : null}
        {lessons && !lessons.length ? (
          <p className="text-sm text-muted-foreground">
            Chưa có bài nào. Hãy tạo một bài trong Soạn bài giảng trước.
          </p>
        ) : null}
        <ul className="grid gap-2">
          {lessons?.map((l) => (
            <li key={l.key} className="flex items-center gap-3 rounded-lg border p-2">
              <span className="min-w-0 flex-1">
                <b className="block truncate">{l.title}</b>
                <span className="text-xs text-muted-foreground">{l.slides} trang</span>
              </span>
              <Button size="sm" disabled={!!busy} onClick={() => void put(l.key)}>
                <BookPlus /> {busy === l.key ? "Đang thêm…" : "Thêm vào"}
              </Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
