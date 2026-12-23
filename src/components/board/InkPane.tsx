// One sheet to write on: a scrolling column drawn at its own width and scaled to fit, so writing
// stays where it was put at any size. Used for the question (writing over it) and the whiteboard.
import { memo, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  inkColor,
  lowest,
  pathOf,
  ruled,
  thin,
  touched,
  type BoardStroke,
  type Paper,
} from "@/lib/board/board";

export type BoardTool = "pen" | "mark" | "line" | "erase" | "laser" | null;

const Line = memo(function Line({ s, paper }: { s: BoardStroke; paper: Paper }) {
  return (
    <path
      d={pathOf(s.p)}
      fill="none"
      stroke={inkColor(s.c, paper)}
      strokeWidth={s.w}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={s.m ? 0.4 : 1}
    />
  );
});

export function InkPane({
  width,
  strokes,
  tool = null,
  color = "#0f172a",
  size = 4,
  paper = "trang",
  onAdd,
  onErase,
  children,
  label,
  grow = false,
  fit = false,
}: {
  /** the sheet's own width; heights follow it */
  width: number;
  strokes: readonly BoardStroke[];
  tool?: BoardTool;
  color?: string;
  size?: number;
  paper?: Paper;
  onAdd?: (s: BoardStroke) => void;
  onErase?: (ids: string[]) => void;
  children?: ReactNode;
  label: string;
  /** a whiteboard: always more room below the last line */
  grow?: boolean;
  /** as tall as what is on it, no scrolling of its own (phones, paper) */
  fit?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ w: 0, h: 0 });
  const [content, setContent] = useState(0);
  const [draft, setDraft] = useState<BoardStroke | null>(null);
  const [laser, setLaser] = useState<[number, number] | null>(null);
  const live = useRef<BoardStroke | null>(null);
  const active = useRef<number | null>(null);
  const touches = useRef(new Map<number, number>());
  /** once a real pen has written, fingers and the palm only move the sheet */
  const penSeen = useRef(false);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setView({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const el = under.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setContent(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const scale = view.w ? view.w / width : 1;
  const low = lowest(strokes);
  const height = fit
    ? Math.max(content, low ? low + 30 : 0, grow ? 120 : 0)
    : Math.max(content, view.h / scale - 1, low + (grow ? (view.h / scale) * 0.6 : 20));

  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    const k = width / (r.width || 1);
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };
  const drop = () => {
    active.current = null;
    live.current = null;
    setDraft(null);
  };
  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.pointerType === "pen") penSeen.current = true;
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, e.clientY);
      // a second finger moves the sheet instead of writing
      if (penSeen.current || !tool || touches.current.size > 1) return drop();
    }
    if (!tool || e.button !== 0 || active.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    active.current = e.pointerId;
    const [x, y] = at(e);
    if (tool === "laser") setLaser([x, y]);
    else if (tool === "erase") rub([[x, y]]);
    else {
      live.current = {
        id: crypto.randomUUID().slice(0, 13),
        p: [x, y],
        c: tool === "mark" ? "#fde047" : color,
        w: tool === "mark" ? 26 : size,
        ...(tool === "mark" ? { m: 1 as const } : {}),
      };
      setDraft(live.current);
    }
  }
  const rub = (points: [number, number][]) => {
    const ids = new Set(points.flatMap(([x, y]) => touched(strokes, x, y)));
    if (ids.size) onErase?.([...ids]);
  };
  function move(e: PointerEvent<SVGSVGElement>) {
    if (e.pointerType === "touch" && touches.current.has(e.pointerId) && active.current === null) {
      const was = touches.current.get(e.pointerId)!;
      touches.current.set(e.pointerId, e.clientY);
      if (box.current) box.current.scrollTop -= (e.clientY - was) / touches.current.size;
      return;
    }
    if (tool === "laser") return setLaser(at(e));
    if (active.current !== e.pointerId) return;
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const points = (all.length ? all : [e]).map(at);
    if (tool === "erase") return rub(points);
    const s = live.current;
    if (!s) return;
    live.current =
      tool === "line"
        ? { ...s, p: ruled(s.p[0]!, s.p[1]!, ...points[points.length - 1]!) }
        : { ...s, p: [...s.p, ...points.flat()] };
    setDraft(live.current);
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    touches.current.delete(e.pointerId);
    if (active.current !== e.pointerId) return;
    const s = live.current;
    drop();
    if (s && !(tool === "line" && s.p.length < 4)) onAdd?.({ ...s, p: thin(s.p) });
  }

  return (
    <div
      ref={box}
      className="board-pane"
      data-paper={paper}
      data-fit={fit || undefined}
      role="group"
      aria-label={label}
    >
      <div className="board-sheet" style={{ height: height * scale }}>
        <div
          ref={under}
          className="board-under"
          style={{ width, transform: `scale(${scale})` }}
          inert={!!tool || undefined}
        >
          {children}
        </div>
        <svg
          ref={svg}
          className="board-ink"
          data-tool={tool ?? undefined}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="xMidYMin meet"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={(e) => {
            touches.current.delete(e.pointerId);
            if (active.current === e.pointerId) drop();
          }}
          onPointerLeave={() => setLaser(null)}
        >
          {strokes.map((s) => (
            <Line key={s.id} s={s} paper={paper} />
          ))}
          {draft && <Line s={draft} paper={paper} />}
          {tool === "laser" && laser && (
            <g fill="#ef4444">
              <circle cx={laser[0]} cy={laser[1]} r={16} opacity={0.3} />
              <circle cx={laser[0]} cy={laser[1]} r={6} />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
