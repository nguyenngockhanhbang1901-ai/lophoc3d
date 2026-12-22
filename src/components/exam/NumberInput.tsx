// A number box that can be cleared and typed into freely: the text is only brought back into
// range when the teacher leaves the box (or presses Enter), never while typing.
import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  integer = false,
  disabled = false,
  className,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  /** round what was typed to a whole number */
  integer?: boolean;
  disabled?: boolean | undefined;
  className?: string;
  label?: string;
}) {
  // what is being typed; null = show the value itself
  const [draft, setDraft] = useState<string | null>(null);
  const before = useRef(value);
  return (
    <Input
      type="number"
      aria-label={label}
      title={label}
      className={className}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={draft ?? value}
      onFocus={(e) => {
        before.current = value;
        e.target.select();
      }}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        const n = Number(text);
        // a usable number counts at once (totals follow); anything else waits for blur
        if (text.trim() && n >= min && n <= max && (!integer || Number.isInteger(n))) onChange(n);
      }}
      onBlur={() => {
        if (draft === null) return;
        const typed = Number(draft);
        // left empty: back to the number the box had
        const n =
          draft.trim() && Number.isFinite(typed)
            ? Math.min(max, Math.max(min, integer ? Math.round(typed) : typed))
            : before.current;
        setDraft(null);
        if (n !== value) onChange(n);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
    />
  );
}
