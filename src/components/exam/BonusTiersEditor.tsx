// "Đổi thành điểm cộng / trừ": any score ranges the teacher wants (up to 10), each adding or
// taking off its own points. A score in none of them changes nothing.
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { closedTiers, oddTiers, tierEnd, tiersText, type BonusTier } from "@/lib/exam/assignment";
import { NumberInput } from "./NumberInput";

/** Half the scale and up: +1; below: −1. */
export const defaultTiers = (scale: number): BonusTier[] => [
  { from: scale / 2, points: 1 },
  { from: 0, under: scale / 2, points: -1 },
];
/** Saved ranges as rows to edit. */
export const editableTiers = (tiers: BonusTier[], scale: number): BonusTier[] => {
  const rows = closedTiers(tiers).map((t) => {
    if (t.under === undefined || t.from === 0) return t;
    // "từ 7 đến dưới 8,5" is written "từ 7 đến 8,4"
    const { under, ...rest } = t;
    const step = Math.abs(under * 10 - Math.round(under * 10)) < 1e-6 ? 0.1 : 0.01;
    return { ...rest, to: Math.max(t.from, Math.round((under - step) * 100) / 100) };
  });
  return rows.length ? rows : defaultTiers(scale);
};
const MAX_TIERS = 10;
const show = (n: number) => String(n).replace(".", ",");
const tenth = (n: number) => Math.round(n * 10) / 10;

type Kind = "range" | "under" | "up";
const kindOf = (t: BonusTier): Kind =>
  t.under !== undefined ? "under" : t.to !== undefined ? "range" : "up";

function withKind(t: BonusTier, kind: Kind, scale: number): BonusTier {
  const { points } = t;
  const end = Math.min(scale, t.under ?? t.to ?? scale);
  if (kind === "under") return { from: 0, under: end > 0 ? end : scale / 2, points };
  if (kind === "up") return { from: t.from, points };
  return {
    from: t.from,
    to: t.under !== undefined ? Math.max(t.from, tenth(end - 0.1)) : end,
    points,
  };
}

/** What stops the ranges from being saved, in words, or null. */
export function tiersProblem(tiers: BonusTier[], scale: number): string | null {
  for (const t of tiers) {
    if (Math.max(t.from, t.to ?? 0, t.under ?? 0) > scale)
      return `Bài này thang điểm ${show(scale)}: mức điểm không được lớn hơn ${show(scale)}.`;
    if (tierEnd(t) <= t.from)
      return `Khoảng “từ ${show(t.from)} đến ${show(t.to ?? t.under ?? 0)}” phải từ điểm nhỏ đến điểm lớn.`;
  }
  const sorted = [...tiers].sort((a, b) => a.from - b.from);
  for (let i = 1; i < sorted.length; i++) {
    const [a, b] = [sorted[i - 1]!, sorted[i]!];
    if (tierEnd(a) > b.from + 1e-9)
      return `Hai khoảng đang trùng nhau ở điểm ${show(b.from)}, hãy sửa lại một khoảng.`;
  }
  return null;
}

/** A new range over the highest scores no range holds yet. */
export function addTier(tiers: BonusTier[], scale: number): BonusTier[] {
  const sorted = [...tiers].sort((a, b) => a.from - b.from);
  let gap: { from: number; to: number } | null = null;
  let at = 0;
  for (const t of sorted) {
    if (t.from > at + 1e-9) gap = { from: at, to: Math.max(at, tenth(t.from - 0.1)) };
    at = Math.max(at, tierEnd(t));
  }
  if (at <= scale) gap = { from: at, to: scale };
  return [...tiers, { ...(gap ?? { from: Math.max(0, scale - 1), to: scale }), points: 1 }];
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
  const put = (i: number, next: BonusTier) => onChange(tiers.map((t, j) => (j === i ? next : t)));
  const problem = tiersProblem(tiers, scale);
  const odd = oddTiers(tiers);
  const score = (label: string, value: number, onValue: (n: number) => void) => (
    <NumberInput
      label={label}
      className="h-8 w-14 px-1.5 text-right"
      min={0}
      max={100}
      step={0.05}
      value={value}
      onChange={onValue}
    />
  );
  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-2 rounded-md border p-2">
      <legend className="px-1 font-medium">Các khoảng cộng / trừ (thang điểm {show(scale)})</legend>
      {tiers.map((t, i) => {
        const kind = kindOf(t);
        const name = `Khoảng ${i + 1}`;
        const minus = t.points < 0;
        return (
          <div key={i} className="grid gap-1.5 rounded-md bg-muted/50 p-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label={`${name}: kiểu`}
                className="h-8 rounded-md border bg-background px-1"
                value={kind}
                onChange={(e) => put(i, withKind(t, e.target.value as Kind, scale))}
              >
                <option value="range">Từ … đến …</option>
                <option value="under">Dưới …</option>
                <option value="up">Từ … trở lên</option>
              </select>
              {kind !== "under" &&
                score(`${name}: từ điểm`, t.from, (from) => put(i, { ...t, from }))}
              {kind === "range" && (
                <>
                  đến
                  {score(`${name}: đến điểm`, t.to ?? scale, (to) => put(i, { ...t, to }))}
                </>
              )}
              {kind === "under" &&
                score(`${name}: dưới điểm`, t.under ?? 0, (under) => put(i, { ...t, under }))}
              {kind !== "range" && "điểm"}
            </div>
            <div className="flex items-center gap-1.5">
              <select
                aria-label={`${name}: cộng hay trừ`}
                className="h-8 rounded-md border bg-background px-1"
                value={minus ? "minus" : "plus"}
                onChange={(e) =>
                  put(i, {
                    ...t,
                    points: Math.abs(t.points) * (e.target.value === "minus" ? -1 : 1),
                  })
                }
              >
                <option value="plus">Cộng</option>
                <option value="minus">Trừ</option>
              </select>
              <NumberInput
                label={`${name}: số điểm`}
                className="h-8 w-14 px-1.5 text-right"
                min={0.05}
                max={10}
                step={0.05}
                value={Math.abs(t.points)}
                onChange={(n) => put(i, { ...t, points: minus ? -n : n })}
              />
              điểm
              {tiers.length > 1 && (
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
        Thêm khoảng
      </Button>
      {problem ? (
        <p className="text-destructive">{problem}</p>
      ) : (
        <p className="text-green-800">Áp dụng: {tiersText(tiers, scale)}</p>
      )}
      {!problem && odd ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900">
          Kiểm tra lại Cộng/Trừ: {odd}.
        </p>
      ) : null}
    </fieldset>
  );
}
