// Two things that go wrong when a whole class is photographed: pages lying on their side, and a
// paper filed under somebody else's name.
import { useState } from "react";
import { ArrowLeftRight, RotateCw } from "lucide-react";
import type { Paper } from "@/lib/marking/marking";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";

/** quarter turns clockwise, by the photo's path */
export type Turns = Record<string, number>;

export function TurnDialog({
  papers,
  urls,
  spun,
  nameOf,
  onSave,
  onClose,
}: {
  papers: Paper[];
  urls: Record<string, string>;
  /** quarters a photo is shown turned already */
  spun: (path: string) => number;
  nameOf: (p: Paper) => string;
  onSave: (turns: Turns) => void;
  onClose: () => void;
}) {
  const [turns, setTurns] = useState<Turns>({});
  const n = Object.values(turns).filter((k) => k % 4).length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[94dvh] max-w-5xl flex-col gap-3">
        <DialogTitle>Xoay ảnh bài làm</DialogTitle>
        <DialogDescription>
          Bấm vào ảnh nào thì ảnh đó xoay 90°, bấm tiếp để xoay tiếp. Điểm, dấu và nét bút đã có
          xoay theo ảnh.
        </DialogDescription>
        <ul className="grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-4 lg:grid-cols-5">
          {papers.flatMap((p, i) =>
            p.pages.map((x, k) => {
              const name = nameOf(p) || `Bài ${i + 1}`;
              const page = p.pages.length > 1 ? `, trang ${k + 1}` : "";
              return (
                <li key={x.path}>
                  <button
                    type="button"
                    className="grid w-full gap-1 text-left"
                    aria-label={`Xoay ảnh của ${name}${page}`}
                    onClick={() => setTurns((t) => ({ ...t, [x.path]: (t[x.path] ?? 0) + 1 }))}
                  >
                    <span className="relative grid aspect-square place-items-center overflow-hidden rounded-md border bg-muted">
                      <img
                        src={urls[x.path]}
                        alt=""
                        loading="lazy"
                        className="size-full object-contain transition-transform"
                        style={{
                          transform: `rotate(${(spun(x.path) + (turns[x.path] ?? 0)) * 90}deg)`,
                        }}
                      />
                      <RotateCw className="absolute right-1 top-1 size-6 rounded-full bg-background/90 p-1" />
                    </span>
                    <span className="truncate text-xs">
                      {name}
                      {page}
                    </span>
                  </button>
                </li>
              );
            }),
          )}
        </ul>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button disabled={!n} onClick={() => onSave(turns)}>
            {n ? `Lưu ${n} ảnh đã xoay` : "Chưa xoay ảnh nào"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function MoveDialog({
  paper,
  name,
  url,
  roster,
  holds,
  guess,
  onMove,
  onClose,
}: {
  paper: Paper;
  /** whose place it is in now */
  name: string;
  url: string | undefined;
  roster: { id: string; fullName: string }[];
  /** students who have a paper */
  holds: ReadonlySet<string>;
  /** by the name written on the paper */
  guess: string | null;
  onMove: (studentId: string) => void;
  onClose: () => void;
}) {
  const [to, setTo] = useState(guess && guess !== paper.studentId ? guess : "");
  const target = roster.find((s) => s.id === to);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Bài này của em nào?</DialogTitle>
        <DialogDescription>
          Đang để ở: <b>{name}</b>.{paper.name && ` Trên giấy ghi: ${paper.name}.`} Ảnh, điểm và
          nhận xét đi cùng bài.
        </DialogDescription>
        {/* the head of the page, where the name is written */}
        <div className="max-h-56 overflow-y-auto rounded-md border">
          <img src={url} alt="Bài làm" className="w-full" />
        </div>
        <label className="grid gap-1 text-sm font-medium">
          Chuyển về
          <select
            className="h-10 rounded-md border bg-background px-2 font-normal"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          >
            <option value="">Chọn học sinh</option>
            {roster
              .filter((s) => s.id !== paper.studentId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                  {holds.has(s.id) ? " (đang có bài, đổi chỗ)" : ""}
                </option>
              ))}
          </select>
        </label>
        {target && holds.has(to) && (
          <p className="rounded-md bg-muted p-2 text-sm">
            {paper.studentId
              ? `Bài đang ở ${target.fullName} sẽ chuyển sang ${name}: hai bài đổi chỗ cho nhau.`
              : `Bài đang ở ${target.fullName} sẽ chuyển xuống mục Chưa biết của ai.`}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button disabled={!to} onClick={() => onMove(to)}>
            <ArrowLeftRight />
            {to && holds.has(to) && paper.studentId ? "Đổi chỗ hai bài" : "Chuyển bài"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
