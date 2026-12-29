// What belongs to one red sign on a paper: whether it underlines, its points and its remark.
import { Check, CircleHelp, Trash2, Underline, X } from "lucide-react";
import { underlined, type Mark } from "@/lib/marking/marking";
import { NumberInput } from "../exam/NumberInput";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";

const ICON = { check: Check, cross: X, ask: CircleHelp };

export function LineButton({ mark, onChange }: { mark: Mark; onChange: (m: Mark) => void }) {
  const on = underlined(mark);
  return (
    <Button
      size="sm"
      variant={on ? "default" : "outline"}
      className="h-8"
      aria-pressed={on}
      title="Gạch chân chỗ này. Kéo hai chấm xanh trên bài để gạch dài hay ngắn"
      onClick={() =>
        onChange({
          ...mark,
          line: !on,
          // a sign without any width gets a line to pull at
          ...(!on && mark.x1 - mark.x0 < 0.03 ? { x0: Math.max(0, mark.x1 - 0.2) } : {}),
        })
      }
    >
      <Underline /> Gạch chân
    </Button>
  );
}

/** A sign the teacher put down freely: it stands for no question, so its points are its own. */
export function SignRow({
  mark,
  picked,
  onPick,
  onChange,
  onDrop,
}: {
  mark: Mark;
  picked: boolean;
  onPick: () => void;
  onChange: (m: Mark) => void;
  onDrop: () => void;
}) {
  const Icon = ICON[mark.kind];
  return (
    <li
      className={`grid gap-1 rounded-md border p-2 ${picked ? "border-primary bg-primary/5" : ""}`}
      onFocus={onPick}
    >
      <div className="flex flex-wrap items-center gap-1">
        <Icon className="size-5 text-red-700" />
        <NumberInput
          className="h-8 w-20"
          label="Điểm của dấu này"
          min={-10}
          max={10}
          step={0.25}
          value={mark.points ?? 0}
          onChange={(v) => onChange({ ...mark, points: v || undefined })}
        />
        <span className="text-muted-foreground">điểm</span>
        <LineButton mark={mark} onChange={onChange} />
        <Button
          size="icon"
          variant="ghost"
          className="ml-auto size-8"
          aria-label="Xóa dấu này"
          onClick={onDrop}
        >
          <Trash2 />
        </Button>
      </div>
      <Textarea
        id={`rv-${mark.id}`}
        rows={2}
        aria-label="Ghi chú của dấu này"
        placeholder="Ghi chú (không bắt buộc)"
        maxLength={600}
        value={mark.note ?? ""}
        onChange={(e) => onChange({ ...mark, note: e.target.value })}
      />
    </li>
  );
}
