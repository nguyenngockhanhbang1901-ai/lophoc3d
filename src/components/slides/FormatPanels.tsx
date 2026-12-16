// Format panels for the kinds of element PowerPoint brings (shapes, lines, tables), turning,
// and the slide's background. Each panel only reports patches; the editor saves them.
import { useState } from "react";
import { FlipHorizontal2, FlipVertical2, ImageIcon, RotateCw, X } from "lucide-react";
import type { ElementPatch } from "@/lib/slides/model";
import {
  ARROW_HEADS,
  DASHES,
  SHAPE_KINDS,
  type Slide,
  type SlideBackground,
  type SlideElement,
  type TableData,
} from "@/lib/slides/types";
import {
  insertCol,
  insertRow,
  mergeCell,
  ownerOf,
  patchCell,
  removeCol,
  removeRow,
  splitCell,
} from "@/lib/slides/table-ops";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { DraftNumber } from "./ElementInspector";
import { DASH_NAMES, HEAD_NAMES, SHAPE_NAMES } from "./labels";
import { imageFileToDataUrl } from "./media-files";
import { backgroundStyle } from "./SlideCanvas";

const field = "h-7 rounded border bg-background px-1 text-sm";

/** A colour, or none when `allowNone` (the "Không" button). */
export function ColorField({
  label,
  value,
  onChange,
  allowNone = true,
  fallback = "#000000",
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  allowNone?: boolean;
  fallback?: string;
}) {
  return (
    <label className="flex items-center gap-1 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <input
        type="color"
        aria-label={label}
        className="h-7 w-9 cursor-pointer rounded border bg-background p-0.5"
        value={value ?? fallback}
        onChange={(e) => onChange(e.target.value)}
      />
      {allowNone && (
        <Button
          type="button"
          variant={value ? "ghost" : "secondary"}
          size="sm"
          className="h-7 px-2 text-xs"
          aria-pressed={!value}
          onClick={() => onChange(undefined)}
        >
          Không
        </Button>
      )}
    </label>
  );
}

