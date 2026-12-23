// "Định dạng" while several elements are chosen together.
import type { ReactNode } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  Bold,
  Copy,
  Trash2,
} from "lucide-react";
import { alignMany, patchMany, spreadMany, type AlignTo } from "@/lib/slides/group";
import type { ElementPatch } from "@/lib/slides/model";
import type { SlideContent, SlideElement } from "@/lib/slides/types";
import { Button } from "../ui/button";
import { ColorField } from "./FormatPanels";

const hasText = (e: SlideElement) =>
  e.type === "title" || e.type === "text" || e.type === "shape" || e.type === "table";
const hasFill = (e: SlideElement) => e.type === "shape" || e.type === "text" || e.type === "title";
const hasLine = (e: SlideElement) => hasFill(e) || e.type === "line";

export function GroupPanel({
  slideId,
  elements,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  slideId: string;
  elements: SlideElement[];
  onEdit: (fn: (c: SlideContent) => SlideContent) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const ids = elements.map((e) => e.id);
  const patch = (fits: (e: SlideElement) => boolean, p: (e: SlideElement) => ElementPatch) =>
    onEdit((c) => patchMany(c, slideId, ids, (e) => (fits(e) ? p(e) : null)));
  const button = (label: string, icon: ReactNode, act: () => void, disabled = false) => (
    <Button
      key={label}
      variant="outline"
      size="icon"
      className="h-8 w-8"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={act}
    >
      {icon}
    </Button>
  );
  const ALIGN: [AlignTo, string, ReactNode][] = [
    ["left", "Thẳng mép trái", <AlignStartVertical key="l" />],
    ["center", "Thẳng giữa theo chiều dọc", <AlignCenterVertical key="c" />],
    ["right", "Thẳng mép phải", <AlignEndVertical key="r" />],
    ["top", "Thẳng mép trên", <AlignStartHorizontal key="t" />],
    ["middle", "Thẳng giữa theo chiều ngang", <AlignCenterHorizontal key="m" />],
    ["bottom", "Thẳng mép dưới", <AlignEndHorizontal key="b" />],
  ];
  const text = elements.filter(hasText);
  const bump = (by: number) =>
    patch(hasText, (e) => ({
      fontSize: Math.max(
        8,
        Math.min(
          200,
          (e.fontSize ?? (e.type === "title" ? 40 : e.type === "table" ? 18 : 24)) + by,
        ),
      ),
    }));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <strong className="mr-auto text-sm">Đang chọn {elements.length} phần tử</strong>
        {button("Nhân bản cả nhóm", <Copy />, onDuplicate)}
        {button("Xóa cả nhóm", <Trash2 />, onDelete)}
      </div>
      <div>
        <p className="mb-1 text-xs font-medium">Căn hàng</p>
        <div className="flex flex-wrap gap-1">
          {ALIGN.map(([to, label, icon]) =>
            button(label, icon, () => onEdit((c) => alignMany(c, slideId, ids, to))),
          )}
          {button(
            "Cách đều theo chiều ngang",
            <AlignHorizontalSpaceAround />,
            () => onEdit((c) => spreadMany(c, slideId, ids, "x")),
            elements.length < 3,
          )}
          {button(
            "Cách đều theo chiều dọc",
            <AlignVerticalSpaceAround />,
            () => onEdit((c) => spreadMany(c, slideId, ids, "y")),
            elements.length < 3,
          )}
        </div>
      </div>
      {text.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium">Chữ</span>
          {button("Phóng to chữ cả nhóm", "A+", () => bump(2))}
          {button("Thu nhỏ chữ cả nhóm", "A−", () => bump(-2))}
          {button("In đậm cả nhóm", <Bold />, () =>
            patch(hasText, () => ({
              bold: !text.every((e) => e.bold ?? e.type === "title"),
            })),
          )}
          <ColorField
            label="Màu chữ"
            value={text[0]!.color}
            allowNone={false}
            onChange={(color) => patch(hasText, () => ({ color }))}
          />
        </div>
      )}
      {elements.some(hasFill) && (
        <ColorField
          label="Màu nền"
          fallback="#dbeafe"
          value={elements.find(hasFill)!.fill}
          onChange={(fill) => patch(hasFill, () => ({ fill, gradient: undefined }))}
        />
      )}
      {elements.some(hasLine) && (
        <ColorField
          label="Màu viền"
          value={elements.find(hasLine)!.stroke}
          onChange={(stroke) => patch(hasLine, () => ({ stroke }))}
        />
      )}
      <p className="text-xs text-muted-foreground">
        Shift + bấm để thêm hoặc bớt phần tử. Kéo khung ở chỗ trống để chọn nhiều cái một lần. Ctrl
        + C rồi Ctrl + V để chép sang slide hoặc bài khác.
      </p>
    </div>
  );
}
