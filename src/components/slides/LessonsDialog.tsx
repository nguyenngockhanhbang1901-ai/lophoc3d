// "Bài của tôi": every slide lesson by folder, with how far each class has got.
import { useMemo, useState } from "react";
import { Copy, FolderInput, Plus, Trash2 } from "lucide-react";
import { nameKey } from "@/lib/exam/accounts";
import { countSlides } from "@/lib/slides/model";
import type { SlideLessonRow } from "@/lib/slides/storage";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";

const NONE = "Chưa xếp thư mục";
const day = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

export function LessonsDialog({
  lessons,
  activeKey,
  onOpen,
  onNew,
  onCopy,
  onDelete,
  onMove,
  onClose,
}: {
  lessons: SlideLessonRow[];
  activeKey: string | null;
  onOpen: (key: string) => void;
  onNew: () => void;
  onCopy: (row: SlideLessonRow) => void;
  onDelete: (row: SlideLessonRow) => void;
  onMove: (row: SlideLessonRow, folder: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [moving, setMoving] = useState<string | null>(null);
  const [folder, setFolder] = useState("");
  const folders = useMemo(
    () =>
      [
        ...new Set(lessons.map((l) => l.content.folder?.trim()).filter((f): f is string => !!f)),
      ].sort((a, b) => a.localeCompare(b, "vi", { numeric: true })),
    [lessons],
  );
  const found = lessons.filter((l) =>
    nameKey(`${l.title} ${l.content.folder ?? ""}`).includes(nameKey(search)),
  );
  const groups = [...folders, ""]
    .map((f) => ({
      name: f || NONE,
      rows: found
        .filter((l) => (l.content.folder?.trim() ?? "") === f)
        .sort((a, b) => a.title.localeCompare(b.title, "vi", { numeric: true })),
    }))
    .filter((g) => g.rows.length);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-3xl flex-col">
        <DialogTitle>Bài của tôi ({lessons.length})</DialogTitle>
        <DialogDescription>
          Xếp bài vào thư mục theo chương hoặc theo lớp. Dòng nhỏ cho biết lớp nào đã dạy tới đâu.
        </DialogDescription>
        <div className="flex gap-2">
          <Input
            aria-label="Tìm bài"
            placeholder="Tìm tên bài hoặc thư mục"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button onClick={onNew}>
            <Plus />
            Bài mới
          </Button>
        </div>
        <datalist id="thu-muc-bai">
          {folders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        <div className="min-h-40 flex-1 overflow-y-auto">
          {groups.map((g) => (
            <section key={g.name} className="mb-4">
              <h3 className="sticky top-0 bg-background py-1 text-sm font-semibold text-muted-foreground">
                {g.name} ({g.rows.length})
              </h3>
              <ul className="divide-y rounded-md border">
                {g.rows.map((l) => (
                  <li key={l.lesson_key} className="p-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        className={`min-w-0 flex-1 rounded p-1 text-left hover:bg-muted ${l.lesson_key === activeKey ? "font-semibold text-primary" : ""}`}
                        onClick={() => onOpen(l.lesson_key)}
                      >
                        {l.title}
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          {countSlides(l.content)} slide
                        </span>
                      </button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Xếp thư mục ${l.title}`}
                        title="Xếp vào thư mục"
                        onClick={() => {
                          setMoving(moving === l.lesson_key ? null : l.lesson_key);
                          setFolder(l.content.folder ?? "");
                        }}
                      >
                        <FolderInput />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Nhân bản ${l.title}`}
                        title="Nhân bản bài"
                        onClick={() => onCopy(l)}
                      >
                        <Copy />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Xóa ${l.title}`}
                        title="Xóa bài"
                        onClick={() => onDelete(l)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    {moving === l.lesson_key && (
                      <form
                        className="mt-1 flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          onMove(l, folder.trim());
                          setMoving(null);
                        }}
                      >
                        <Input
                          autoFocus
                          list="thu-muc-bai"
                          aria-label="Tên thư mục"
                          placeholder="Tên thư mục, ví dụ Chương V. Để trống là bỏ khỏi thư mục"
                          className="h-8"
                          maxLength={100}
                          value={folder}
                          onChange={(e) => setFolder(e.target.value)}
                        />
                        <Button size="sm" type="submit">
                          Xếp
                        </Button>
                      </form>
                    )}
                    {!!l.content.taught?.length && (
                      <p className="px-1 text-xs text-muted-foreground">
                        {l.content.taught
                          .map((t) => `${t.name}: tới slide ${t.n} (${day(t.day)})`)
                          .join(" · ")}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!groups.length && (
            <p className="p-6 text-center text-sm text-muted-foreground">Không có bài nào khớp.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
