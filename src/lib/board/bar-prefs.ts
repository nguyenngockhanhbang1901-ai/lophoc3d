// Where the board's tools stand and which are shown: kept on this device, because a screen on the
// wall and a tablet want different things.
import { z } from "zod";

export const HIDEABLE = [
  ["size", "Ba cỡ nét"],
  ["geo", "Dựng hình"],
  ["text", "Gõ chữ"],
  ["mark", "Bút tô"],
  ["laser", "Bút laser"],
  ["clear", "Xóa trang"],
  ["paper", "Đổi nền bảng"],
  ["timer", "Đếm ngược"],
  ["names", "Gọi tên ngẫu nhiên"],
  ["calc", "Máy tính"],
] as const;
export type Hideable = (typeof HIDEABLE)[number][0];
const keys = HIDEABLE.map((h) => h[0]) as [Hideable, ...Hideable[]];
export const barPrefsSchema = z.object({
  at: z.enum(["duoi", "trai", "phai"]).catch("duoi"),
  hide: z.array(z.enum(keys)).catch([]),
  /** a pen pressed harder writes thicker */
  pressure: z.boolean().catch(true),
});
export type BarPrefs = z.infer<typeof barPrefsSchema>;
const KEY = "lophoc.sua-bai.thanh";
export function readBarPrefs(): BarPrefs {
  try {
    return barPrefsSchema.parse(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return { at: "duoi", hide: [], pressure: true };
  }
}
export function saveBarPrefs(p: BarPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private window: only this time */
  }
}

// ---------- the teacher's own letters for each ready figure
const NAMES_KEY = "lophoc.sua-bai.ten-dinh";
const ownNames = z.record(z.string().max(20), z.array(z.string().max(6)).max(12));
export type OwnNames = z.infer<typeof ownNames>;
export function readNames(): OwnNames {
  try {
    return ownNames.parse(JSON.parse(localStorage.getItem(NAMES_KEY) ?? "{}"));
  } catch {
    return {};
  }
}
export function saveNames(n: OwnNames): void {
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify(n));
  } catch {
    /* private window: only this time */
  }
}
