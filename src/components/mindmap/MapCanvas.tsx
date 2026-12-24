// The drawing of a mind map: boxes with typeset formulas joined by curves, moved with one finger
// or the mouse, zoomed with the wheel or two fingers. It shows and reports; it changes nothing.
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as RPointerEvent,
} from "react";
import { ExternalLink, StickyNote } from "lucide-react";
import { MathText } from "@/components/MathText";
import type { MapLayout, MapNode } from "@/lib/mindmap/map";
import { countNodes, walk } from "@/lib/mindmap/map";
import {
  around,
  colorsOf,
  fitTo,
  layoutMap,
  openChildren,
  zoomAt,
  type Eye,
  type Laid,
  type Size,
} from "@/lib/mindmap/layout";
import "./mindmap.css";

export type DropPlace = "in" | "before" | "after";
export interface CanvasHandle {
  /** show everything (or only these nodes) */
  look: (ids?: string[], most?: number) => void;
  zoom: (by: number) => void;
  /** bring a node into the window without zooming */
  reveal: (id: string) => void;
  laid: () => Laid;
  world: () => HTMLElement | null;
}

const Inside = memo(function Inside({ node }: { node: MapNode }) {
  return (
    <>
      {node.image && <img src={node.image} alt="" draggable={false} />}
      {node.text ? (
        <MathText text={node.text} />
      ) : (
        !node.image && <span className="mm-empty">Chưa có nội dung</span>
      )}
      {node.note && (
        <span className="mm-mark" data-act="note" title="Xem ghi chú">
          <StickyNote size={14} />
        </span>
      )}
      {node.link && (
        <span className="mm-mark" data-act="link" title={node.link}>
          <ExternalLink size={14} />
        </span>
      )}
    </>
  );
});

export const MapCanvas = forwardRef<
  CanvasHandle,
  {
    root: MapNode;
    layout: MapLayout;
    className?: string;
    selected?: string | null;
    /** nodes that keep their place but are not shown yet */
    unseen?: Set<string> | undefined;
    found?: Set<string> | undefined;
    /** boxes can be moved to another place, and the view stays where it is while they change */
    canDrag?: boolean;
    onTap?: (id: string | null, act: string | null) => void;
    onDouble?: (id: string) => void;
    onDrop?: (id: string, target: string, where: DropPlace) => void;
    onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  }
