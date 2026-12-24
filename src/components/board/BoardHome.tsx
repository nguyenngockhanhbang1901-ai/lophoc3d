// "Bảng viết và sửa bài": a blank board for any lesson, or a board beside the questions of an exam.
import { useEffect, useState } from "react";
import { FileUp, Pencil, Presentation, Trash2 } from "lucide-react";
import type { BoardItem, BoardState, BoardSummary } from "@/lib/board/board";
import {
  createBoard,
  deleteBoard,
  listBoards,
  readBoard,
  renameBoard,
} from "@/lib/board/board.functions";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { BoardShow } from "./BoardShow";
import { NewBoard } from "./NewBoard";
import "./board.css";

const when = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const message = (e: unknown) =>
  e instanceof Error && e.message ? e.message : "Có lỗi, hãy thử lại";

export function BoardHome() {
  const [list, setList] = useState<BoardSummary[] | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [asking, setAsking] = useState<{ row: BoardSummary; act: "delete" | "rename" } | null>(
    null,
  );
  const [name, setName] = useState("");
  const [open, setOpen] = useState<{
    id: string;
    title: string;
    items: BoardItem[];
    state: BoardState;
    share: string | null;
    classes: string[];
  } | null>(null);

  const refresh = () =>
    listBoards()
      .then(setList)
      .catch((e) => setError(message(e)));
  useEffect(() => void refresh(), []);

  const start = async (id: string) => {
    setError("");
    setBusy(id);
    try {
      setOpen({ id, ...(await readBoard({ data: { id } })) });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const blank = async () => {
    setError("");
    setBusy("blank");
    try {
      const { id } = await createBoard({
        data: { title: `Bảng viết ngày ${when.format(Date.now())}`, items: [] },
      });
      setOpen({ id, ...(await readBoard({ data: { id } })) });
      void refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const settle = async () => {
    const a = asking;
    if (!a) return;
    setAsking(null);
    setError("");
    try {
      setList(
        a.act === "delete"
          ? await deleteBoard({ data: { id: a.row.id } })
          : await renameBoard({ data: { id: a.row.id, title: name.trim() } }),
      );
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Mở bảng trắng để dạy bất cứ bài gì, hoặc đưa đề lên để sửa từng câu. Học sinh xem trực
          tiếp và xem lại bằng link.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={!!busy}
          className="flex items-center gap-4 rounded-xl border-2 border-primary bg-primary/5 p-4 text-left hover:bg-primary/10 disabled:opacity-60"
          onClick={() => void blank()}
        >
          <Presentation className="size-9 shrink-0 text-primary" />
          <span>
            <b className="block text-lg">{busy === "blank" ? "Đang mở bảng…" : "Mở bảng trắng"}</b>
            <span className="text-sm text-muted-foreground">
              Vào viết ngay, dùng cho mọi bài dạy. Không cần gửi đề.
            </span>
          </span>
        </button>
        <button
          type="button"
          disabled={!!busy}
          className="flex items-center gap-4 rounded-xl border p-4 text-left hover:bg-muted disabled:opacity-60"
          onClick={() => setAdding(true)}
        >
          <FileUp className="size-9 shrink-0 text-primary" />
          <span>
            <b className="block text-lg">Sửa bài theo đề</b>
            <span className="text-sm text-muted-foreground">
              Gửi Word, PDF, ảnh hoặc lấy đề đã giao. Đề hiện bên cạnh bảng.
            </span>
          </span>
        </button>
      </div>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {!list && !error && <p className="text-muted-foreground">Đang tải…</p>}
      {list?.length === 0 && (
        <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          Chưa có bảng nào. Bảng đã viết được lưu ở đây để mở lại.
        </p>
      )}
      {!!list?.length && (
        <ul className="divide-y rounded-lg border bg-card">
          {list.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-2 p-3">
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                disabled={!!busy}
                onClick={() => void start(b.id)}
              >
                <span className="block font-semibold">{b.title}</span>
                <span className="text-sm text-muted-foreground">
                  {when.format(b.at)} ·{" "}
                  {b.count ? `đã viết ${b.written}/${b.count} câu` : "bảng trắng"}
                  {b.share && " · học sinh xem được bằng link"}
                </span>
              </button>
              <Button size="sm" disabled={!!busy} onClick={() => void start(b.id)}>
                {busy === b.id ? "Đang mở…" : "Mở bảng"}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Đổi tên ${b.title}`}
                onClick={() => {
                  setName(b.title);
                  setAsking({ row: b, act: "rename" });
                }}
              >
                <Pencil />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Xóa ${b.title}`}
                onClick={() => setAsking({ row: b, act: "delete" })}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <NewBoard
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            setAdding(false);
            void refresh();
            void start(id);
          }}
        />
      )}
      {asking && (
        <Dialog open onOpenChange={(o) => !o && setAsking(null)}>
          <DialogContent className="max-w-md">
            <DialogTitle>{asking.act === "delete" ? "Xóa bảng này?" : "Đổi tên"}</DialogTitle>
            <DialogDescription>
              {asking.act === "delete"
                ? `“${asking.row.title}” cùng toàn bộ nét viết sẽ mất, không lấy lại được. Link của học sinh cũng ngừng.`
                : "Tên này học sinh cũng nhìn thấy."}
            </DialogDescription>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void settle();
              }}
            >
              {asking.act === "rename" && (
                <Input
                  autoFocus
                  aria-label="Tên bảng"
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setAsking(null)}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant={asking.act === "delete" ? "destructive" : "default"}
                  disabled={asking.act === "rename" && !name.trim()}
                >
                  {asking.act === "delete" ? "Xóa" : "Lưu"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {open && (
        <BoardShow
          key={open.id}
          id={open.id}
          title={open.title}
          items={open.items}
          initial={open.state}
          share={open.share}
          classes={open.classes}
          onClose={() => {
            setOpen(null);
            window.setTimeout(() => void refresh(), 1500);
          }}
        />
      )}
    </div>
  );
}
