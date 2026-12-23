// "Thêm bài học": an empty lesson or one of the ready frames, named after a lesson of the book.
import { useMemo, useState } from "react";
import { OUTSIDE, lessonChoices } from "@/lib/exam/lessons11";
import { newSlideContent, type SlideContent } from "@/lib/slides/model";
import { TEMPLATES, fromTemplate } from "@/lib/slides/templates";
import { THEMES, applyTheme } from "@/lib/slides/theme";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { ThemeSwatch } from "./ThemePicker";

export function NewLessonDialog({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (title: string, content: SlideContent) => void;
}) {
  const [title, setTitle] = useState("");
  const [template, setTemplate] = useState(TEMPLATES[0]!.id);
  const [theme, setTheme] = useState(THEMES[0]!.id);
  const names = useMemo(() => lessonChoices([]).filter((n) => n !== OUTSIDE), []);
  const create = () => {
    const name = title.trim() || "Bài học mới";
    const t = TEMPLATES.find((x) => x.id === template);
    const base = t ? fromTemplate(t, name) : newSlideContent();
    const look = THEMES.find((x) => x.id === theme)!;
    onCreate(name, look.id === THEMES[0]!.id ? base : applyTheme(base, look));
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogTitle>Bài học mới</DialogTitle>
        <DialogDescription>
          Khung có sẵn các slide theo tiến trình dạy học; gợi ý nằm ở phần ghi chú của từng slide.
        </DialogDescription>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <label className="grid gap-1 text-sm">
            Tên bài
            <Input
              autoFocus
              list="bai-toan-11"
              placeholder="Gõ tên hoặc chọn bài trong Toán 11"
              value={title}
              maxLength={150}
              onChange={(e) => setTitle(e.target.value)}
            />
            <datalist id="bai-toan-11">
              {names.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </label>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-1 text-sm font-medium">Khung bài</legend>
            {[...TEMPLATES, { id: "trong", name: "Bài trống", about: "Một slide để tự soạn" }].map(
              (t) => (
                <label
                  key={t.id}
                  className={`cursor-pointer rounded-md border p-3 text-sm ${template === t.id ? "border-primary bg-primary/5" : ""}`}
                >
                  <input
                    type="radio"
                    name="khung"
                    className="mr-2"
                    checked={template === t.id}
                    onChange={() => setTemplate(t.id)}
                  />
                  <b>{t.name}</b>
                  <span className="mt-1 block text-xs text-muted-foreground">{t.about}</span>
                </label>
              ),
            )}
          </fieldset>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Bộ màu</legend>
            <div className="flex flex-wrap gap-2">
              {THEMES.map((t) => (
                <ThemeSwatch
                  key={t.id}
                  theme={t}
                  on={theme === t.id}
                  onPick={() => setTheme(t.id)}
                />
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit">Tạo bài</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
