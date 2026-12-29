// The teacher's pen on a paper. A stroke is drawn straight into the page while the pen moves and
// becomes part of the paper when it is lifted. A finger scrolls once a pen has been seen; two
// fingers always scroll.
import { useEffect, useRef, useState } from "react";
import { MAX_INK, onStroke, type Ink, type Paper } from "@/lib/marking/marking";
import type { Sheet1 } from "@/lib/marking/layout";
import { pathOf } from "@/lib/board/board";
import type { Tool } from "./PenBar";

type Look = { color: string; w: number };
/** correction fluid */
const COVER: Look = { color: "#ffffff", w: 38 };
const MARKER: Look = { color: "#facc15", w: 26 };
const round = (v: number) => Math.round(v * 10) / 10;

export function usePen(
  paper: Paper,
  onChange: (p: Paper) => void,
  tool: Tool,
  setTool: (t: Tool) => void,
  look: Look,
  scroller: React.RefObject<HTMLDivElement | null>,
) {
  const lines = useRef<(SVGPathElement | null)[]>([]);
  const live = useRef<{ id: number; page: number; p: number[]; rub: Paper | null } | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const penSeen = useRef(false);
  const past = useRef<Pick<Paper, "ink" | "marks">[]>([]);
  const [steps, setSteps] = useState(0);
  const latest = useRef(paper);
  latest.current = paper;
  // a photo that was turned: what is remembered belongs to the old one
  const photos = paper.pages.map((x) => x.path).join();
  useEffect(() => {
    past.current = [];
    setSteps(0);
  }, [paper.id, photos]);

  /** Every change made on the paper itself goes through here, so it can be taken back. */
  const change = (v: Pick<Partial<Paper>, "ink" | "marks">, from: Paper = latest.current) => {
    past.current = [...past.current.slice(-59), { ink: from.ink, marks: from.marks }];
    setSteps(past.current.length);
    const next = { ...latest.current, ...v };
    latest.current = next;
    onChange(next);
  };
  const undo = () => {
    const last = past.current.pop();
    setSteps(past.current.length);
    if (last) onChange({ ...latest.current, ...last });
  };

  const at = (e: { clientX: number; clientY: number }, el: Element, s: Sheet1) => {
    const r = el.getBoundingClientRect();
    return {
      x: round(((e.clientX - r.left) / r.width) * s.w),
      y: round(((e.clientY - r.top) / r.height) * s.h - s.head),
    };
  };
  const show = (n: number, d: string) => lines.current[n]?.setAttribute("d", d);
  const cancel = () => {
    const l = live.current;
    live.current = null;
    if (l) show(l.page, "");
  };
  const rub = (n: number, x: number, y: number) => {
    const had = latest.current.ink ?? [];
    const left = had.filter((s) => s.page !== n || !onStroke(s, x, y));
    if (left.length === had.length) return;
    latest.current = { ...latest.current, ink: left };
    onChange(latest.current);
  };

  /** true: the pen took it, nothing else should happen */
  const down = (e: React.PointerEvent<SVGSVGElement>, n: number, s: Sheet1): boolean => {
    if (e.pointerType === "pen") {
      penSeen.current = true;
      if (tool.t === "move") {
        // the pen touched the paper: it wants to write
        if (!(e.target as Element).closest(".mark")) setTool({ t: "pen" });
        return false;
      }
    }
    const ink = tool.t === "pen" || tool.t === "marker" || tool.t === "cover" || tool.t === "erase";
    if (e.pointerType === "touch") {
      if (tool.t === "move") return false;
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (penSeen.current || fingers.current.size > 1) {
        cancel();
        return true;
      }
    }
    if (!ink || (e.pointerType === "mouse" && e.button !== 0)) return false;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = at(e, e.currentTarget, s);
    live.current = {
      id: e.pointerId,
      page: n,
      p: [x, y],
      rub: tool.t === "erase" ? latest.current : null,
    };
    if (tool.t === "erase") rub(n, x, y);
    return true;
  };
  const move = (e: React.PointerEvent<SVGSVGElement>, s: Sheet1) => {
    const was = fingers.current.get(e.pointerId);
    if (was && !live.current) {
      const n = fingers.current.size;
      scroller.current?.scrollBy((was.x - e.clientX) / n, (was.y - e.clientY) / n);
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }
    const l = live.current;
    if (!l || l.id !== e.pointerId) return;
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const one of all.length ? all : [e]) {
      const { x, y } = at(one, e.currentTarget, s);
      if (l.rub) {
        // a quick sweep leaves gaps between its points: rub all the way along
        const [ax, ay] = l.p as [number, number];
        const n = Math.max(1, Math.ceil(Math.hypot(x - ax, y - ay) / 10));
        for (let i = 1; i <= n; i++) rub(l.page, ax + ((x - ax) * i) / n, ay + ((y - ay) * i) / n);
        l.p = [x, y];
      } else if (
        l.p.length < 5990 &&
        Math.hypot(x - l.p[l.p.length - 2]!, y - l.p[l.p.length - 1]!) > 1.6
      )
        l.p.push(x, y);
    }
    if (!l.rub) show(l.page, pathOf(l.p.map((v, i) => (i % 2 ? v + s.head : v))));
  };
  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    fingers.current.delete(e.pointerId);
    const l = live.current;
    if (!l || l.id !== e.pointerId) return;
    cancel();
    if (l.rub) {
      if (latest.current.ink !== l.rub.ink) change({}, l.rub);
      return;
    }
    if (e.type === "pointercancel") return;
    const had = latest.current.ink ?? [];
    if (had.length >= MAX_INK) return;
    const soft = tool.t === "marker";
    const stroke: Ink = {
      page: l.page,
      ...(soft ? { ...MARKER, soft } : tool.t === "cover" ? COVER : look),
      p: l.p,
    };
    change({ ink: [...had, stroke] });
  };
  const liveLook = tool.t === "marker" ? MARKER : tool.t === "cover" ? COVER : look;
  return { lines, down, move, up, change, undo, at, canUndo: steps > 0, liveLook };
}