>(function MapCanvas(
  {
    root,
    layout,
    className = "",
    selected = null,
    unseen,
    found,
    canDrag = false,
    onTap,
    onDouble,
    onDrop,
    onKeyDown,
  },
  ref,
) {
  const view = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<Map<string, Size>>(new Map());
  const [eye, setEye] = useState<Eye>({ x: 0, y: 0, k: 1 });
  const [glide, setGlide] = useState(false);
  const [ready, setReady] = useState(false);
  /** the reader has moved the map: from then on it is not fitted by itself */
  const moved = useRef(false);

  const nodes = useMemo(() => {
    const out: { node: MapNode; depth: number }[] = [];
    const go = (node: MapNode, depth: number) => {
      out.push({ node, depth });
      openChildren(node).forEach((c) => go(c, depth + 1));
    };
    go(root, 0);
    return out;
  }, [root]);
  const colors = useMemo(() => colorsOf(root), [root]);
  const laid = useMemo(() => layoutMap(root, sizes, layout), [root, sizes, layout]);
  const latest = useRef(laid);
  latest.current = laid;

  const measure = useCallback(() => {
    const next = new Map<string, Size>();
    world.current?.querySelectorAll<HTMLElement>("[data-node]").forEach((el) => {
      next.set(el.dataset["node"]!, { w: el.offsetWidth, h: el.offsetHeight });
    });
    setSizes((old) => {
      const same =
        old.size === next.size &&
        [...next].every(([id, s]) => {
          const o = old.get(id);
          return o && o.w === s.w && o.h === s.h;
        });
      return same ? old : next;
    });
    setReady(true);
  }, []);
  useLayoutEffect(measure, [measure, nodes]);
  useEffect(() => {
    let on = true;
    void document.fonts?.ready.then(() => on && measure());
    const fonts = document.fonts as FontFaceSet | undefined;
    const late = () => measure();
    fonts?.addEventListener?.("loadingdone", late);
    return () => {
      on = false;
      fonts?.removeEventListener?.("loadingdone", late);
    };
  }, [measure]);

  const windowSize = (): Size => ({
    w: view.current?.clientWidth || 800,
    h: view.current?.clientHeight || 500,
  });
  const fit = useCallback(() => setEye(fitTo(latest.current.bounds, windowSize())), []);
  const fitted = useRef(false);
  useLayoutEffect(() => {
    if (!ready || moved.current || (canDrag && fitted.current)) return;
    fitted.current = true;
    fit();
  }, [ready, laid, fit, canDrag]);
  useEffect(() => {
    const el = view.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (!moved.current) fit();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  useImperativeHandle(
    ref,
    () => ({
      look: (ids, most) => {
        moved.current = !!ids;
        const boxes = ids?.flatMap((id) => latest.current.boxes.get(id) ?? []);
        setGlide(true);
        setEye(fitTo(boxes?.length ? around(boxes) : latest.current.bounds, windowSize(), most));
      },
      zoom: (by) => {
        moved.current = true;
        setGlide(true);
        const s = windowSize();
        setEye((e) => zoomAt(e, s.w / 2, s.h / 2, by));
      },
      reveal: (id) => {
        const b = latest.current.boxes.get(id);
        if (!b) return;
        const s = windowSize();
        setEye((e) => {
          const [l, t] = [b.x * e.k + e.x, b.y * e.k + e.y];
          const [r, d] = [l + b.w * e.k, t + b.h * e.k];
          const dx = l < 16 ? 16 - l : r > s.w - 16 ? s.w - 16 - r : 0;
          const dy = t < 16 ? 16 - t : d > s.h - 16 ? s.h - 16 - d : 0;
          if (!dx && !dy) return e;
          moved.current = true;
          setGlide(true);
          return { ...e, x: e.x + dx, y: e.y + dy };
        });
      },
      laid: () => latest.current,
      world: () => world.current,
    }),
    [],
  );

  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      moved.current = true;
      setGlide(false);
      const r = el.getBoundingClientRect();
      const by = Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * (e.ctrlKey ? 0.01 : 0.0015));
      setEye((v) => zoomAt(v, e.clientX - r.left, e.clientY - r.top, by));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  // ---- pointers
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const act = useRef<{
    id: string | null;
    act: string | null;
    x: number;
    y: number;
    kind: "tap" | "pan" | "drag" | "pinch";
  } | null>(null);
  const [drag, setDrag] = useState<{
    id: string;
    x: number;
    y: number;
    over: string | null;
    where: DropPlace;
  } | null>(null);
  const lastTap = useRef<{ id: string; at: number } | null>(null);

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button > 0 && e.button !== 1) return;
    const t = e.target as HTMLElement;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setGlide(false);
    if (fingers.current.size === 2) {
      act.current = { id: null, act: null, x: 0, y: 0, kind: "pinch" };
      setDrag(null);
      return;
    }
    act.current = {
      id: t.closest<HTMLElement>("[data-node]")?.dataset["node"] ?? null,
      act: t.closest<HTMLElement>("[data-act]")?.dataset["act"] ?? null,
      x: e.clientX,
      y: e.clientY,
      kind: "tap",
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const dropAt = (x: number, y: number, id: string) => {
    const el = document
      .elementsFromPoint(x, y)
      .find((n) => (n as HTMLElement).dataset?.["node"]) as HTMLElement | undefined;
    const over = el?.dataset["node"] ?? null;
    if (!el || !over || over === id) return { over: null, where: "in" as DropPlace };
    const r = el.getBoundingClientRect();
    const part = (y - r.top) / r.height;
    const where: DropPlace =
      over === root.id ? "in" : part < 0.28 ? "before" : part > 0.72 ? "after" : "in";
    return { over, where };
  };
  const go = (e: RPointerEvent<HTMLDivElement>) => {
    const was = fingers.current.get(e.pointerId);
    const a = act.current;
    if (!was || !a) return;
    const now = { x: e.clientX, y: e.clientY };
    if (a.kind === "pinch") {
      const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
      fingers.current.set(e.pointerId, now);
      if (!other) return;
      const far = (p: typeof now) => Math.hypot(p.x - other.x, p.y - other.y);
      const r = view.current!.getBoundingClientRect();
      const [ox, oy] = [(was.x + other.x) / 2 - r.left, (was.y + other.y) / 2 - r.top];
      const [nx, ny] = [(now.x + other.x) / 2 - r.left, (now.y + other.y) / 2 - r.top];
      moved.current = true;
      setEye((v) => {
        const z = zoomAt(v, ox, oy, far(now) / Math.max(1, far(was)));
        return { ...z, x: z.x + nx - ox, y: z.y + ny - oy };
      });
      return;
    }
    if (a.kind === "tap") {
      if (Math.hypot(now.x - a.x, now.y - a.y) < 6) return;
      a.kind = canDrag && a.id && a.id !== root.id && !a.act ? "drag" : "pan";
    }
    fingers.current.set(e.pointerId, now);
    if (a.kind === "pan") {
      moved.current = true;
      setEye((v) => ({ ...v, x: v.x + now.x - was.x, y: v.y + now.y - was.y }));
    } else setDrag({ id: a.id!, ...now, ...dropAt(now.x, now.y, a.id!) });
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const a = act.current;
    fingers.current.delete(e.pointerId);
    if (a?.kind === "pinch") {
      if (!fingers.current.size) act.current = null;
      return;
    }
    act.current = null;
    setDrag(null);
    if (!a || e.type === "pointercancel") return;
    if (a.kind === "drag") {
      const to = dropAt(e.clientX, e.clientY, a.id!);
      if (to.over) onDrop?.(a.id!, to.over, to.where);
    } else if (a.kind === "tap") {
      const twice =
        !a.act && lastTap.current?.id === a.id && Date.now() - lastTap.current!.at < 400;
      lastTap.current = a.id && !a.act && !twice ? { id: a.id, at: Date.now() } : null;
      if (twice && onDouble) onDouble(a.id!);
      else onTap?.(a.id, a.act);
    }
  };

  const wide = (depth: number) => Math.max(1.6, 5.5 - depth * 1.4);
  return (
    <div
      ref={view}
      className={`mm-view ${className}`}
      tabIndex={0}
      role="tree"
      aria-label="Sơ đồ tư duy"
      onPointerDown={down}
      onPointerMove={go}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={onKeyDown}
    >
      <div
        ref={world}
        className={`mm-world ${glide ? "glide" : ""}`}
        style={{
          transform: `translate(${eye.x}px, ${eye.y}px) scale(${eye.k})`,
          visibility: ready ? "visible" : "hidden",
        }}
      >
        <svg className="mm-lines" aria-hidden>
          {laid.lines.map((l) => (
            <path
              key={l.to}
              d={l.d}
              fill="none"
              stroke={l.color}
              strokeWidth={wide(l.depth)}
              data-unseen={unseen?.has(l.to) ? "" : undefined}
            />
          ))}
        </svg>
        {nodes.map(({ node, depth }) => {
          const p = laid.boxes.get(node.id)!;
          const drop = drag?.over === node.id ? drag.where : undefined;
          return (
            <div
              key={node.id}
              className="mm-node"
              role="treeitem"
              aria-level={depth + 1}
              aria-selected={selected === node.id}
              data-node={node.id}
              data-depth={depth}
              data-side={p.side}
              data-selected={selected === node.id ? "" : undefined}
              data-drop={drop}
              data-dragged={drag?.id === node.id ? "" : undefined}
              data-unseen={unseen?.has(node.id) ? "" : undefined}
              data-found={found?.has(node.id) ? "" : undefined}
              onLoadCapture={node.image ? measure : undefined}
              style={
                {
                  "--c": colors.get(node.id),
                  transform: `translate(${p.x}px, ${p.y}px)`,
                } as React.CSSProperties
              }
            >
              <Inside node={node} />
              {depth > 0 && node.children.length > 0 && (node.folded || selected === node.id) && (
                <span
                  className="mm-knob"
                  data-act="fold"
                  title={node.folded ? "Mở nhánh" : "Gộp nhánh"}
                >
                  {node.folded ? countNodes(node) - 1 : "−"}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {drag && (
        <div className="mm-ghost" style={{ left: drag.x + 14, top: drag.y + 10 }}>
          <MathText text={walk(root).find((w) => w.node.id === drag.id)?.node.text || "Ô ảnh"} />
        </div>
      )}
    </div>
  );
});