function Select<T extends string>({
  label,
  value,
  options,
  names,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  names: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <label className="flex items-center gap-1 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <select
        aria-label={label}
        className={field}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {names[o]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Fill, outline and dash — shared by shapes and text boxes. */
function FillStroke({ el, onPatch }: { el: SlideElement; onPatch: (p: ElementPatch) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ColorField
        label="Màu nền"
        value={el.gradient ? el.gradient.stops[0]?.color : el.fill}
        fallback="#dbeafe"
        onChange={(fill) => onPatch({ fill, gradient: undefined })}
      />
      <ColorField
        label="Viền"
        value={el.stroke}
        fallback="#2563eb"
        onChange={(stroke) => onPatch({ stroke, strokeW: stroke ? (el.strokeW ?? 2) : el.strokeW })}
      />
      {el.stroke && (
        <>
          <label className="flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">Độ dày</span>
            <DraftNumber
              label="Độ dày viền"
              className={`${field} w-14`}
              min={0.5}
              max={30}
              step={0.5}
              value={el.strokeW ?? 2}
              onCommit={(strokeW) => onPatch({ strokeW })}
            />
          </label>
          <Select
            label="Nét"
            value={el.dash ?? "solid"}
            options={DASHES}
            names={DASH_NAMES}
            onChange={(dash) => onPatch({ dash: dash === "solid" ? undefined : dash })}
          />
        </>
      )}
    </div>
  );
}

export function ShapeFormat({
  el,
  onPatch,
}: {
  el: SlideElement;
  onPatch: (p: ElementPatch) => void;
}) {
  const kinds = SHAPE_KINDS.filter((k) => k !== "path" || el.shape === "path");
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs font-medium">Hình vẽ</legend>
      <Select
        label="Dạng hình"
        value={el.shape ?? "rect"}
        options={kinds}
        names={SHAPE_NAMES}
        onChange={(shape) => onPatch({ shape })}
      />
      <FillStroke el={el} onPatch={onPatch} />
      <Select
        label="Chữ trong hình"
        value={el.valign ?? "middle"}
        options={["top", "middle", "bottom"] as const}
        names={{ top: "Ở trên", middle: "Ở giữa", bottom: "Ở dưới" }}
        onChange={(valign) => onPatch({ valign })}
      />
    </fieldset>
  );
}

/** Background and outline of a title or text box (off by default). */
export function TextBoxFormat({
  el,
  onPatch,
}: {
  el: SlideElement;
  onPatch: (p: ElementPatch) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs font-medium">Khung chữ</legend>
      <FillStroke el={el} onPatch={onPatch} />
    </fieldset>
  );
}

export function LineFormat({
  el,
  onPatch,
}: {
  el: SlideElement;
  onPatch: (p: ElementPatch) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs font-medium">Đường</legend>
      <div className="flex flex-wrap items-center gap-2">
        <ColorField
          label="Màu"
          allowNone={false}
          value={el.stroke ?? "#111827"}
          onChange={(stroke) => onPatch({ stroke })}
        />
        <label className="flex items-center gap-1 text-xs">
          <span className="text-muted-foreground">Độ dày</span>
          <DraftNumber
            label="Độ dày đường"
            className={`${field} w-14`}
            min={0.5}
            max={30}
            step={0.5}
            value={el.strokeW ?? 2}
            onCommit={(strokeW) => onPatch({ strokeW })}
          />
        </label>
        <Select
          label="Nét"
          value={el.dash ?? "solid"}
          options={DASHES}
          names={DASH_NAMES}
          onChange={(dash) => onPatch({ dash: dash === "solid" ? undefined : dash })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          label="Đầu"
          value={el.headStart ?? "none"}
          options={ARROW_HEADS}
          names={HEAD_NAMES}
          onChange={(h) => onPatch({ headStart: h === "none" ? undefined : h })}
        />
        <Select
          label="Cuối"
          value={el.headEnd ?? "none"}
          options={ARROW_HEADS}
          names={HEAD_NAMES}
          onChange={(h) => onPatch({ headEnd: h === "none" ? undefined : h })}
        />
      </div>
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPatch({ flipV: !el.flipV || undefined })}
          title="Đổi hướng nghiêng của đường (từ trên xuống ↔ từ dưới lên)"
        >
          <FlipVertical2 />
          Đổi chéo
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPatch({ flipH: !el.flipH || undefined, flipV: !el.flipV || undefined })}
          title="Đầu thành cuối, cuối thành đầu"
        >
          <RotateCw />
          Đảo chiều
        </Button>
      </div>
    </fieldset>
  );
}

/** Turning (any element) and mirroring (shapes, pictures). */
export function TurnFormat({
  el,
  onPatch,
}: {
  el: SlideElement;
  onPatch: (p: ElementPatch) => void;
}) {
  const flips = el.type === "shape" || el.type === "image";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1 text-xs">
        <span className="text-muted-foreground">Xoay</span>
        <DraftNumber
          label="Góc xoay (độ)"
          className={`${field} w-16`}
          min={-360}
          max={360}
          value={el.rot ?? 0}
          onCommit={(rot) => onPatch({ rot: rot % 360 === 0 ? undefined : rot })}
        />
        <span className="text-muted-foreground">độ</span>
      </label>
      {flips && (
        <>
          <Button
            type="button"
            variant={el.flipH ? "secondary" : "outline"}
            size="sm"
            aria-pressed={!!el.flipH}
            onClick={() => onPatch({ flipH: !el.flipH || undefined })}
          >
            <FlipHorizontal2 />
            Lật ngang
          </Button>
          <Button
            type="button"
            variant={el.flipV ? "secondary" : "outline"}
            size="sm"
            aria-pressed={!!el.flipV}
            onClick={() => onPatch({ flipV: !el.flipV || undefined })}
          >
            <FlipVertical2 />
            Lật dọc
          </Button>
        </>
      )}
    </div>
  );
}

