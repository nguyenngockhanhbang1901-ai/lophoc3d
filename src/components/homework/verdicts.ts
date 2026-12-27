// How a judgement looks in lists.
import type { Verdict } from "@/lib/homework/ai-mark";

type Shown = Verdict | "missing" | "waiting";
export const TONE: Record<Shown, string> = {
  right: "border-emerald-300 bg-emerald-50 text-emerald-800",
  partly: "border-amber-300 bg-amber-50 text-amber-900",
  wrong: "border-red-300 bg-red-50 text-red-800",
  unclear: "border-violet-300 bg-violet-50 text-violet-900",
  other: "border-violet-300 bg-violet-50 text-violet-900",
  missing: "border-dashed text-muted-foreground",
  waiting: "border-slate-300 bg-slate-50 text-slate-700",
};
export const SHORT: Record<Shown, string> = {
  right: "Đúng",
  partly: "Một phần",
  wrong: "Sai",
  unclear: "Chưa rõ",
  other: "Khác đề",
  missing: "Chưa làm",
  waiting: "Chưa chấm",
};
