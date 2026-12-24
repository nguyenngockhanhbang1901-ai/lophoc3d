// "Hình": the ready figures, each shown as it will be drawn.
import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { FIGURES, boxOf, figure, type FigureKind } from "@/lib/board/shapes";
import type { BoardStroke, Kept } from "@/lib/board/board";
import { dropFigure, listKept } from "@/lib/board/board.functions";
import { Formulas } from "./Formulas";
import { Line } from "./InkPane";

function KeptPicture({ s }: { s: BoardStroke[] }) {
  const b = boxOf(s)!;
  const box = `${b.x - 8} ${b.y - 8} ${b.w + 16} ${b.h + 16}`;
  return (
    <svg viewBox={box} aria-hidden="true">
      {s.map((x) => (
        <Line key={x.id} s={x} paper="trang" />
      ))}
      <foreignObject x={0} y={0} width={b.w + 40} height={b.h + 40}>
        <Formulas strokes={s} paper="trang" />
      </foreignObject>
    </svg>
  );
}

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
  extra,
  onNames,
  onExtra,
  onPick,
  onGraph,
  onTable,
  onKept,
}: {
  current: FigureKind | null;
  names: boolean;
  /** solids with height and diagonals of the base */
  extra: boolean;
  onNames: (on: boolean) => void;
  onExtra: (on: boolean) => void;
  onPick: (k: FigureKind) => void;
  onGraph: () => void;
  onTable: (kind: "vartable" | "signtable") => void;
  onKept: (k: Kept) => void;
}) {
  const [own, setOwn] = useState<Kept[] | null>(null);
  const [error, setError] = useState("");
  const wrong = (e: unknown) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
  useEffect(() => {
    listKept().then(setOwn).catch(wrong);
  }, []);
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
        <button type="button" onClick={() => onTable("vartable")}>
          <svg viewBox="0 0 120 90" aria-hidden="true">
            <path
              d="M4 8H116V82H4ZM4 28H116M4 46H116M30 8V82M38 74L66 54M72 54L106 74"
              fill="none"
              stroke="#0f172a"
              strokeWidth={4}
            />
          </svg>
          <span>Bảng biến thiên</span>
        </button>
        <button type="button" onClick={() => onTable("signtable")}>
          <svg viewBox="0 0 120 90" aria-hidden="true">
            <path
              d="M4 20H116V70H4ZM4 45H116M30 20V70M42 58H54M80 58H92M86 52V64M68 45V70"
              fill="none"
              stroke="#0f172a"
              strokeWidth={4}
            />
          </svg>
          <span>Bảng xét dấu</span>
        </button>
      </div>
      <h3>Hình khối (xoay được, nét khuất tự thành nét đứt)</h3>
      <div>{part("khoi")}</div>
      <label>
        <input type="checkbox" checked={names} onChange={(e) => onNames(e.target.checked)} />
        Ghi tên đỉnh
      </label>
      <label>
        <input type="checkbox" checked={extra} onChange={(e) => onExtra(e.target.checked)} />
        Hình chóp vẽ cả đường cao (SO), đường chéo đáy
      </label>
      <h3>Hình của tôi</h3>
      {error && <p className="error-note">{error}</p>}
      {own === null ? (
        !error && <p>Đang tải…</p>
      ) : own.length === 0 ? (
        <p>
          Chưa có hình nào. Chọn hình trên bảng (nút Chọn) rồi bấm dấu trang để lưu, bài nào cũng
          dùng lại được.
        </p>
      ) : (
        <div>
          {own.map((k) => (
            <span key={k.id} className="kept">
              <button type="button" title={k.name} onClick={() => onKept(k)}>
                <KeptPicture s={k.s} />
                <span>{k.name}</span>
              </button>
              <button
                type="button"
                className="drop"
                aria-label={`Xóa khỏi kho: ${k.name}`}
                onClick={() =>
                  window.confirm(`Xóa "${k.name}" khỏi Hình của tôi?`) &&
                  void dropFigure({ data: { id: k.id } })
                    .then(setOwn)
                    .catch(wrong)
                }
              >
                <Trash2 />
              </button>
            </span>
          ))}
        </div>
      )}
      <p>
        Chọn hình, đổi tên đỉnh ở thanh bên dưới nếu cần, rồi chạm hoặc kéo trên bảng. Vẽ xong, kéo
        các chấm xanh lá để kéo dài, thu ngắn cạnh; ưng ý thì bấm Lưu hình. Hình mẫu ở đây không bị
        đổi theo. Vẽ tay bằng bút: vẽ xong giữ yên bút 1 giây, web chỉnh thành đường thẳng, đường
        tròn, elip, cung tròn, tam giác, tứ giác.
      </p>
    </div>
  );
}
