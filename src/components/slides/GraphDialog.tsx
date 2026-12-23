// "Đồ thị hàm số": type the formulas, choose the window, see the graph while typing.
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  GRAPH_COLORS,
  MAX_FUNCTIONS,
  newGraph,
  paramsFor,
  parseFormula,
  type Graph,
  type GraphFn,
} from "@/lib/slides/graph";
import type { SlideElement } from "@/lib/slides/types";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { DraftNumber } from "./ElementInspector";
import { GraphView } from "./GraphView";

const num = "h-8 w-20 rounded border bg-background px-2 text-sm";

/** An end of the piece drawn: empty = no end. */
function End({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
}) {
  const [text, setText] = useState(value === undefined ? "" : String(value).replace(".", ","));
  return (
    <Input
      aria-label={label}
      inputMode="decimal"
      placeholder="—"
      className="h-8 w-16"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const v = Number(e.target.value.trim().replace(",", "."));
        if (!e.target.value.trim()) onChange(undefined);
        else if (Number.isFinite(v) && Math.abs(v) <= 10_000) onChange(v);
      }}
    />
  );
}

export function GraphDialog({
  initial,
  box,
  onClose,
  onSave,
}: {
  initial: Graph | undefined;
  /** the element's size, so the preview has its proportions */
  box: { w: number; h: number };
  onClose: () => void;
  onSave: (g: Graph) => void;
}) {
  const [g, setG] = useState<Graph>(() => initial ?? newGraph());
  const set = (patch: Partial<Graph>) => setG((x) => ({ ...x, ...patch }));
  const setFn = (i: number, patch: Partial<GraphFn>) =>
    set({ fns: g.fns.map((f, k) => (k === i ? { ...f, ...patch } : f)) });
  const params = useMemo(() => paramsFor(g.fns, g.params), [g]);
  const parsed = g.fns.map((f) => parseFormula(f.expr));
  const windowOk = g.xMax > g.xMin && g.yMax > g.yMin;
  const ok = windowOk && g.fns.length > 0 && parsed.every((p) => p.ok);
  const preview = { ...box, id: "xem-thu", type: "graph", graph: g, fontSize: 18 } as SlideElement;
  /** same length of one unit on both axes, keeping x and the middle of y */
  const square = () => {
    const tall = ((g.xMax - g.xMin) * (box.h * 9)) / (box.w * 16);
    const mid = (g.yMin + g.yMax) / 2;
    const r = (v: number) => Math.round(v * 100) / 100;
    set({ yMin: r(mid - tall / 2), yMax: r(mid + tall / 2) });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
        <DialogTitle>Đồ thị hàm số</DialogTitle>
        <DialogDescription>
          Gõ công thức như trên máy tính: x^2 - 3x, (2x+1)/(x-1), sqrt(x), sin(2x), |x|. Chữ khác x
          (như m) thành thanh kéo khi giảng.
        </DialogDescription>
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <div className="grid content-start gap-3">
            {g.fns.map((f, i) => {
              const p = parsed[i]!;
              return (
                <div key={i} className="rounded-md border p-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`Màu hàm số ${i + 1}`}
                      className="h-8 w-8 shrink-0 cursor-pointer rounded border"
                      value={f.color}
                      onChange={(e) => setFn(i, { color: e.target.value })}
                    />
                    <span className="text-sm">y =</span>
                    <Input
                      aria-label={`Công thức hàm số ${i + 1}`}
                      className="h-8 min-w-0 flex-1 font-mono"
                      value={f.expr}
                      maxLength={200}
                      autoFocus={i === g.fns.length - 1}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setFn(i, { expr: e.target.value })}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Xóa hàm số ${i + 1}`}
                      disabled={g.fns.length === 1}
                      onClick={() => set({ fns: g.fns.filter((_, k) => k !== i) })}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  {!p.ok && <p className="mt-1 text-xs text-red-700">{p.error}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    Chỉ vẽ khi x từ
                    <End
                      label={`Hàm số ${i + 1}: x từ`}
                      value={f.from}
                      onChange={(from) => setFn(i, { from })}
                    />
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={!!f.openFrom}
                        disabled={f.from === undefined}
                        onChange={(e) => setFn(i, { openFrom: e.target.checked })}
                      />
                      chấm rỗng
                    </label>
                    đến
                    <End
                      label={`Hàm số ${i + 1}: x đến`}
                      value={f.to}
                      onChange={(to) => setFn(i, { to })}
                    />
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={!!f.openTo}
                        disabled={f.to === undefined}
                        onChange={(e) => setFn(i, { openTo: e.target.checked })}
                      />
                      chấm rỗng
                    </label>
                  </div>
                </div>
              );
            })}
            <Button
              variant="outline"
              size="sm"
              className="justify-self-start"
              disabled={g.fns.length >= MAX_FUNCTIONS}
              onClick={() =>
                set({
                  fns: [
                    ...g.fns,
                    { expr: "", color: GRAPH_COLORS[g.fns.length % GRAPH_COLORS.length]! },
                  ],
                })
              }
            >
              <Plus />
              Thêm hàm số
            </Button>
            {params.map((p) => (
              <div key={p.name} className="flex flex-wrap items-center gap-2 text-sm">
                <span>
                  Tham số <i>{p.name}</i>
                </span>
                {(["min", "value", "max"] as const).map((k) => (
                  <label key={k} className="flex items-center gap-1 text-xs text-muted-foreground">
                    {{ min: "từ", value: "lúc đầu", max: "đến" }[k]}
                    <DraftNumber
                      label={`${p.name} ${{ min: "từ", value: "lúc đầu", max: "đến" }[k]}`}
                      className={num}
                      value={p[k]}
                      min={k === "max" ? p.min : -1000}
                      max={k === "min" ? p.max : 1000}
                      onCommit={(v) =>
                        set({
                          params: params.map((q) => (q.name === p.name ? { ...q, [k]: v } : q)),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {(
                [
                  ["xMin", "x từ"],
                  ["xMax", "đến"],
                  ["yMin", "y từ"],
                  ["yMax", "đến"],
                ] as const
              ).map(([k, name]) => (
                <label key={k} className="flex items-center gap-1">
                  {name}
                  <DraftNumber
                    label={k}
                    className={num}
                    value={g[k]}
                    min={-1000}
                    max={1000}
                    onCommit={(v) => set({ [k]: v })}
                  />
                </label>
              ))}
              <Button variant="outline" size="sm" disabled={!windowOk} onClick={square}>
                Hai trục cùng tỉ lệ
              </Button>
            </div>
            {!windowOk && <p className="text-xs text-red-700">Số “đến” phải lớn hơn số “từ”.</p>}
            <div className="flex gap-4 text-sm">
              {(
                [
                  ["grid", "Lưới"],
                  ["legend", "Ghi công thức"],
                ] as const
              ).map(([k, name]) => (
                <label key={k} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!!g[k]}
                    onChange={(e) => set({ [k]: e.target.checked })}
                  />
                  {name}
                </label>
              ))}
            </div>
          </div>
          <div
            className="relative self-start overflow-hidden rounded-md border bg-white"
            style={{ aspectRatio: `${box.w * 16} / ${box.h * 9}` }}
            data-testid="graph-preview"
          >
            {/* cqw units inside mean "of a whole slide": this box is a w% wide part of one */}
            <div
              className="absolute left-0 top-0"
              style={{ width: `${(100 / box.w) * 100}%`, containerType: "inline-size" }}
            >
              <div style={{ width: `${box.w}cqw`, aspectRatio: `${box.w * 16} / ${box.h * 9}` }}>
                <GraphView el={preview} live />
              </div>
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Hủy
          </Button>
          <Button disabled={!ok} onClick={() => onSave({ ...g, params })}>
            {initial ? "Cập nhật" : "Chèn vào slide"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
