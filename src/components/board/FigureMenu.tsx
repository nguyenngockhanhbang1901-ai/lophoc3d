// "Hình": the ready figures, each shown as it will be drawn.
import { useMemo } from "react";
import { FIGURES, boxOf, figure, type FigureKind } from "@/lib/board/shapes";
import type { BoardStroke } from "@/lib/board/board";
import { Line } from "./InkPane";

function Sample({ kind }: { kind: FigureKind }) {
  const strokes = useMemo(
    () =>
      figure(kind, 0, 0, 150, 110, false)
        .filter((p) => p.t === undefined)
        .map((p, i): BoardStroke => ({ id: String(i), c: "#0f172a", w: 5, ...p })),
    [kind],
  );
  const b = boxOf(strokes)!;
  return (
    <svg viewBox={`${b.x - 12} ${b.y - 12} ${b.w + 24} ${b.h + 24}`} aria-hidden="true">
      {strokes.map((s) => (
        <Line key={s.id} s={s} paper="trang" />
      ))}
    </svg>
  );
}

export function FigureMenu({
  current,
  names,
  onNames,
  onPick,
  onGraph,
}: {
  current: FigureKind | null;
  names: boolean;
  onNames: (on: boolean) => void;
  onPick: (k: FigureKind) => void;
  onGraph: () => void;
}) {
  const part = (group: "phang" | "khoi") =>
    FIGURES.filter((f) => f[2] === group).map(([kind, name]) => (
      <button
        key={kind}
        type="button"
        title={name}
        aria-label={name}
        aria-pressed={current === kind}
        onClick={() => onPick(kind)}
      >
        <Sample kind={kind} />
        <span>{name}</span>
      </button>
    ));
  return (
    <div className="board-figures" role="menu" aria-label="Hình vẽ sẵn">
      <h3>Hình phẳng</h3>
      <div>
        {part("phang")}
        <button type="button" onClick={onGraph}>
          <svg viewBox="0 0 120 90" aria-hidden="true">
            <path
              d="M10 80V10M4 74H112M20 66C36 6 46 6 60 44S88 78 104 14"
              fill="none"
              stroke="#0f172a"
              strokeWidth={4}
            />
          </svg>
          <span>Đồ thị hàm số</span>
        </button>
      </div>
      <h3>Hình khối (nét khuất đã là nét đứt)</h3>
      <div>{part("khoi")}</div>
      <label>
        <input type="checkbox" checked={names} onChange={(e) => onNames(e.target.checked)} />
        Ghi tên đỉnh
      </label>
      <p>
        Chọn hình rồi kéo trên bảng. Vẽ tay bằng bút: vẽ xong giữ yên bút 1 giây, web chỉnh thành
        đường thẳng, đường tròn, elip, cung tròn, tam giác, tứ giác.
      </p>
    </div>
  );
}