/** Table: pick a cell in the small grid, type its text, colour it, merge and split, rows/columns. */
export function TableFormat({
  el,
  onPatch,
}: {
  el: SlideElement;
  onPatch: (p: ElementPatch) => void;
}) {
  const [at, setAt] = useState({ r: 0, c: 0 });
  const t = el.table;
  if (!t) return null;
  const r = Math.min(at.r, t.rows.length - 1);
  const c = Math.min(at.c, t.cols.length - 1);
  const own = ownerOf(t, r, c);
  const cell = t.rows[own.r]!.cells[own.c]!;
  const set = (table: TableData) => onPatch({ table });
  const merged = (cell.colSpan ?? 1) > 1 || (cell.rowSpan ?? 1) > 1;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs font-medium">
        Bảng {t.rows.length} hàng × {t.cols.length} cột — bấm một ô để sửa
      </legend>
      <div
        className="grid gap-px overflow-hidden rounded border bg-border"
        style={{ gridTemplateColumns: `repeat(${t.cols.length}, minmax(0, 1fr))` }}
      >
        {t.rows.flatMap((row, ri) =>
          row.cells.map((x, ci) =>
            x.covered ? null : (
              <button
                key={`${ri}-${ci}`}
                type="button"
                className={`min-h-7 truncate px-1 text-left text-xs ${
                  ri === own.r && ci === own.c ? "ring-2 ring-inset ring-primary" : ""
                }`}
                style={{
                  gridRow: `${ri + 1} / span ${x.rowSpan ?? 1}`,
                  gridColumn: `${ci + 1} / span ${x.colSpan ?? 1}`,
                  background: x.fill ?? "var(--background)",
                }}
                aria-label={`Ô hàng ${ri + 1} cột ${ci + 1}`}
                onClick={() => setAt({ r: ri, c: ci })}
              >
                {x.text.replace(/\s+/g, " ") || " "}
              </button>
            ),
          ),
        )}
      </div>
      <Textarea
        aria-label={`Nội dung ô hàng ${own.r + 1} cột ${own.c + 1}`}
        rows={2}
        value={cell.text}
        placeholder="Chữ trong ô; công thức viết trong $…$"
        onChange={(e) => set(patchCell(t, own.r, own.c, { text: e.target.value }))}
      />
      <div className="flex flex-wrap items-center gap-2">
        <ColorField
          label="Màu ô"
          value={cell.fill}
          fallback="#eff6ff"
          onChange={(fill) => set(patchCell(t, own.r, own.c, { fill }))}
        />
        <Select
          label="Chữ"
          value={cell.valign ?? "top"}
          options={["top", "middle", "bottom"] as const}
          names={{ top: "Trên", middle: "Giữa", bottom: "Dưới" }}
          onChange={(valign) => set(patchCell(t, own.r, own.c, { valign }))}
        />
      </div>
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => set(insertRow(t, own.r + 1))}
        >
          + Hàng
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={t.rows.length <= 1}
          onClick={() => {
            set(removeRow(t, own.r));
            setAt({ r: Math.max(0, own.r - 1), c });
          }}
        >
          − Hàng
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => set(insertCol(t, own.c + 1))}
        >
          + Cột
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={t.cols.length <= 1}
          onClick={() => {
            set(removeCol(t, own.c));
            setAt({ r, c: Math.max(0, own.c - 1) });
          }}
        >
          − Cột
        </Button>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => set(mergeCell(t, own.r, own.c, "right"))}
        >
          Gộp ô bên phải
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => set(mergeCell(t, own.r, own.c, "down"))}
        >
          Gộp ô bên dưới
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!merged}
          onClick={() => set(splitCell(t, own.r, own.c))}
        >
          Tách ô
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ColorField
          label="Đường kẻ"
          allowNone={false}
          value={t.border ?? "#64748b"}
          onChange={(border) => set({ ...t, border })}
        />
        <label className="flex items-center gap-1 text-xs">
          <span className="text-muted-foreground">Độ dày</span>
          <DraftNumber
            label="Độ dày đường kẻ"
            className={`${field} w-14`}
            min={0}
            max={10}
            step={0.5}
            value={t.borderW ?? 1}
            onCommit={(borderW) => set({ ...t, borderW })}
          />
        </label>
        <label className="flex items-center gap-1 text-xs">
          <span className="text-muted-foreground">Cỡ chữ</span>
          <DraftNumber
            label="Cỡ chữ của bảng"
            className={`${field} w-14`}
            min={8}
            max={120}
            value={el.fontSize ?? 18}
            onCommit={(fontSize) => onPatch({ fontSize })}
          />
        </label>
      </div>
    </fieldset>
  );
}

