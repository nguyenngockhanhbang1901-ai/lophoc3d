// A paper that was handed back, page under page, with numbered pins where something was asked.
import { useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { samePage } from "@/lib/appeals/appeals";

export interface Pin {
  key: string;
  page: number;
  x: number;
  y: number;
  ratio: number;
  label: string;
  done: boolean;
}
export interface Picked {
  page: number;
  x: number;
  y: number;
  ratio: number;
  cut: string;
}
interface Page {
  src: string;
  w: number;
  h: number;
}

/** What is around the place, small enough to be kept with the question. */
function cutOut(img: HTMLImageElement, x: number, y: number): string {
  const w = img.naturalWidth * 0.52;
  const h = Math.min(img.naturalHeight, w * 0.42);
  const sx = Math.max(0, Math.min(img.naturalWidth - w, x * img.naturalWidth - w / 2));
  const sy = Math.max(0, Math.min(img.naturalHeight - h, y * img.naturalHeight - h / 2));
  const c = document.createElement("canvas");
  c.width = 560;
  c.height = Math.round((560 * h) / w);
  const g = c.getContext("2d")!;
  g.drawImage(img, sx, sy, w, h, 0, 0, c.width, c.height);
  g.strokeStyle = "#1d4ed8";
  g.lineWidth = 3;
  const k = c.width / w;
  g.beginPath();
  g.arc((x * img.naturalWidth - sx) * k, (y * img.naturalHeight - sy) * k, 15, 0, 7);
  g.stroke();
  for (const q of [0.72, 0.5, 0.3]) {
    const out = c.toDataURL("image/jpeg", q);
    if (out.length < 78_000) return out;
  }
  c.width = 1;
  c.height = 1;
  return c.toDataURL("image/jpeg", 0.3);
}

export function PaperPages({
  url,
  pins,
  active,
  onPick,
  onPin,
}: {
  url: string;
  pins: readonly Pin[];
  /** the pin talked about now is brought into view */
  active?: string | null;
  onPick?: ((p: Picked) => void) | undefined;
  onPin?: (key: string) => void;
}) {
  const [pages, setPages] = useState<Page[]>([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [big, setBig] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let gone = false;
    setPages([]);
    setReady(false);
    setError("");
    void (async () => {
      const [r, { pagePictures }] = await Promise.all([
        fetch(url),
        import("@/lib/offline/pdf-pages"),
      ]);
      if (!r.ok) throw new Error();
      await pagePictures(new Uint8Array(await r.arrayBuffer()), (p) => {
        if (!gone) setPages((l) => [...l, p]);
        return !gone;
      });
    })()
      .then(() => !gone && setReady(true))
      .catch(() => !gone && setError("Không mở được bài, hãy tải lại trang rồi thử lại."));
    return () => {
      gone = true;
    };
  }, [url]);
  useEffect(() => {
    if (active)
      box.current
        ?.querySelector(`[data-pin="${active}"]`)
        ?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  }, [active, ready]);
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="flex-1">{!ready && !error && "Đang mở bài…"}</span>
        <Button size="sm" variant="outline" onClick={() => setBig((b) => !b)}>
          {big ? <ZoomOut /> : <ZoomIn />} {big ? "Thu nhỏ" : "Phóng to"}
        </Button>
      </div>
      {error && <p className="error-note">{error}</p>}
      <div ref={box} className="grid gap-3 overflow-x-auto">
        {pages.map((p, i) => (
          <div
            key={i}
            className="relative rounded border bg-white"
            style={{ width: big ? "200%" : "100%" }}
          >
            <img
              src={p.src}
              alt={`Trang ${i + 1}`}
              className={`block w-full ${onPick ? "cursor-crosshair" : ""}`}
              onClick={(e) => {
                if (!onPick) return;
                const r = e.currentTarget.getBoundingClientRect();
                const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
                const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
                onPick({
                  page: i,
                  x,
                  y,
                  ratio: p.h / p.w,
                  cut: cutOut(e.currentTarget, x, y),
                });
              }}
            />
            {pins
              .filter((n) => n.page === i && samePage(n.ratio, p.h / p.w))
              .map((n) => (
                <button
                  key={n.key}
                  type="button"
                  data-pin={n.key}
                  aria-label={`Chỗ hỏi ${n.label}`}
                  className={`absolute grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-sm font-bold text-white shadow ${n.done ? "bg-emerald-600" : "bg-blue-700"} ${active === n.key ? "ring-4 ring-amber-400" : ""}`}
                  style={{ left: `${n.x * 100}%`, top: `${n.y * 100}%` }}
                  onClick={() => onPin?.(n.key)}
                >
                  {n.label}
                </button>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}
