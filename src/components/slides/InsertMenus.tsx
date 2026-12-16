// "Hình vẽ" and "Bảng" buttons of the editor's insert bar.
import { useState } from "react";
import { Shapes, Table2 } from "lucide-react";
import type { ElementPatch } from "@/lib/slides/model";
import { shapePath } from "@/lib/slides/shapes";
import { SHAPE_KINDS, type ElementType } from "@/lib/slides/types";
import { newTable, tableText } from "@/lib/slides/table-ops";
import { Button } from "../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { SHAPE_NAMES } from "./labels";

type Insert = (type: ElementType, init: ElementPatch) => void;

const PICKABLE = SHAPE_KINDS.filter((k) => k !== "path");

export function ShapeMenu({ onInsert }: { onInsert: Insert }) {
  const [open, setOpen] = useState(false);
  const pick = (type: ElementType, init: ElementPatch) => {
    onInsert(type, init);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <Shapes />
          Hình vẽ
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-3" align="start">
        <p className="mb-2 text-xs font-medium">Đường</p>
        <div className="mb-3 flex gap-1">
          <Button type="button" variant="outline" size="sm" onClick={() => pick("line", {})}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <line x1="3" y1="21" x2="21" y2="3" stroke="currentColor" strokeWidth="2" />
            </svg>
            Đường thẳng
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => pick("line", { headEnd: "triangle" })}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <line x1="3" y1="21" x2="18" y2="6" stroke="currentColor" strokeWidth="2" />
              <polygon points="21,3 13,6 18,11" fill="currentColor" />
            </svg>
            Mũi tên
          </Button>
        </div>
        <p className="mb-2 text-xs font-medium">Hình</p>
        <div className="grid grid-cols-7 gap-1">
          {PICKABLE.map((k) => (
            <button
              key={k}
              type="button"
              title={SHAPE_NAMES[k]}
              aria-label={SHAPE_NAMES[k]}
              className="flex h-9 items-center justify-center rounded border hover:bg-accent"
              onClick={() => pick("shape", { shape: k })}
            >
              <svg viewBox="-2 -2 32 24" width="28" height="22" aria-hidden="true">
                <path
                  d={shapePath(k, 28, 20)}
                  fill="#dbeafe"
                  stroke="#2563eb"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function TableMenu({ onInsert }: { onInsert: Insert }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState({ r: 3, c: 3 });
  const pick = (r: number, c: number) => {
    const table = newTable(r, c);
    onInsert("table", { table, text: tableText(table) });
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <Table2 />
          Bảng
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-3" align="start">
        <p className="mb-2 text-xs font-medium">
          Bảng {hover.r} hàng × {hover.c} cột
        </p>
        <div className="grid grid-cols-8 gap-0.5" onMouseLeave={() => setHover({ r: 3, c: 3 })}>
          {Array.from({ length: 8 * 8 }, (_, i) => {
            const r = Math.floor(i / 8) + 1;
            const c = (i % 8) + 1;
            const on = r <= hover.r && c <= hover.c;
            return (
              <button
                key={i}
                type="button"
                aria-label={`Bảng ${r} hàng ${c} cột`}
                className={`h-5 w-5 rounded-sm border ${on ? "border-primary bg-primary/30" : "bg-background"}`}
                onMouseEnter={() => setHover({ r, c })}
                onFocus={() => setHover({ r, c })}
                onClick={() => pick(r, c)}
              />
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
