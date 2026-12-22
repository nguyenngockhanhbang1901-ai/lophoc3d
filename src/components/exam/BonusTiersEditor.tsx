// "Đổi thành điểm cộng / trừ": the steps of an online exam's bonus, any number up to 10. The last
// row is everything below the other steps.
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tiersText, type BonusTier } from "@/lib/exam/assignment";
import { NumberInput } from "./NumberInput";

/** Half the scale and up: +1; below: −1. */
export const defaultTiers = (scale: number): BonusTier[] => [
  { from: scale / 2, points: 1 },
  { from: 0, points: -1 },
];
const MAX_TIERS = 10;
const show = (n: number) => String(n).replace(".", ",");

/** Two rows starting at the same score, or a step above the exam's scale. */
export function tiersProblem(tiers: BonusTier[], scale: number): string | null {
  if (new Set(tiers.map((t) => t.from)).size !== tiers.length)
    return "Hai mức đang bắt đầu từ cùng một điểm, hãy sửa lại một mức.";
  if (tiers.some((t) => t.from > scale))
    return `Bài này thang điểm ${show(scale)}: mức điểm không được lớn hơn ${show(scale)}.`;
  return null;
}

/** A new step halfway between the highest one and the top of the scale. */
export function addTier(tiers: BonusTier[], scale: number): BonusTier[] {
  const top = Math.max(...tiers.map((t) => t.from));
  let from = Math.round(((top + scale) / 2) * 2) / 2;
  const taken = new Set(tiers.map((t) => t.from));
  while (taken.has(from) && from > 0.5) from -= 0.5;
  const best = Math.max(...tiers.map((t) => t.points));
  return [{ from, points: Math.min(10, best + 1) }, ...tiers];
}

export function BonusTiersEditor({
  tiers,
  scale,
  onChange,
}: {
  tiers: BonusTier[];
  scale: number;
  onChange: (next: BonusTier[]) => void;
}) {
  const set = (i: number, patch: Partial<BonusTier>) =>
    onChange(tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const problem = tiersProblem(tiers, scale);
  const lowest = Math.min(...tiers.filter((t) => t.from > 0).map((t) => t.from));
  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-2 rounded-md border p-2">
      <legend className="px-1 font-medium">Các mức cộng / trừ (thang điểm {show(scale)})</legend>
      {tiers.map((t, i) => {
        const rest = t.from === 0;
        const name = rest ? "Còn lại" : `Mức ${i + 1}`;
        const sign = t.points > 0 ? "plus" : t.points < 0 ? "minus" : "none";
        return (
          <div key={i} className="flex items-center gap-1.5">
            {rest ? (
              <span className="w-[7.75rem]">
                {Number.isFinite(lowest) ? `Dưới ${show(lowest)} điểm` : "Mọi điểm"}
              </span>
            ) : (
              <span className="flex w-[7.75rem] items-center gap-1.5">
                Từ
                <NumberInput
                  label={`${name}: từ điểm`}
                  className="h-8 w-14 px-1.5 text-right"
                  min={0.05}
                  max={100}
                  step={0.05}
                  value={t.from}
                  onChange={(from) => set(i, { from })}
                />
                điểm
              </span>
            )}
            <select
              aria-label={`${name}: cộng hay trừ`}
              className="h-8 min-w-0 rounded-md border bg-background px-1"
              value={sign}
              onChange={(e) => {
                const size = Math.abs(t.points) || 1;
                const v = e.target.value;
                set(i, { points: v === "plus" ? size : v === "minus" ? -size : 0 });
              }}
            >
              <option value="plus">Cộng</option>
              <option value="minus">Trừ</option>
              <option value="none">Không đổi</option>
            </select>
            {sign !== "none" && (
              <NumberInput
                label={`${name}: số điểm`}
                className="h-8 w-14 px-1.5 text-right"
                min={0.05}
                max={10}
                step={0.05}
                value={Math.abs(t.points)}
                onChange={(n) => set(i, { points: sign === "minus" ? -n : n })}
              />
            )}
            {!rest && tiers.length > 1 && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="ml-auto h-8 w-8"
                aria-label={`Bỏ ${name.toLowerCase()}`}
                onClick={() => onChange(tiers.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            )}
          </div>
        );
      })}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="w-fit"
        disabled={tiers.length >= MAX_TIERS}
        onClick={() => onChange(addTier(tiers, scale))}
      >
        <Plus />
        Thêm mức
      </Button>
      {problem ? (
        <p className="text-destructive">{problem}</p>
      ) : (
        <p className="text-green-800">Áp dụng: {tiersText(tiers)}</p>
      )}
    </fieldset>
  );
}