/** The slide's background (shown when nothing on the slide is selected). */
export function BackgroundFormat({
  slide,
  onChange,
  onApplyAll,
}: {
  slide: Slide;
  onChange: (bg: SlideBackground | undefined) => void;
  onApplyAll: () => void;
}) {
  const bg = slide.bg;
  const [error, setError] = useState("");
  const mode = bg?.image ? "image" : bg?.gradient ? "gradient" : bg?.color ? "color" : "none";
  const g = bg?.gradient ?? {
    angle: 180,
    stops: [
      { at: 0, color: "#ffffff" },
      { at: 100, color: "#dbeafe" },
    ],
  };
  async function pickImage(file: File | undefined) {
    if (!file) return;
    setError("");
    try {
      onChange({ ...bg, image: await imageFileToDataUrl(file) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được ảnh");
    }
  }
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs font-medium">Nền slide</legend>
      <div className="h-12 rounded border" style={{ background: "#fff", ...backgroundStyle(bg) }} />
      <Select
        label="Kiểu nền"
        value={mode}
        options={["none", "color", "gradient", "image"] as const}
        names={{ none: "Trắng", color: "Một màu", gradient: "Chuyển màu", image: "Ảnh" }}
        onChange={(m) =>
          onChange(
            m === "none"
              ? undefined
              : m === "color"
                ? { color: bg?.color ?? "#eff6ff" }
                : m === "gradient"
                  ? { gradient: g }
                  : { ...(bg?.color ? { color: bg.color } : {}), image: bg?.image ?? "" },
          )
        }
      />
      {mode === "color" && (
        <ColorField
          label="Màu"
          allowNone={false}
          value={bg?.color}
          onChange={(color) => onChange({ color })}
        />
      )}
      {mode === "gradient" && (
        <div className="flex flex-wrap items-center gap-2">
          <ColorField
            label="Từ"
            allowNone={false}
            value={g.stops[0]?.color}
            onChange={(color) =>
              color &&
              onChange({ gradient: { ...g, stops: [{ at: 0, color }, ...g.stops.slice(1)] } })
            }
          />
          <ColorField
            label="Đến"
            allowNone={false}
            value={g.stops.at(-1)?.color}
            onChange={(color) =>
              color &&
              onChange({ gradient: { ...g, stops: [...g.stops.slice(0, -1), { at: 100, color }] } })
            }
          />
          <label className="flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">Hướng</span>
            <DraftNumber
              label="Hướng chuyển màu (độ)"
              className={`${field} w-14`}
              min={0}
              max={360}
              value={g.angle}
              onCommit={(angle) => onChange({ gradient: { ...g, angle } })}
            />
          </label>
        </div>
      )}
      {mode === "image" && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-xs">
            <ImageIcon size={14} />
            Chọn ảnh nền
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => void pickImage(e.target.files?.[0])}
            />
          </label>
          {bg?.image ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange(bg.color ? { color: bg.color } : undefined)}
            >
              <X />
              Bỏ ảnh
            </Button>
          ) : null}
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <Button type="button" variant="outline" size="sm" onClick={onApplyAll}>
        Áp dụng nền này cho cả bài
      </Button>
    </fieldset>
  );
}
