// "Chấm bài viết tay": the teacher's marking jobs.
import { useEffect, useState } from "react";
import { PenLine, Plus, Trash2 } from "lucide-react";
import { listExamClasses } from "@/lib/exam/classes.functions";
import type { JobSummary } from "@/lib/marking/marking";
import { createMarking, deleteMarking, listMarking } from "@/lib/marking/marking.functions";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { MarkingRoom } from "./MarkingRoom";

const day = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const message = (e: unknown) =>
  e instanceof Error && e.message ? e.message : "Có lỗi, hãy thử lại";

export function MarkingHome() {
  const [list, setList] = useState<JobSummary[] | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  // the open job stays in the address, so a phone and a computer can share it
  const [open, setOpen] = useState<string | null>(() =>
    typeof window === "undefined" ? null : window.location.hash.slice(1) || null,
  );
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<JobSummary | null>(null);
  const [title, setTitle] = useState("");
  const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) return;
    listMarking()
      .then(setList)
      .catch((e) => setError(message(e)));
  }, [open]);
  useEffect(() => {
    listExamClasses()
      .then((c) => setClasses(c.filter((x) => !x.archived)))
      .catch(() => undefined);
  }, []);
  const go = (id: string | null) => {
    window.history.replaceState(null, "", id ? `#${id}` : window.location.pathname);
    setOpen(id);
  };
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  if (open) return <MarkingRoom key={open} id={open} onBack={() => go(null)} />;
  const nameOf = new Map(classes.map((c) => [c.id, c.name]));
  return (
    <div className="mx-auto grid max-w-4xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Chụp bài làm trên giấy, AI chấm cả trắc nghiệm lẫn tự luận theo đáp án của bạn, ghi dấu đỏ
          và lời phê lên bài. Bạn xem lại, sửa rồi trả cho học sinh.
        </p>
        <Button onClick={() => setAdding(true)}>
          <Plus />
          Bài chấm mới
        </Button>
      </div>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {!list && !error && <p className="text-muted-foreground">Đang tải…</p>}
      {list?.length === 0 && (
        <div className="grid justify-items-center gap-3 rounded-lg border border-dashed p-10 text-center">
          <PenLine className="size-8 text-primary" />
          <p>Chưa có bài chấm nào.</p>
        </div>
      )}
      {!!list?.length && (
        <ul className="divide-y rounded-lg border bg-card">
          {list.map((j) => (
            <li key={j.id} className="flex items-center gap-2 p-3">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => go(j.id)}>
                <span className="block truncate font-semibold">{j.title}</span>
                <span className="text-sm text-muted-foreground">
                  {[j.classId && nameOf.get(j.classId), day.format(j.at)]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
              <Button size="sm" onClick={() => go(j.id)}>
                Mở
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Xóa ${j.title}`}
                onClick={() => setDeleting(j)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-w-md">
          <DialogTitle>Bài chấm mới</DialogTitle>
          <DialogDescription>Chọn lớp để ghép đúng tên và trả bài vào tài khoản.</DialogDescription>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const { id } = await createMarking({
                  data: {
                    job: {
                      title: title.trim(),
                      classId: classId || null,
                      wishes: "",
                      model: "careful",
                      sheets: [],
                    },
                  },
                });
                setAdding(false);
                setTitle("");
                go(id);
              });
            }}
          >
            <label className="grid gap-1 text-sm">
              Tên bài
              <Input
                required
                maxLength={150}
                value={title}
                placeholder="Kiểm tra cuối kì 1"
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Lớp
              <select
                className="h-9 rounded-md border bg-background px-2"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
              >
                <option value="">Không chọn lớp</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <Button disabled={busy || !title.trim()}>{busy ? "Đang tạo…" : "Tạo"}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>Xóa “{deleting?.title}”?</DialogTitle>
          <DialogDescription>
            Ảnh bài làm và phần đã chấm bị xóa hẳn. Bài đã trả cho học sinh vẫn còn.
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setList(await deleteMarking({ data: { id: deleting!.id } }));
                  setDeleting(null);
                })
              }
            >
              Xóa
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
