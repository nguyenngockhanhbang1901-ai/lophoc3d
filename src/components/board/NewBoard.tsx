// A new "Sửa bài": read an exam file (or an exam already given), look the questions over, start.
import { useEffect, useState } from "react";
import { ArrowUpToLine, FileUp, Scissors, Trash2 } from "lucide-react";
import { listAssignments, type AssignmentSummary } from "@/lib/exam/assignments.functions";
import { MAX_ITEMS, type BoardItem } from "@/lib/board/board";
import { boardFromAssignment, createBoard } from "@/lib/board/board.functions";
import {
  drawn,
  readExamFiles,
  storePictures,
  type DraftItem,
  type SheetPage,
} from "@/lib/board/read-file";
import { QuestionView } from "../exam/ExamMath";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { CutPages } from "./CutPages";

const message = (e: unknown) =>
  e instanceof Error && e.message ? e.message : "Có lỗi, hãy thử lại";

export function NewBoard({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<(DraftItem | BoardItem)[] | null>(null);
  const [pages, setPages] = useState<SheetPage[]>([]);
  const [cutting, setCutting] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [given, setGiven] = useState<AssignmentSummary[] | null>(null);
  const [hardFirst, setHardFirst] = useState(false);

  useEffect(() => {
    listAssignments()
      .then((r) => setGiven(r.assignments.filter((a) => a.finishedCount > 0)))
      .catch(() => setGiven([]));
  }, []);

  const list = hardFirst
    ? [...(items ?? [])].sort((a, b) => (b.wrong ?? -1) - (a.wrong ?? -1))
    : (items ?? []);

  const run = async (text: string, fn: () => Promise<void>) => {
    setError("");
    setBusy(text);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const choose = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    void run("Đang đọc đề…", async () => {
      const r = await readExamFiles(files, setBusy);
      setTitle(r.title);
      setItems(r.items);
      setPages(r.pages);
      setCutting(!r.items.length);
    });
  };
  const pick = (id: string) => {
    const a = given?.find((x) => x.id === id);
    if (!a) return;
    void run("Đang lấy đề và kết quả của lớp…", async () => {
      setItems(await boardFromAssignment({ data: { assignmentId: id } }));
      setTitle(`Sửa ${a.title}`.slice(0, 150));
      setPages([]);
      setCutting(false);
      setHardFirst(false);
    });
  };
  const start = () =>
    void run("Đang lưu…", async () => {
      const ready = await storePictures(list, setBusy);
      const { id } = await createBoard({
        data: { title: title.trim() || "Sửa bài", items: ready },
      });
      onCreated(id);
    });
  const patch = (id: string, fn: (i: DraftItem | BoardItem) => DraftItem | BoardItem) =>
    setItems((l) => l?.map((i) => (i.id === id ? fn(i) : i)) ?? null);

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[94vh] max-w-5xl flex-col">
        <DialogTitle>Bài sửa mới</DialogTitle>
        <DialogDescription>
          Word: tách câu, giữ công thức. PDF: tự cắt từng câu theo “Câu 1, Câu 2…”. Ảnh chụp hoặc
          bản scan: bạn kéo khung quanh từng câu.
        </DialogDescription>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-primary px-3 py-2 font-medium text-primary-foreground">
            <FileUp size={16} />
            Chọn file đề
            <input
              type="file"
              className="sr-only"
              multiple
              accept=".docx,.pdf,image/*"
              disabled={!!busy}
              onChange={(e) => {
                choose(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <span className="text-muted-foreground">hoặc</span>
          <select
            aria-label="Lấy từ đề đã cho làm"
            className="entry-select !w-auto max-w-full"
            value=""
            disabled={!!busy || !given?.length}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">
              {given === null
                ? "Đang tải đề đã giao…"
                : given.length
                  ? "Lấy đề học sinh đã làm (có % làm sai)"
                  : "Chưa có đề nào học sinh đã làm"}
            </option>
            {given?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} · {a.className}
              </option>
            ))}
          </select>
        </div>
        {busy && (
          <p role="status" className="text-sm text-muted-foreground">
            {busy}
          </p>
        )}
        {error && (
          <p className="error-note" role="alert">
            {error}
          </p>
        )}
        {items && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Input
                className="max-w-sm"
                aria-label="Tên bài sửa"
                maxLength={150}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <span>{items.length} câu</span>
              {pages.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => setCutting(!cutting)}>
                  <Scissors />
                  {cutting ? "Đóng trang đề" : "Cắt thêm câu từ trang đề"}
                </Button>
              )}
              {items.some((i) => i.wrong !== null) && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={hardFirst}
                    onChange={(e) => setHardFirst(e.target.checked)}
                  />
                  Câu sai nhiều lên trước
                </label>
              )}
            </div>
            <div
              className={`grid min-h-0 flex-1 gap-4 ${cutting ? "grid-rows-2 md:grid-cols-2 md:grid-rows-1" : ""}`}
            >
              {cutting && (
                <div className="min-h-0 overflow-y-auto">
                  <p className="mb-2 text-sm font-medium">
                    Kéo chuột (hoặc ngón tay) thành khung quanh từng câu.
                  </p>
                  <CutPages
                    pages={pages}
                    onCut={(src) =>
                      setItems((l) => {
                        const list = l ?? [];
                        return [...list, drawn(`Câu ${list.length + 1}`, [src])];
                      })
                    }
                  />
                </div>
              )}
              <ol className="grid min-h-0 content-start gap-3 overflow-y-auto pr-1">
                {list.map((i, n) => (
                  <li key={i.id} className="rounded-lg border p-3">
                    <div className="mb-2 flex items-center gap-2">
                      <Input
                        aria-label={`Tên câu thứ ${n + 1}`}
                        className="h-8 w-32"
                        maxLength={60}
                        value={i.label}
                        onChange={(e) => patch(i.id, (x) => ({ ...x, label: e.target.value }))}
                      />
                      {i.wrong !== null && (
                        <span className="text-sm text-red-700">{i.wrong}% làm sai</span>
                      )}
                      <span className="flex-1" />
                      {n > 0 && !i.body && !items[n - 1]!.body && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Hai phần của cùng một câu: ghép lại"
                          onClick={() =>
                            setItems(
                              items
                                .map((x, k) =>
                                  k === n - 1
                                    ? {
                                        ...x,
                                        pictures: [...x.pictures, ...i.pictures].slice(0, 12),
                                        solution: [...x.solution, ...i.solution].slice(0, 12),
                                      }
                                    : x,
                                )
                                .filter((x) => x.id !== i.id),
                            )
                          }
                        >
                          <ArrowUpToLine />
                          Ghép với câu trên
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Bỏ ${i.label}`}
                        onClick={() => setItems(items.filter((x) => x.id !== i.id))}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    {i.body && <QuestionView body={i.body} showAnswer />}
                    {i.pictures.map((p) => (
                      <img key={p} src={p} alt={i.label} className="max-w-full bg-white" />
                    ))}
                    {i.solution.length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Có lời giải kèm theo, chỉ hiện khi bạn bấm “Hiện đáp án”.
                      </p>
                    )}
                  </li>
                ))}
                {!items.length && (
                  <li className="p-6 text-center text-sm text-muted-foreground">
                    Chưa có câu nào. Kéo khung quanh từng câu ở trang đề.
                  </li>
                )}
              </ol>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" disabled={!!busy} onClick={onClose}>
                Hủy
              </Button>
              <Button
                disabled={
                  !!busy ||
                  !items.length ||
                  items.length > MAX_ITEMS ||
                  items.some((i) => !i.label.trim())
                }
                onClick={start}
              >
                Mở bảng sửa bài
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
