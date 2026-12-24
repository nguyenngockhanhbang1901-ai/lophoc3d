// Other letters for the corners of a figure already on the board.
import { useState } from "react";
import type { BoardStroke } from "@/lib/board/board";
import { boxOf, cornerName, isLetter } from "@/lib/board/shapes";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Line } from "./InkPane";

export const twice = (l: readonly string[]) =>
  l.find((t, i) => t !== "" && l.indexOf(t) !== i) ?? null;

export function RenameDialog({
  strokes,
  onClose,
  onDone,
}: {
  strokes: BoardStroke[];
  onClose: () => void;
  /** the letters changed, and those taken away */
  onDone: (changed: BoardStroke[], gone: string[]) => void;
}) {
  const letters = strokes.filter((s) => isLetter(s.t)).slice(0, 40);
  const [names, setNames] = useState(() => letters.map((s) => s.t!));
  const [at, setAt] = useState(0);
  const as = new Map(letters.map((s, i) => [s.id, names[i]!]));
  const b = boxOf(strokes)!;
  const same = twice(names);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94dvh] max-w-xl overflow-y-auto">
        <DialogTitle>Đổi tên đỉnh</DialogTitle>
        <DialogDescription>
          Đỉnh đang sửa có vòng cam trên hình. Gõ A1 thành A₁, bỏ trống thì đỉnh đó không có tên.
        </DialogDescription>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onDone(
              letters.flatMap((s, i) =>
                names[i] && names[i] !== s.t ? [{ ...s, t: names[i]! }] : [],
              ),
              letters.flatMap((s, i) => (names[i] ? [] : [s.id])),
            );
          }}
        >
          <svg
            className="board-ink-still max-h-72 w-full rounded border bg-white"
            viewBox={`${b.x - 26} ${b.y - 20} ${b.w + 52} ${b.h + 40}`}
            role="img"
            aria-label="Hình đang đổi tên"
          >
            {strokes.map((s) => {
              const t = as.get(s.id);
              return t === "" ? null : <Line key={s.id} s={t ? { ...s, t } : s} paper="trang" />;
            })}
            {letters[at] && (
              <circle
                cx={letters[at].p[0]! + 7.5 * letters[at].t!.length}
                cy={letters[at].p[1]! + 17}
                r={21}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={3}
              />
            )}
          </svg>
          <div className="flex flex-wrap gap-2">
            {names.map((n, i) => (
              <input
                key={letters[i]!.id}
                autoFocus={i === 0}
                aria-label={`Tên mới của đỉnh ${letters[i]!.t}`}
                className="h-11 w-14 rounded-md border bg-background text-center font-serif text-lg italic"
                maxLength={6}
                autoCapitalize="characters"
                value={n}
                onFocus={(e) => {
                  setAt(i);
                  e.currentTarget.select();
                }}
                onChange={(e) =>
                  setNames((l) => l.map((v, k) => (k === i ? cornerName(e.target.value) : v)))
                }
              />
            ))}
          </div>
          {same && <p className="text-sm text-amber-800">Đang có hai đỉnh cùng tên {same}.</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit">Đổi tên</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
