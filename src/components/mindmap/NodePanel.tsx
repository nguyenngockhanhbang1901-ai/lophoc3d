// What the chosen box holds: words and formulas, colour, picture, note, web page.
import { useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { MathField } from "@/components/exam/ExamMath";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { imageFileToDataUrl } from "@/components/slides/media-files";
import { MAX_NOTE, MAX_TEXT, type MapNode } from "@/lib/mindmap/map";
import { BRANCH_COLORS } from "@/lib/mindmap/layout";

export function NodePanel({
  node,
  isRoot,
  onPatch,
  onError,
}: {
  node: MapNode;
  isRoot: boolean;
  onPatch: (p: Partial<Omit<MapNode, "id">>, tag: string | null) => void;
  onError: (text: string) => void;
}) {
  const [link, setLink] = useState(node.link ?? "");
  const [busy, setBusy] = useState(false);
  const badLink = link.trim() !== "" && !/^https?:\/\/\S+$/i.test(link.trim());
  return (
    <div className="grid gap-4">
      <div data-panel="text">
        <MathField
          label={isRoot ? "Chủ đề ở giữa" : "Nội dung ô"}
          rows={4}
          value={node.text}
          placeholder="Gõ chữ; công thức đặt giữa hai dấu $"
          onChange={(v) => onPatch({ text: v.slice(0, MAX_TEXT) }, `text:${node.id}`)}
        />
      </div>
      <div className="grid gap-1">
        <span className="text-sm font-medium">Màu {isRoot ? "ô giữa" : "nhánh"}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {BRANCH_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Màu ${c}`}
              aria-pressed={node.color === c}
              className={`h-7 w-7 rounded-full border-2 ${node.color === c ? "border-foreground" : "border-transparent"}`}
              style={{ background: c }}
              onClick={() => onPatch({ color: c }, null)}
            />
          ))}
          <input
            type="color"
            aria-label="Màu khác"
            className="h-7 w-9 cursor-pointer rounded border"
            value={node.color ?? "#2563eb"}
            onChange={(e) => onPatch({ color: e.target.value }, `color:${node.id}`)}
          />
          {node.color && (
            <button
              type="button"
              className="text-xs text-primary underline"
              onClick={() => onPatch({ color: undefined }, null)}
            >
              Màu tự động
            </button>
          )}
        </div>
      </div>
      <div className="grid gap-1.5">
        <span className="text-sm font-medium">Ảnh trong ô</span>
        {node.image && (
          <img src={node.image} alt="Ảnh trong ô" className="max-h-32 rounded border bg-white" />
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <label className="cursor-pointer">
              <ImagePlus />
              {busy ? "Đang xử lý…" : node.image ? "Đổi ảnh" : "Chèn ảnh"}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setBusy(true);
                  imageFileToDataUrl(file)
                    .then((image) => onPatch({ image }, null))
                    .catch((x) => onError(x instanceof Error ? x.message : "Không chèn được ảnh"))
                    .finally(() => setBusy(false));
                }}
              />
            </label>
          </Button>
          {node.image && (
            <Button size="sm" variant="ghost" onClick={() => onPatch({ image: undefined }, null)}>
              <Trash2 />
              Bỏ ảnh
            </Button>
          )}
        </div>
        <span className="text-xs text-muted-foreground">
          Có thể chụp màn hình rồi dán (Ctrl+V) vào ô đang chọn.
        </span>
      </div>
      <MathField
        label="Ghi chú (bấm biểu tượng trên ô mới hiện)"
        rows={3}
        toolbar={false}
        value={node.note ?? ""}
        placeholder="Ví dụ, lời giải, chứng minh…"
        onChange={(v) => onPatch({ note: v.slice(0, MAX_NOTE) }, `note:${node.id}`)}
      />
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Đường link (video, bài tập…)</span>
        <Input
          value={link}
          placeholder="https://…"
          onChange={(e) => {
            const v = e.target.value;
            setLink(v);
            if (!v.trim() || /^https?:\/\/\S+$/i.test(v.trim()))
              onPatch({ link: v.trim().slice(0, 2000) || undefined }, `link:${node.id}`);
          }}
        />
        {badLink && <span className="text-xs text-red-700">Link phải bắt đầu bằng https://</span>}
      </label>
    </div>
  );
}
