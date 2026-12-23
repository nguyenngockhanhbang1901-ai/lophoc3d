// "Bộ màu" and the font of the whole lesson.
import { FONTS, THEMES } from "@/lib/slides/theme";
import type { SlideTheme } from "@/lib/slides/types";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { backgroundStyle } from "./SlideCanvas";

export function ThemeSwatch({
  theme,
  on,
  onPick,
}: {
  theme: SlideTheme & { name: string };
  on: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`Bộ màu ${theme.name}`}
      className={`w-28 rounded-md border-2 p-1 text-left ${on ? "border-primary" : "border-border"}`}
      onClick={onPick}
    >
      <span
        className="grid aspect-video content-center rounded px-2 text-[10px] leading-tight"
        style={{ backgroundColor: "#fff", ...backgroundStyle(theme.bg), color: theme.text }}
      >
        <b className="text-sm" style={{ color: theme.title }}>
          Tiêu đề
        </b>
        Nội dung bài
      </span>
      <span className="text-xs">{theme.name}</span>
    </button>
  );
}

export function ThemePicker({
  current,
  onApply,
  onClose,
}: {
  current: SlideTheme | undefined;
  onApply: (t: SlideTheme) => void;
  onClose: () => void;
}) {
  const now = THEMES.find((t) => t.id === current?.id) ?? THEMES[0]!;
  const withFont = (t: SlideTheme, font: string | undefined): SlideTheme => ({
    ...t,
    ...(font ? { font } : {}),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>Bộ màu, phông chữ cho cả bài</DialogTitle>
        <DialogDescription>
          Đổi cho mọi slide. Chữ hoặc nền bạn đã tự tô màu riêng được giữ nguyên. Không vừa ý thì
          bấm Hoàn tác (Ctrl + Z).
        </DialogDescription>
        <div className="flex flex-wrap gap-2">
          {THEMES.map((t) => (
            <ThemeSwatch
              key={t.id}
              theme={t}
              on={current?.id === t.id}
              onPick={() => onApply(withFont(t, current?.font))}
            />
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm">
          Phông chữ
          <select
            className="entry-select !w-auto"
            value={current?.font ?? ""}
            onChange={(e) => onApply(withFont(now, e.target.value || undefined))}
          >
            <option value="">Mặc định</option>
            {FONTS.slice(1).map((f) => (
              <option key={f} value={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
          </select>
        </label>
      </DialogContent>
    </Dialog>
  );
}
