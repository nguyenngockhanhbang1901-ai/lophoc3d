import { useState } from "react";
import { graphPieces, type GraphAsk } from "@/lib/board/graph-ink";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";

const FIELDS = [
  ["xMin", "x từ"],
  ["xMax", "x đến"],
  ["yMin", "y từ"],
  ["yMax", "y đến"],
] as const;

export function GraphAskDialog({
  onClose,
  onDraw,
}: {
  onClose: () => void;
  onDraw: (g: GraphAsk) => void;
}) {
  const [expr, setExpr] = useState("");
  const [range, setRange] = useState({ xMin: "-5", xMax: "5", yMin: "-4", yMax: "4" });
  const [error, setError] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Vẽ đồ thị lên bảng</DialogTitle>
        <DialogDescription>
          Ví dụ: x^2 - 4x + 3, (2x+1)/(x-1), sin(x), sqrt(x), 2^x. Vẽ xong chọn và kéo được như nét
          viết.
        </DialogDescription>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const n = (v: string) => Number(v.trim().replace(",", "."));
            const g = {
              expr,
              xMin: n(range.xMin),
              xMax: n(range.xMax),
              yMin: n(range.yMin),
              yMax: n(range.yMax),
            };
            const r = graphPieces(g, 0, 0, 400);
            if (typeof r === "string") setError(r);
            else onDraw(g);
          }}
        >
          <label className="flex items-center gap-2">
            y =
            <Input
              autoFocus
              aria-label="Công thức hàm số"
              maxLength={200}
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-4 gap-2 text-sm">
            {FIELDS.map(([k, name]) => (
              <label key={k}>
                {name}
                <Input
                  inputMode="decimal"
                  value={range[k]}
                  onChange={(e) => setRange({ ...range, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {error && <p className="error-note">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit">Vẽ</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
