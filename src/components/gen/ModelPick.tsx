// Which Gemini does the work, for every screen that calls the free models.
import { FREE, FREE_MODELS, type FreeModel } from "@/lib/ai/gemini-free";

export function ModelPick({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: FreeModel | null;
  disabled?: boolean;
  onChange: (m: FreeModel | null) => void;
}) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <select
        className="entry-select"
        disabled={disabled}
        value={value ?? ""}
        onChange={(e) => onChange((e.target.value || null) as FreeModel | null)}
      >
        <option value="">Tự động (nên dùng)</option>
        {FREE_MODELS.map((m) => (
          <option key={m} value={m}>
            Gemini {FREE[m].name}: {FREE[m].strong ? "tốt hơn" : "nhanh, nhiều lượt"}, khoảng{" "}
            {FREE[m].perDay} lượt/ngày
          </option>
        ))}
      </select>
    </label>
  );
}
