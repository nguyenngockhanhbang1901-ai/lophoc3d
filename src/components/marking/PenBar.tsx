// The tools for writing on a paper: pen, marker, rubber, signs and stamped points.
import {
  Check,
  CircleHelp,
  Eraser,
  Hand,
  Highlighter,
  Maximize2,
  PaintRoller,
  PenLine,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Mark } from "@/lib/marking/marking";
import { vn } from "@/lib/marking/marking";

export type Tool =
  | { t: "move" }
  | { t: "pen" }
  | { t: "marker" }
  | { t: "cover" }
  | { t: "erase" }
  | { t: "sign"; kind: Mark["kind"]; points?: number };
export const COLORS = [
  ["#c81e2b", "Đỏ"],
  ["#1d4ed8", "Xanh dương"],
  ["#15803d", "Xanh lá"],
] as const;
export const WIDTHS = [2.6, 4.4, 7.5];
const POINTS = [0.25, 0.5, 1, -0.25];

export function PenBar({
  tool,
  color,
  width,
  zoom,
  wide,
  canUndo,
  onWide,
  onTool,
  onColor,
  onWidth,
  onZoom,
  onUndo,
}: {
  tool: Tool;
  color: string;
  width: number;
  zoom: number;
  /** the paper alone, without the points beside it */
  wide: boolean;
  canUndo: boolean;
  onWide: () => void;
  onTool: (t: Tool) => void;
  onColor: (c: string) => void;
  onWidth: (w: number) => void;
  onZoom: (z: number) => void;
  onUndo: () => void;
}) {
  const button = (on: boolean, label: string, icon: React.ReactNode, act: () => void) => (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on}
      className={`grid h-9 min-w-9 shrink-0 place-items-center rounded-md px-1.5 text-sm [&_svg]:size-5 ${on ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
      onClick={act}
    >
      {icon}
    </button>
  );
  const sign = (kind: Mark["kind"], label: string, icon: React.ReactNode) =>
    button(tool.t === "sign" && tool.kind === kind && !tool.points, label, icon, () =>
      onTool({ t: "sign", kind }),
    );
  const line = <span className="mx-1 h-6 w-px shrink-0 bg-border" />;
  const inking = tool.t === "pen";
  return (
    <div
      className="flex items-center gap-0.5 overflow-x-auto border-b bg-card px-2 py-1"
      role="toolbar"
      aria-label="Bút chấm bài"
    >
      {button(tool.t === "move", "Di chuyển, chọn dấu", <Hand />, () => onTool({ t: "move" }))}
      {button(inking, "Bút viết", <PenLine />, () => onTool({ t: "pen" }))}
      {button(tool.t === "marker", "Bút dạ quang", <Highlighter />, () => onTool({ t: "marker" }))}
      {button(tool.t === "cover", "Che trắng dấu cũ", <PaintRoller />, () =>
        onTool({ t: "cover" }),
      )}
      {button(tool.t === "erase", "Tẩy nét bút", <Eraser />, () => onTool({ t: "erase" }))}
      {button(wide, "Chỉ xem bài, ẩn bảng điểm", <Maximize2 />, onWide)}
      {button(false, "Hoàn tác", <Undo2 className={canUndo ? "" : "opacity-30"} />, onUndo)}
      {line}
      {COLORS.map(([c, name]) =>
        button(
          false,
          `Mực ${name.toLowerCase()}`,
          <span
            className={`size-5 rounded-full ${color === c ? "ring-2 ring-foreground ring-offset-2 ring-offset-card" : ""}`}
            style={{ background: c }}
          />,
          () => {
            onColor(c);
            if (!inking) onTool({ t: "pen" });
          },
        ),
      )}
      {WIDTHS.map((w, i) =>
        button(
          false,
          `Nét ${["nhỏ", "vừa", "to"][i]}`,
          <span
            className={`rounded-full ${width === w ? "bg-foreground" : "bg-muted-foreground/50"}`}
            style={{ width: 5 + i * 5, height: 5 + i * 5 }}
          />,
          () => {
            onWidth(w);
            if (!inking) onTool({ t: "pen" });
          },
        ),
      )}
      {line}
      {sign("check", "Đóng dấu đúng", <Check />)}
      {sign("cross", "Đóng dấu sai", <X />)}
      {sign("ask", "Đóng dấu hỏi", <CircleHelp />)}
      {POINTS.map((n) =>
        button(
          tool.t === "sign" && tool.points === n,
          `${n > 0 ? "Cho" : "Trừ"} ${vn(Math.abs(n))} điểm`,
          <b className="px-0.5">
            {n > 0 ? "+" : "−"}
            {vn(Math.abs(n))}
          </b>,
          () => onTool({ t: "sign", kind: n > 0 ? "check" : "cross", points: n }),
        ),
      )}
      {line}
      {button(false, "Thu nhỏ", <ZoomOut />, () => onZoom(Math.max(1, zoom - 0.5)))}
      <span className="w-11 shrink-0 text-center text-xs tabular-nums">
        {Math.round(zoom * 100)}%
      </span>
      {button(false, "Phóng to", <ZoomIn />, () => onZoom(Math.min(3, zoom + 0.5)))}
    </div>
  );
}
