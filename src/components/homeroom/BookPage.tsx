// Sổ chủ nhiệm: the teacher's books, one for each class and school year, and the template they
// are made from.
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, FilePen, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bookFrom, TEMPLATE_ID, yearsOf } from "@/lib/homeroom/book";
import { deleteBook, getBook, getBooks, saveBook } from "@/lib/homeroom/book.functions";
import { defaultTerms, vnToday } from "@/lib/homeroom/periods";
import { BookEditor } from "./BookEditor";
import { errorText, type HomeroomContext } from "./HomeroomFrame";

type Head = Awaited<ReturnType<typeof getBooks>>[number];

export function BookPage({ cls }: HomeroomContext) {
  const load = useServerFn(getBooks);
  const drop = useServerFn(deleteBook);
  const [books, setBooks] = useState<Head[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [error, setError] = useState("");
  const fetchAll = useCallback(async () => {
    try {
      setBooks(await load());
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [load]);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  if (open)
    return (
      <BookEditor
        key={open}
        id={open}
        onBack={() => {
          setOpen(null);
          void fetchAll();
        }}
      />
    );
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="site-title mr-auto text-2xl">Sổ chủ nhiệm</h1>
        <Button variant="outline" onClick={() => setOpen(TEMPLATE_ID)}>
          <FilePen />
          Sửa sổ mẫu
        </Button>
        <Button onClick={() => setMaking(true)}>
          <Plus />
          Tạo sổ mới
        </Button>
      </div>
      {error && <p className="error-note">{error}</p>}
      {!books ? (
        !error && <p className="text-muted-foreground">Đang tải…</p>
      ) : books.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((b) => (
            <li key={b.id} className="site-card grid gap-2 p-4">
              <button
                type="button"
                className="flex items-start gap-3 text-left"
                onClick={() => setOpen(b.id)}
              >
                <BookOpen className="mt-1 h-5 w-5 shrink-0 text-primary" />
                <span className="min-w-0">
                  <b className="block break-words">{b.name}</b>
                  <span className="text-sm text-muted-foreground">
                    Lớp {b.className}, năm học {b.schoolYear}
                  </span>
                  {b.updatedAt && (
                    <span className="block text-xs text-muted-foreground">
                      Sửa lần cuối{" "}
                      {new Date(b.updatedAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                  )}
                </span>
              </button>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => setOpen(b.id)}>
                  Mở sổ
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto text-destructive"
                  onClick={() => {
                    if (!confirm(`Xóa sổ "${b.name}"? Không lấy lại được.`)) return;
                    drop({ data: { id: b.id } }).then(fetchAll, (e) => setError(errorText(e)));
                  }}
                >
                  <Trash2 />
                  Xóa
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="site-card grid justify-items-center gap-3 p-8 text-center">
          <p>
            Chưa có sổ nào. Sổ mới lấy nội dung từ sổ mẫu, tự điền ngày từng tuần của năm học và
            danh sách học sinh.
          </p>
          <Button onClick={() => setMaking(true)}>
            <Plus />
            Tạo sổ cho lớp {cls.name}
          </Button>
        </div>
      )}
      {making && (
        <NewBook
          cls={cls}
          onClose={() => setMaking(false)}
          onMade={(id) => {
            setMaking(false);
            setOpen(id);
          }}
        />
      )}
    </div>
  );
}

function NewBook({
  cls,
  onClose,
  onMade,
}: {
  cls: HomeroomContext["cls"];
  onClose: () => void;
  onMade: (id: string) => void;
}) {
  const template = useServerFn(getBook);
  const save = useServerFn(saveBook);
  const terms = defaultTerms(vnToday());
  const y = Number(terms.yearStart.slice(0, 4));
  const own = yearsOf(cls.schoolYear);
  const [className, setClassName] = useState(cls.name);
  const [year, setYear] = useState(own ? `${own[0]}-${own[1]}` : `${y}-${y + 1}`);
  const [teacher, setTeacher] = useState("");
  const [linked, setLinked] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const years = yearsOf(year);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Tạo sổ chủ nhiệm mới</DialogTitle>
        <DialogDescription>
          Lấy nội dung từ sổ mẫu. Sửa sổ này không làm đổi sổ mẫu và các sổ khác.
        </DialogDescription>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!years) return;
            setBusy(true);
            setError("");
            void (async () => {
              try {
                const tpl = await template({ data: { id: TEMPLATE_ID } });
                // the class's own dates when they are of this school year
                const s = cls.settings;
                const mine = linked && s.yearStart?.startsWith(`${years[0]}`);
                const book = bookFrom(tpl, {
                  id: crypto.randomUUID(),
                  classId: linked ? cls.id : null,
                  className: className.trim(),
                  schoolYear: year,
                  teacher: teacher.trim() || tpl.teacher,
                  name: `Sổ chủ nhiệm ${className.trim()} (${years[0]}-${years[1]})`,
                  from: (mine && s.yearStart) || `${years[0]}-09-05`,
                  to: (mine && s.yearEnd) || `${years[1]}-05-31`,
                });
                await save({ data: { book } });
                onMade(book.id);
              } catch (x) {
                setError(errorText(x));
                setBusy(false);
              }
            })();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="b-class">Lớp</Label>
              <Input
                id="b-class"
                maxLength={40}
                value={className}
                onChange={(e) => setClassName(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="b-year">Năm học</Label>
              <Input
                id="b-year"
                placeholder="2026-2027"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </div>
          </div>
          {!years && <p className="text-xs text-destructive">Năm học ghi dạng 2026-2027</p>}
          <div className="grid gap-1.5">
            <Label htmlFor="b-teacher">Giáo viên chủ nhiệm</Label>
            <Input
              id="b-teacher"
              maxLength={100}
              value={teacher}
              placeholder="Để trống thì lấy tên trong sổ mẫu"
              onChange={(e) => setTeacher(e.target.value)}
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={linked}
              onChange={(e) => setLinked(e.target.checked)}
            />
            Lấy số liệu từ lớp {cls.name} trên web. Bỏ chọn nếu làm sổ của năm cũ, tự ghi tay.
          </label>
          {error && <p className="error-note">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Hủy
            </Button>
            <Button disabled={busy || !years || !className.trim()}>
              {busy ? "Đang tạo…" : "Tạo sổ"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
