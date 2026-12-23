// Answer cards to print and cut: two on an A4 page, one per student.
import { useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { MAX_CARDS, cardPattern } from "@/lib/slides/cards";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { useNames } from "./use-names";

export function CardFace({ no, name }: { no: number; name?: string | undefined }) {
  const rows = cardPattern(no);
  return (
    <div className="answer-card">
      <b className="top">A</b>
      <b className="right">B</b>
      <b className="bottom">C</b>
      <b className="left">D</b>
      <svg viewBox="0 0 7 7" shapeRendering="crispEdges" role="img" aria-label={`Thẻ ${no}`}>
        {rows.flatMap((r, y) =>
          r.map((on, x) => on && <rect key={`${x}-${y}`} x={x} y={y} width={1.01} height={1.01} />),
        )}
      </svg>
      <span className="who">
        {no}
        {name ? ` · ${name}` : ""}
      </span>
    </div>
  );
}

export function PrintCards({ onClose }: { onClose: () => void }) {
  const n = useNames();
  const [names, setNames] = useState(true);
  const count = Math.min(MAX_CARDS, n.students?.length ?? 0);
  const cards = Array.from({ length: count }, (_, i) => ({
    no: i + 1,
    name: names ? n.students?.[i]?.name : undefined,
  }));
  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          <DialogTitle>In thẻ A B C D</DialogTitle>
          <DialogDescription>
            Mỗi em một thẻ, dùng cả năm. Khi trả lời, em xoay thẻ cho chữ mình chọn nằm phía trên
            rồi giơ lên. In trên giấy dày, đừng ép nhựa bóng vì dễ lóa.
          </DialogDescription>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">
              Lớp
              <select
                className="entry-select !w-auto"
                value={n.classId}
                onChange={(e) => n.setClass(e.target.value)}
              >
                {(n.classes ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />
              In cả tên học sinh
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            Không in tên thì một bộ thẻ dùng chung được cho mọi lớp: em số 5 trong danh sách lớp cầm
            thẻ số 5.
          </p>
          <div className="mx-auto w-64">
            <CardFace no={1} name={cards[0]?.name} />
          </div>
          <Button disabled={!count} onClick={() => window.print()}>
            <Printer />
            In {count} thẻ ({Math.ceil(count / 2)} tờ A4)
          </Button>
          {n.error && <p className="error-note">{n.error}</p>}
        </DialogContent>
      </Dialog>
      {createPortal(
        <div className="print-only answer-cards">
          <style>{"@page { size: A4 portrait; margin: 8mm; }"}</style>
          {cards.map((c) => (
            <CardFace key={c.no} {...c} />
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
