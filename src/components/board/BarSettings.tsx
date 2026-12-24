import { HIDEABLE, type BarPrefs } from "@/lib/board/bar-prefs";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";

const PLACES = [
  ["trai", "Bên trái"],
  ["duoi", "Phía dưới"],
  ["phai", "Bên phải"],
] as const;

export function BarSettings({
  prefs,
  onChange,
  onClose,
}: {
  prefs: BarPrefs;
  onChange: (p: BarPrefs) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Sắp xếp thanh công cụ</DialogTitle>
        <DialogDescription>Nhớ riêng trên máy này.</DialogDescription>
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-semibold">Vị trí</legend>
          <div className="grid grid-cols-3 gap-2">
            {PLACES.map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={prefs.at === k}
                className={`rounded-md border px-3 py-2 text-sm ${prefs.at === k ? "border-primary bg-primary/10 font-semibold" : ""}`}
                onClick={() => onChange({ ...prefs, at: k })}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="grid gap-1 text-sm">
          <legend className="mb-1 font-semibold">Nút hiện trên thanh</legend>
          <div className="grid grid-cols-2 gap-1">
            {HIDEABLE.map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={!prefs.hide.includes(k)}
                  onChange={(e) =>
                    onChange({
                      ...prefs,
                      hide: e.target.checked
                        ? prefs.hide.filter((x) => x !== k)
                        : [...prefs.hide, k],
                    })
                  }
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 border-t pt-3 text-sm">
          <input
            type="checkbox"
            checked={prefs.pressure}
            onChange={(e) => onChange({ ...prefs, pressure: e.target.checked })}
          />
          Nét đậm nhạt theo lực bút (chỉ với bút cảm ứng có đo lực)
        </label>
      </DialogContent>
    </Dialog>
  );
}
