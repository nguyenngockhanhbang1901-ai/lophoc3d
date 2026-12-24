// "Cài đặt sổ": what is recorded in class and what each record is worth. The teacher names,
// weighs, adds and takes away the items; editItems (scores.ts) decides what happens to the
// records already made.
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BehaviorKind, BonusItem, ItemEdit } from "@/lib/gradebook/scores";

export const rowOf = (i: BonusItem): ItemEdit & { text: string } => ({
  was: i,
  good: i.points > 0 || (i.points === 0 && /^(cong_|phat|len|lam)/.test(i.kind)),
  label: i.label,
  points: Math.abs(i.points),
  text: show(Math.abs(i.points)),
});
const show = (n: number) => String(n).replace(".", ",");
/** letters only: the database takes nothing else in a kind */
export const newKind = (good: boolean): BehaviorKind => {
  const id = [...crypto.getRandomValues(new Uint8Array(10))]
    .map((b) => String.fromCharCode(97 + (b % 26)))
    .join("");
  return `${good ? "cong" : "tru"}_${id}`;
};
export function itemsProblem(rows: readonly ItemEdit[]): string {
  if (rows.some((r) => !r.label.trim())) return "Có mục cộng/trừ chưa ghi tên";
  if (rows.some((r) => !Number.isFinite(r.points) || r.points < 0 || r.points > 10))
    return "Điểm mỗi lần phải từ 0 đến 10";
  const names = rows.map((r) => r.label.trim().toLowerCase());
  const twice = rows.find((_, i) => names.indexOf(names[i]!) !== i);
  return twice ? `Có hai mục cùng tên “${twice.label.trim()}”` : "";
}

const MOST = 20;

export function BonusItems({
  before,
  rows,
  used,
  onChange,
}: {
  before: readonly BonusItem[];
  rows: (ItemEdit & { text?: string })[];
  /** records of this kind in the term */
  used: (k: BehaviorKind) => number;
  onChange: (rows: ItemEdit[]) => void;
}) {
  const set = (i: number, v: Partial<ItemEdit & { text: string }>) =>
    onChange(rows.map((r, k) => (k === i ? { ...r, ...v } : r)));
  const listed = new Set(rows.map((r) => r.was?.kind));
  const gone = before.filter((i) => !listed.has(i.kind));
  const group = (good: boolean) => (
    <section className="grid gap-1.5">
      <h4 className={`font-medium ${good ? "text-emerald-700" : "text-red-700"}`}>
        {good ? "Mục cộng điểm" : "Mục trừ điểm"}
      </h4>
      <ul className="grid gap-1.5">
        {rows.map((r, i) => {
          if (r.good !== good) return null;
          const n = r.was ? used(r.was.kind) : 0;
          const renamed = !!r.was && r.label.trim() !== r.was.label;
          return (
            <li key={r.was?.kind ?? `moi-${i}`} className="grid gap-1">
              <div className="flex items-center gap-1.5">
                <Input
                  className="h-9 min-w-0 flex-1"
                  aria-label={good ? "Tên mục cộng" : "Tên mục trừ"}
                  placeholder={good ? "Ví dụ: Giúp bạn học" : "Ví dụ: Thiếu dụng cụ học tập"}
                  maxLength={40}
                  autoFocus={!r.was && !r.label}
                  value={r.label}
                  onChange={(e) => set(i, { label: e.target.value })}
                />
                <span className={good ? "text-emerald-700" : "text-red-700"}>
                  {good ? "+" : "−"}
                </span>
                <Input
                  className="h-9 w-16 text-center"
                  inputMode="decimal"
                  aria-label={`Điểm mỗi lần ${r.label || "mục mới"}`}
                  value={r.text ?? show(r.points)}
                  onChange={(e) => {
                    const t = e.target.value.replace(/[^\d.,]/g, "");
                    set(i, { text: t, points: t ? Number(t.replace(",", ".")) : NaN });
                  }}
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8 shrink-0"
                  aria-label={`Bỏ mục ${r.label || "mới"}`}
                  onClick={() => onChange(rows.filter((_, k) => k !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
              {renamed && n > 0 && (
                <div className="grid gap-0.5 rounded-md bg-amber-50 p-2 text-xs text-amber-900">
                  <p>
                    Học kỳ này đã ghi {n} lượt “{r.was!.label}”. Các lượt đó:
                  </p>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      checked={!r.sameThing}
                      onChange={() => set(i, { sameThing: false })}
                    />
                    giữ tên cũ và điểm cũ (đổi sang việc khác)
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      checked={!!r.sameThing}
                      onChange={() => set(i, { sameThing: true })}
                    />
                    đổi theo tên mới (chỉ sửa cách gọi)
                  </label>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="justify-self-start"
        disabled={rows.length >= MOST}
        onClick={() => onChange([...rows, { was: null, good, label: "", points: 1 }])}
      >
        <Plus />
        {good ? "Thêm mục cộng" : "Thêm mục trừ"}
      </Button>
    </section>
  );
  return (
    <div className="grid gap-3">
      {group(true)}
      {group(false)}
      {gone.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">Mục đã bỏ ({gone.length})</summary>
          <ul className="mt-1 grid gap-1">
            {gone.map((i) => (
              <li key={i.kind} className="flex items-center gap-2">
                <span className="flex-1">
                  {i.label}
                  {used(i.kind) > 0 && `: ${used(i.kind)} lượt đã ghi vẫn được tính`}
                </span>
                <button
                  type="button"
                  className="text-primary underline"
                  onClick={() => onChange([...rows, rowOf(i)])}
                >
                  Dùng lại
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
