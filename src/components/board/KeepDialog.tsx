import { useState } from "react";
import { cloneStrokes, type BoardStroke } from "@/lib/board/board";
import { keepFigure } from "@/lib/board/board.functions";
import { boxOf } from "@/lib/board/shapes";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";

const newId = () => crypto.randomUUID().slice(0, 13);
export function KeepDialog({ strokes, onClose }: { strokes: BoardStroke[]; onClose: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const many = strokes.length > 600;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogTitle>Lưu vào Hình của tôi</DialogTitle>
        <DialogDescription>
          Lần sau bấm nút Hình là có, dùng được cho mọi bài sửa.
        </DialogDescription>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const b = boxOf(strokes)!;
            setBusy(true);
            keepFigure({
              data: {
                id: newId(),
                name: name.trim(),
                s: cloneStrokes(strokes, newId, -Math.round(b.x), -Math.round(b.y)),
              },
            })
              .then(onClose)
              .catch((x) => {
                setBusy(false);
                setError(x instanceof Error ? x.message : "Có lỗi, hãy thử lại");
              });
          }}
        >
          <Input
            autoFocus
            maxLength={60}
            aria-label="Tên hình"
            placeholder="Ví dụ: Chóp có đường cao SA"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {many && <p className="error-note">Phần chọn quá nhiều nét, hãy chọn bớt.</p>}
          {error && <p className="error-note">{error}</p>}
          <Button type="submit" disabled={busy || many || !name.trim()}>
            {busy ? "Đang lưu…" : "Lưu"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
