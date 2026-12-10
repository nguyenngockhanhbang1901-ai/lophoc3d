// "Vùng chọn" (PowerPoint's Selection Pane): every element of the slide, the top one first.
// Picking one here selects it even when it lies under other boxes; the arrows move it a layer
// up or down.
import { ArrowDown, ArrowUp, ChevronsDown, ChevronsUp } from "lucide-react";
import type { Slide } from "@/lib/slides/types";
import { Button } from "../ui/button";
import { elementLabel, TYPE_NAMES } from "./labels";

export function SelectionPane({
  slide,
  selectedId,
  onSelect,
  onLayer,
}: {
  slide: Slide;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onLayer: (id: string, to: "front" | "back" | "forward" | "backward") => void;
}) {
  const top = [...slide.elements].reverse();
  const selected = slide.elements.find((e) => e.id === selectedId);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        Phần tử ở trên cùng đứng đầu danh sách. Bấm một dòng để chọn phần tử, kể cả khi nó bị khung
        khác che. Trên slide, phím Tab chọn lần lượt từng phần tử.
      </p>
      <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Sắp xếp lớp">
        <Button
          variant="outline"
          size="sm"
          disabled={!selected}
          onClick={() => selected && onLayer(selected.id, "front")}
        >
          <ChevronsUp />
          Lên trên cùng
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!selected}
          onClick={() => selected && onLayer(selected.id, "forward")}
        >
          <ArrowUp />
          Lên một lớp
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!selected}
          onClick={() => selected && onLayer(selected.id, "backward")}
        >
          <ArrowDown />
          Xuống một lớp
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!selected}
          onClick={() => selected && onLayer(selected.id, "back")}
        >
          <ChevronsDown />
          Xuống dưới cùng
        </Button>
      </div>
      <ul className="flex flex-col gap-0.5" aria-label="Các phần tử trên slide">
        {top.map((el) => (
          <li key={el.id}>
            <button
              type="button"
              className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm ${
                el.id === selectedId ? "bg-primary text-primary-foreground" : "hover:bg-accent"
              }`}
              aria-pressed={el.id === selectedId}
              onClick={() => onSelect(el.id)}
            >
              <span className="w-16 shrink-0 truncate text-xs opacity-70">
                {TYPE_NAMES[el.type]}
              </span>
              <span className="truncate">{elementLabel(el)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
