// After a lesson: keep what was written, and write down how far the class got.
import { useState } from "react";
import type { ShowResult } from "./Presenter";
import { useNames } from "./use-names";
import { today } from "@/lib/slides/names";
import type { Taught } from "@/lib/slides/types";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";

export const hasInk = (r: ShowResult) => Object.values(r.ink).some((s) => s.length > 0);
/** A quick look at the slides asks nothing. */
export const worthAsking = (r: ShowResult) => hasInk(r) || r.minutes >= 5;

export function EndShowDialog({
  result,
  onDone,
}: {
  result: ShowResult;
  onDone: (r: { ink: boolean; taught: Taught | null }) => void;
}) {
  const n = useNames();
  const written = Object.values(result.ink).filter((s) => s.length).length;
  const [ink, setInk] = useState(written > 0);
  const [taught, setTaught] = useState(result.minutes >= 5);
  const cls = n.classes?.find((c) => c.id === n.classId);
  return (
    <Dialog open onOpenChange={(o) => !o && onDone({ ink: false, taught: null })}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Kết thúc trình chiếu</DialogTitle>
        <DialogDescription>
          Đã dừng ở slide {result.n}/{result.total}.
        </DialogDescription>
        <div className="grid gap-3 text-sm">
          {written > 0 && (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={ink}
                onChange={(e) => setInk(e.target.checked)}
              />
              <span>
                Giữ phần viết tay ({written} slide)
                <span className="block text-xs text-muted-foreground">
                  Mỗi slide có nét viết thêm một bản ngay sau nó. Slide gốc giữ nguyên.
                </span>
              </span>
            </label>
          )}
          {!!n.classes?.length && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={taught}
                  onChange={(e) => setTaught(e.target.checked)}
                />
                Ghi đã dạy tới slide {result.n} cho lớp
              </label>
              <select
                aria-label="Lớp vừa dạy"
                className="entry-select !w-auto"
                value={n.classId}
                onChange={(e) => {
                  n.setClass(e.target.value);
                  setTaught(true);
                }}
              >
                {n.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onDone({ ink: false, taught: null })}>
            Bỏ qua
          </Button>
          <Button
            onClick={() =>
              onDone({
                ink,
                taught:
                  taught && cls && result.slideId
                    ? {
                        classId: cls.id,
                        name: cls.name,
                        slideId: result.slideId,
                        n: result.n,
                        day: today(),
                      }
                    : null,
              })
            }
          >
            Lưu
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
