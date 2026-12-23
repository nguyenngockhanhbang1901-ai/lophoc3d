// Photos and scans: the teacher draws a frame around each question on its page.
import { useRef, useState } from "react";
import { cutPage, type SheetPage } from "@/lib/board/read-file";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export function CutPages({
  pages,
  onCut,
}: {
  pages: SheetPage[];
  onCut: (picture: string) => void;
}) {
  const [draft, setDraft] = useState<{ page: number; box: Box } | null>(null);
  const [done, setDone] = useState<{ page: number; box: Box }[]>([]);
  const from = useRef<{ x: number; y: number } | null>(null);
  const css = (b: Box) => ({
    left: `${b.x * 100}%`,
    top: `${b.y * 100}%`,
    width: `${b.w * 100}%`,
    height: `${b.h * 100}%`,
  });
  return (
    <div className="grid gap-3">
      {pages.map((p, n) => {
        const at = (e: React.PointerEvent<HTMLDivElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          const clamp = (v: number) => Math.min(1, Math.max(0, v));
          return {
            x: clamp((e.clientX - r.left) / r.width),
            y: clamp((e.clientY - r.top) / r.height),
          };
        };
        return (
          <div
            key={p.src}
            className="board-cut rounded border"
            role="group"
            aria-label={`Trang ${n + 1}`}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              from.current = at(e);
            }}
            onPointerMove={(e) => {
              const a = from.current;
              if (!a) return;
              const b = at(e);
              setDraft({
                page: n,
                box: {
                  x: Math.min(a.x, b.x),
                  y: Math.min(a.y, b.y),
                  w: Math.abs(a.x - b.x),
                  h: Math.abs(a.y - b.y),
                },
              });
            }}
            onPointerUp={() => {
              from.current = null;
              const d = draft;
              setDraft(null);
              // a slip of the finger is no question
              if (!d || d.box.w < 0.05 || d.box.h < 0.01) return;
              setDone((l) => [...l, d]);
              void cutPage(p, d.box).then(onCut);
            }}
            onPointerCancel={() => {
              from.current = null;
              setDraft(null);
            }}
          >
            <img src={p.src} alt={`Trang ${n + 1}`} draggable={false} />
            {done
              .filter((d) => d.page === n)
              .map((d, i) => (
                <i key={i} data-done style={css(d.box)} />
              ))}
            {draft?.page === n && <i style={css(draft.box)} />}
          </div>
        );
      })}
    </div>
  );
}
