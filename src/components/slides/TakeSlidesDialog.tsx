// "Lấy slide từ bài khác": tick slides of another lesson, they are copied after the open slide.
import { useState } from "react";
import { freshSlide } from "@/lib/slides/group";
import type { SlideLessonRow } from "@/lib/slides/storage";
import type { Slide } from "@/lib/slides/types";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { SlideCanvas } from "./SlideCanvas";

export function TakeSlidesDialog({
  lessons,
  onClose,
  onTake,
}: {
  lessons: SlideLessonRow[];
  onClose: () => void;
  onTake: (slides: Slide[]) => void;
}) {
  const [key, setKey] = useState(lessons[0]?.lesson_key ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  const lesson = lessons.find((l) => l.lesson_key === key);
  const slides = lesson?.content.activities.flatMap((a) => a.slides) ?? [];
  const chosen = slides.filter((s) => picked.includes(s.id));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col">
        <DialogTitle>Lấy slide từ bài khác</DialogTitle>
        <DialogDescription>
          Slide được chép vào sau slide đang mở. Bài gốc giữ nguyên.
        </DialogDescription>
        {lessons.length === 0 ? (
          <p className="text-sm text-muted-foreground">Bạn chưa có bài học nào khác.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <select
                aria-label="Bài học để lấy slide"
                className="entry-select !w-auto max-w-full"
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  setPicked([]);
                }}
              >
                {lessons.map((l) => (
                  <option key={l.lesson_key} value={l.lesson_key}>
                    {l.title}
                  </option>
                ))}
              </select>
              <Button
                variant="link"
                size="sm"
                onClick={() =>
                  setPicked(picked.length === slides.length ? [] : slides.map((s) => s.id))
                }
              >
                {picked.length === slides.length ? "Bỏ chọn hết" : "Chọn cả bài"}
              </Button>
            </div>
            <ol className="grid flex-1 grid-cols-2 gap-3 overflow-y-auto p-1 md:grid-cols-4">
              {slides.map((s, i) => {
                const on = picked.includes(s.id);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-label={`Slide ${i + 1}`}
                      className={`block w-full rounded-md border-2 p-0.5 text-left ${on ? "border-primary" : "border-transparent hover:border-muted-foreground/40"}`}
                      onClick={() =>
                        setPicked((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))
                      }
                    >
                      <SlideCanvas slide={s} step={999} lite />
                      <span className="text-xs text-muted-foreground">{i + 1}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Hủy
          </Button>
          <Button
            disabled={!chosen.length}
            onClick={() => onTake(chosen.map((s) => freshSlide(s)))}
          >
            Chép {chosen.length || ""} slide
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
