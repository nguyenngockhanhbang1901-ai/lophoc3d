// Draws a figure of "Dựng hình 3D" on a canvas and lets it be turned (drag), enlarged (wheel, two
// fingers) and set back (double click). The same drawing serves the page, the slides and the
// saved picture. No WebGL, so it runs on weak classroom computers and phones.
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import {
  arrowHead,
  DARK,
  drawFigure,
  facing,
  frameOf,
  homeOf,
  LIGHT,
  nameParts,
  toSvg,
  type Palette,
  type Shape,
  type View,
} from "@/lib/lab3d/draw";
import { netNormal, type LabFigure } from "@/lib/lab3d/figure";
import type { Move } from "@/lib/lab3d/gesture";
import type { Effect } from "@/lib/lab3d/rules";
import { num3 } from "@/lib/lab3d/num";

const FONT = "'Times New Roman', Times, serif";
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const tidy = (v: View): View => ({
  yaw: v.yaw,
  pitch: clamp(v.pitch, -89.9, 90),
  zoom: clamp(v.zoom, 0.35, 6),
});

function paint(ctx: CanvasRenderingContext2D, shapes: readonly Shape[], c: Palette) {
  const trace = (pts: readonly (readonly [number, number])[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const s of shapes) {
    ctx.fillStyle = ctx.strokeStyle = c[s.tone];
    ctx.globalAlpha = 1;
    if (s.k === "area") {
      ctx.globalAlpha = s.alpha;
      trace(s.pts);
      ctx.closePath();
      ctx.fill();
    } else if (s.k === "line") {
      ctx.lineWidth = s.w;
      ctx.setLineDash(s.dash ? [7, 6] : []);
      trace(s.pts);
      ctx.stroke();
      ctx.setLineDash([]);
      if (s.arrow) {
        trace(arrowHead(s.pts));
        ctx.fill();
      }
    } else if (s.k === "text") {
      const p = nameParts(s.s);
      const big = `${s.upright ? "" : "italic "}${s.size}px ${FONT}`;
      const small = `${s.upright ? "" : "italic "}${s.size * 0.65}px ${FONT}`;
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      ctx.font = big;
      const [w1, w3] = [p.main, p.high + p.end].map((t) => ctx.measureText(t).width) as [
        number,
        number,
      ];
      ctx.font = small;
      const w2 = p.low ? ctx.measureText(p.low).width : 0;
      const x = s.at[0] - (w1 + w2 + w3) / 2;
      const y = s.at[1] + s.size * 0.33;
      if (p.low) ctx.fillText(p.low, x + w1, y + s.size * 0.2);
      ctx.font = big;
      ctx.fillText(p.main, x, y);
      if (w3) ctx.fillText(p.high + p.end, x + w1 + w2, y);
    } else {
      ctx.beginPath();
      ctx.arc(s.c[0], s.c[1], s.r, 0, Math.PI * 2);
      if (s.k === "ring") {
        ctx.lineWidth = s.w;
        ctx.stroke();
      } else {
        if (s.k === "ball") ctx.globalAlpha = 0.07;
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

export interface LabHandle {
  /** what a command does to the view; false: not a thing of the view */
  act: (e: Effect) => boolean;
  /** hands in front of the camera */
  hands: (m: Move) => void;
  view: () => View;
  look: (v: View) => void;
  svg: () => string;
  png: () => Promise<Blob | null>;
}

export function LabCanvas({
  figure,
  begin,
  start,
  onView,
  onFold,
  onSpin,
  dark = false,
  names = true,
  fold: folded,
  ref,
  label,
}: {
  figure: LabFigure;
  /** another value: another figure, seen from its best side again */
  begin?: string | number;
  start?: View | undefined;
  /** told a moment after it was turned by hand */
  onView?: ((v: View) => void) | undefined;
  onFold?: ((open: boolean) => void) | undefined;
  onSpin?: ((on: boolean) => void) | undefined;
  dark?: boolean;
  names?: boolean;
  /** opened flat (kept outside) */
  fold?: boolean;
  ref?: Ref<LabHandle>;
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useMemo(() => frameOf(figure), [figure]);
  const now = useRef({ figure, frame, dark, names, onView, onFold, onSpin });
  now.current = { figure, frame, dark, names, onView, onFold, onSpin };
  const st = useRef({
    at: tidy(start ?? homeOf(figure)),
    to: tidy(start ?? homeOf(figure)),
    fold: 0,
    foldTo: 0,
    before: null as View | null,
    spin: false,
    w: 0,
    h: 0,
    raf: 0,
    last: 0,
    told: null as ReturnType<typeof setTimeout> | null,
  });

  const tools = useMemo(() => {
    const letter = () => clamp(Math.min(st.current.w, st.current.h) / 25, 13, 30);
    const shapes = (w: number, h: number, size = letter()) =>
      drawFigure(now.current.figure, st.current.at, {
        width: w,
        height: h,
        fold: st.current.fold,
        names: now.current.names,
        frame: now.current.frame,
        letter: size,
      });
    function draw() {
      const c = canvas.current;
      const { w, h } = st.current;
      if (!c || w < 2 || h < 2) return;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      // a slide is shown larger or smaller than it is laid out
      const shown = c.getBoundingClientRect().width / w || 1;
      const ratio = clamp((window.devicePixelRatio || 1) * shown, 1, 3);
      const [pw, ph] = [Math.round(w * ratio), Math.round(h * ratio)];
      if (c.width !== pw || c.height !== ph) [c.width, c.height] = [pw, ph];
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      paint(ctx, shapes(w, h), now.current.dark ? DARK : LIGHT);
    }
    function tick(t: number) {
      const s = st.current;
      s.raf = 0;
      const dt = Math.min(60, t - s.last);
      s.last = t;
      if (s.spin) {
        s.to = { ...s.to, yaw: s.to.yaw + dt * 0.02 };
        s.at = { ...s.at, yaw: s.at.yaw + dt * 0.02 };
      }
      const k = 1 - Math.exp(-dt / 70);
      const near = (a: number, b: number, eps: number) =>
        Math.abs(b - a) < eps ? b : a + (b - a) * k;
      s.at = {
        yaw: near(s.at.yaw, s.to.yaw, 0.05),
        pitch: near(s.at.pitch, s.to.pitch, 0.05),
        zoom: near(s.at.zoom, s.to.zoom, 0.002),
      };
      // the net opens at an even pace so that a class can follow it
      const step = dt / 1600;
      s.fold =
        s.fold < s.foldTo ? Math.min(s.foldTo, s.fold + step) : Math.max(s.foldTo, s.fold - step);
      draw();
      if (
        s.spin ||
        s.fold !== s.foldTo ||
        s.at.yaw !== s.to.yaw ||
        s.at.pitch !== s.to.pitch ||
        s.at.zoom !== s.to.zoom
      )
        wake();
    }
    function wake() {
      const s = st.current;
      if (s.raf) return;
      s.raf = requestAnimationFrame((t) => {
        if (t - s.last > 200) s.last = t - 16;
        tick(t);
      });
    }
    const tell = () => {
      const s = st.current;
      if (!now.current.onView) return;
      if (s.told) clearTimeout(s.told);
      s.told = setTimeout(() => now.current.onView?.(st.current.to), 350);
    };
    /** `at once`: follows the finger, otherwise it glides there */
    const go = (v: View, atOnce = false) => {
      const s = st.current;
      // the short way round
      const turn = Math.round((s.at.yaw - v.yaw) / 360) * 360;
      s.to = tidy({ ...v, yaw: v.yaw + turn });
      if (atOnce) s.at = s.to;
      wake();
      tell();
    };
    const spin = (on: boolean) => {
      if (st.current.spin === on) return;
      st.current.spin = on;
      now.current.onSpin?.(on);
      wake();
    };
    const openFlat = (open: boolean) => {
      const s = st.current;
      const body = now.current.figure.body;
      if (open === s.foldTo > 0 || !body) return;
      spin(false);
      s.foldTo = open ? 1 : 0;
      if (open) {
        s.before = s.to;
        go({ ...facing(netNormal(body), s.to), zoom: 1 });
      } else if (s.before) go(s.before);
      now.current.onFold?.(open);
      wake();
    };
    const act = (e: Effect): boolean => {
      const s = st.current;
      if (e.k === "turn") go({ ...s.to, yaw: s.to.yaw + e.yaw, pitch: s.to.pitch + e.pitch });
      else if (e.k === "zoom") go({ ...s.to, zoom: s.to.zoom * e.by });
      else if (e.k === "face") go(facing(num3(e.n), s.to));
      else if (e.k === "spin") spin(e.on);
      else if (e.k === "fold") openFlat(e.open);
      else if (e.k === "look") {
        spin(false);
        go(
          e.at === "home"
            ? homeOf(now.current.figure)
            : {
                ...s.to,
                ...{
                  top: { yaw: 0, pitch: 90 },
                  front: { yaw: 0, pitch: 0 },
                  side: { yaw: 90, pitch: 0 },
                  back: { yaw: 180, pitch: 0 },
                }[e.at],
              },
        );
      } else return false;
      return true;
    };
    return { act, draw, go, shapes, spin, wake, openFlat, letter };
  }, []);

  // another figure: from its best side, closed
  const seen = useRef(begin);
  useEffect(() => {
    if (seen.current === begin) return;
    seen.current = begin;
    const s = st.current;
    s.at = s.to = tidy(start ?? homeOf(figure));
    s.fold = s.foldTo = 0;
    s.before = null;
    if (s.spin) tools.spin(false);
    onFold?.(false);
    tools.wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [begin]);
  useEffect(() => {
    tools.wake();
  }, [figure, dark, names, tools]);
  useEffect(() => {
    if (folded !== undefined) tools.openFlat(folded);
  }, [folded, tools]);

  useEffect(() => {
    const el = box.current!;
    const s = st.current;
    const measure = () => {
      [s.w, s.h] = [el.clientWidth, el.clientHeight];
      tools.draw();
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(s.raf);
      s.raf = 0;
      if (s.told) clearTimeout(s.told);
    };
  }, [tools]);

  // drag, two fingers, wheel; heard natively so that the page does not scroll along
  useEffect(() => {
    const el = box.current!;
    const down = new Map<number, { x: number; y: number }>();
    const s = st.current;
    const spread = () => {
      const [a, b] = [...down.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const press = (e: PointerEvent) => {
      if (e.button > 0) return;
      e.stopPropagation();
      el.setPointerCapture?.(e.pointerId);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      tools.spin(false);
    };
    const move = (e: PointerEvent) => {
      const p = down.get(e.pointerId);
      if (!p) return;
      const was = spread();
      const size = Math.max(200, el.getBoundingClientRect().height);
      const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size > 1) {
        const is = spread();
        if (was > 5) tools.go({ ...s.to, zoom: (s.to.zoom * is) / was }, true);
      } else
        tools.go(
          { ...s.to, yaw: s.to.yaw - (dx / size) * 200, pitch: s.to.pitch + (dy / size) * 160 },
          true,
        );
    };
    const up = (e: PointerEvent) => down.delete(e.pointerId);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      tools.go({ ...s.to, zoom: s.to.zoom * Math.exp(-clamp(e.deltaY, -120, 120) / 500) });
    };
    const back = () => tools.act({ k: "look", at: "home" });
    el.addEventListener("pointerdown", press);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", back);
    return () => {
      el.removeEventListener("pointerdown", press);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("dblclick", back);
    };
  }, [tools]);

  useImperativeHandle(
    ref,
    () => ({
      act: tools.act,
      hands: (m) => {
        const s = st.current;
        if (!m.holding) return;
        tools.spin(false);
        tools.go({ yaw: s.to.yaw + m.yaw, pitch: s.to.pitch + m.pitch, zoom: s.to.zoom * m.zoom });
      },
      view: () => st.current.to,
      look: (v) => tools.go(v),
      svg: () => toSvg(tools.shapes(1200, 900, 34), 1200, 900, now.current.dark ? DARK : LIGHT),
      png: () =>
        new Promise((done) => {
          const c = document.createElement("canvas");
          [c.width, c.height] = [2400, 1800];
          const ctx = c.getContext("2d");
          if (!ctx) return done(null);
          ctx.fillStyle = (now.current.dark ? DARK : LIGHT).paper;
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.scale(2, 2);
          paint(ctx, tools.shapes(1200, 900, 34), now.current.dark ? DARK : LIGHT);
          c.toBlob(done, "image/png");
        }),
    }),
    [tools],
  );

  return (
    <div
      ref={box}
      className="lab-canvas"
      role="img"
      aria-label={label ?? "Hình không gian, kéo để xoay"}
    >
      <canvas ref={canvas} />
    </div>
  );
}
