// A textbook solid as a rotatable model. Everything mathematical (points, which parts are hidden)
// comes from src/lib/solids/figure.ts; this scene only draws it. Hidden parts are recomputed from
// the live camera every frame with the same rule as the SGK picture, so they turn dashed as the
// model is turned.
import { useEffect, useMemo, useRef, useState } from "react";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Vector3 } from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import type { Line2, OrbitControls as Controls } from "three-stdlib";
import { Eraser, Minus, PenLine, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KeepView } from "@/components/KeepView";
import { MathText } from "@/components/MathText";
import { screenPoint, placeAt } from "@/components/PlaneNamePosition";
import { applyExtras, type SolidExtra } from "@/lib/solids/extras";
import {
  inkPath,
  isHeld,
  recognizeStroke,
  shapeGeometry,
  snapAt,
  toSegment,
  type Build,
  type P2,
  type ScreenFigure,
  type Shape,
} from "@/lib/solids/ink";
import {
  add,
  angleArc,
  figureCenter,
  figurePoint,
  figureRadius,
  halfSpaces,
  inOneFace,
  lerp,
  pointHidden,
  rightMark,
  scale,
  dot,
  sub,
  type CameraView,
  type HalfSpace,
  type Overlay,
  type SolidFigure,
  type Tone,
  type V3,
} from "@/lib/solids/figure";

/** Mathematical (x right, y back, z up) → three.js (x right, y up, z towards the viewer). */
const toScene = (p: V3): [number, number, number] => [p[0], p[2], -p[1]];
const fromScene = (v: Vector3): V3 => [v.x, -v.z, v.y];

const TONE: Record<Exclude<Tone, "edge">, string> = {
  accent: "#2563eb",
  second: "#dc2626",
  third: "#16a34a",
};
/** Where the camera starts: front-right-above, like the textbook picture. */
const VIEW: V3 = [0.5, -1, 0.62];
const FOV = 30;
/** G₁ → G_1 for KaTeX; primes are already TeX. */
const labelTex = (name: string) => name.replace(/[₀-₉]/g, (c) => `_${c.charCodeAt(0) - 0x2080}`);

function Piece({
  a,
  b,
  color,
  width,
  solid,
}: {
  a: V3;
  b: V3;
  color: string;
  width: number;
  solid: readonly HalfSpace[];
}) {
  const line = useRef<Line2 | null>(null);
  const m = lerp(a, b, 0.5);
  const eye = useMemo(() => new Vector3(), []);
  useFrame(({ camera }) => {
    const l = line.current;
    if (!l) return;
    eye.copy(camera.position);
    const hidden = pointHidden(m, fromScene(eye), solid);
    if (l.material.dashed !== hidden) {
      l.material.dashed = hidden;
      l.material.needsUpdate = true;
      l.computeLineDistances();
    }
  });
  return (
    <Line
      ref={line}
      points={[toScene(a), toScene(b)]}
      color={color}
      lineWidth={width}
      dashed
      dashSize={0.12}
      gapSize={0.09}
    />
  );
}

function Patch({ points, color, opacity }: { points: V3[]; color: string; opacity: number }) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    const flat: number[] = [];
    for (let i = 1; i + 1 < points.length; i++)
      for (const p of [points[0]!, points[i]!, points[i + 1]!]) flat.push(...toScene(p));
    g.setAttribute("position", new Float32BufferAttribute(flat, 3));
    return g;
  }, [points]);
  return (
    <mesh geometry={geometry} renderOrder={-1}>
      <meshBasicMaterial
        color={color}
        transparent
        opacity={opacity}
        depthWrite={false}
        side={DoubleSide}
      />
    </mesh>
  );
}

function Labels({
  figure,
  nodes,
}: {
  figure: SolidFigure;
  nodes: React.RefObject<Record<string, HTMLDivElement | null>>;
}) {
  const center = useMemo(() => figureCenter(figure), [figure]);
  const tmp = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    const c = screenPoint(toScene(center), camera, size, tmp);
    for (const [name, p] of Object.entries(figure.points)) {
      const el = nodes.current[name];
      if (!el) continue;
      const s = screenPoint(toScene(p), camera, size, tmp);
      const custom = figure.labelDir?.[name];
      let dx = custom ? custom[0] : s.x - c.x,
        dy = custom ? custom[1] : s.y - c.y;
      const l = Math.hypot(dx, dy);
      if (!custom && l < 8) [dx, dy] = [0.7, 0.7];
      const k = 16 / (Math.hypot(dx, dy) || 1);
      placeAt(el, s.x + dx * k, s.y + dy * k, s.visible);
    }
  });
  return null;
}

/** Live camera helpers for capture and pen input, all in math coordinates / canvas pixels. */
export type ScreenApi = {
  view: () => CameraView;
  project: (p: V3) => P2;
  /** the sight ray through a canvas pixel */
  ray: (x: number, y: number) => { origin: V3; dir: V3 };
  size: () => { width: number; height: number };
  tanHalf: number;
};
function ScreenBridge({
  api,
  controls,
}: {
  api: React.MutableRefObject<ScreenApi | null>;
  controls: React.RefObject<Controls | null>;
}) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  useEffect(() => {
    const tmp = new Vector3();
    api.current = {
      view: () => ({
        eye: fromScene(camera.position),
        target: fromScene(controls.current?.target ?? new Vector3()),
        up: fromScene(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion)),
      }),
      project: (p) => {
        camera.updateMatrixWorld();
        const s = screenPoint(toScene(p), camera, sizeRef.current, tmp);
        return [s.x, s.y];
      },
      ray: (x, y) => {
        const { width, height } = sizeRef.current;
        const v = new Vector3((x / width) * 2 - 1, 1 - (y / height) * 2, 0.5).unproject(camera);
        const origin = fromScene(camera.position);
        return { origin, dir: sub(fromScene(v), origin) };
      },
      size: () => sizeRef.current,
      tanHalf: Math.tan(((FOV / 2) * Math.PI) / 180),
    };
    return () => {
      api.current = null;
    };
  }, [api, camera, controls]);
  return null;
}

/** Parameter t on line AB (A + t·AB) of the point nearest to a sight ray. */
function rayLineT(a: V3, b: V3, origin: V3, dir: V3): number {
  const u = sub(b, a),
    v = dir,
    w = sub(a, origin);
  const uu = dot(u, u),
    uv = dot(u, v),
    vv = dot(v, v),
    uw = dot(u, w),
    vw = dot(v, w);
  const den = uu * vv - uv * uv;
  return den ? (uv * vw - vv * uw) / den : 0;
}

function Ready({ onReady }: { onReady: () => void }) {
  const sent = useRef(false);
  useFrame(() => {
    if (!sent.current) {
      sent.current = true;
      requestAnimationFrame(onReady);
    }
  });
  return null;
}

type Ink = { id: number; overlay: Shape };
const EMPTY_BUILD = (): SolidExtra => ({
  points: [],
  segments: [],
  planes: [],
  marks: [],
  unlabeled: [],
});

export default function SolidView({
  figure,
  viewRef,
  onDraw,
}: {
  figure: SolidFigure;
  /** filled with a function returning the current camera (and pen ink), for "Chụp ảnh" */
  viewRef?: React.MutableRefObject<(() => CameraView) | null>;
  /**
   * Where pen geometry goes. In the editor it becomes part of the slide (return false to refuse);
   * without it (presenting) the drawing stays on this screen until "Xóa nét vẽ".
   */
  onDraw?: (build: Build) => boolean;
}) {
  const controls = useRef<Controls | null>(null);
  const nodes = useRef<Record<string, HTMLDivElement | null>>({});
  const screen = useRef<ScreenApi | null>(null);
  const [palette, setPalette] = useState<{ edge: string; face: string; ink: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [pen, setPen] = useState(false);
  const [local, setLocal] = useState<SolidExtra>(EMPTY_BUILD);
  const [ink, setInk] = useState<Ink[]>([]);
  const [stroke, setStroke] = useState<P2[] | null>(null);
  const [preview, setPreview] = useState<Shape | null>(null);
  const [snapMark, setSnapMark] = useState<P2 | null>(null);
  const [note, setNote] = useState("");
  const samples = useRef<{ p: P2; at: number }[]>([]);
  const held = useRef<Shape | null>(null);
  const inkId = useRef(0);
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return;
    const color = (token: string, fallback: string) => {
      const v = css.getPropertyValue(token).trim();
      if (!v) return fallback;
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, 1, 1);
      const p = ctx.getImageData(0, 0, 1, 1).data;
      return `rgb(${p[0]},${p[1]},${p[2]})`;
    };
    setPalette({
      edge: color("--cube-edge", "#1f2937"),
      face: color("--cube-face", "#93c5fd"),
      ink: color("--foreground", "#111827"),
    });
  }, []);

  // what is drawn: the figure plus this screen's own pen geometry when presenting
  const shown = useMemo(
    () => (onDraw ? figure : applyExtras(figure, local).figure),
    [figure, local, onDraw],
  );
  const solid = useMemo(() => halfSpaces(shown), [shown]);
  const center = useMemo(() => figureCenter(figure), [figure]);
  const radius = useMemo(() => figureRadius(figure), [figure]);
  const camera = useMemo(() => {
    const dist = (radius / Math.tan(((FOV / 2) * Math.PI) / 180)) * 1.22;
    const dir = scale(VIEW, 1 / Math.hypot(...VIEW));
    return { position: toScene(add(center, scale(dir, dist))), target: toScene(center) };
  }, [center, radius]);
  const pieces = useMemo(
    () =>
      shown.segments.flatMap((s, i) => {
        const a = figurePoint(shown, s.from),
          b = figurePoint(shown, s.to);
        const n = inOneFace(shown, s.from, s.to) ? 1 : 12;
        return Array.from({ length: n }, (_, k) => ({
          key: `${i}-${k}`,
          a: lerp(a, b, k / n),
          b: lerp(a, b, (k + 1) / n),
          tone: s.tone ?? "edge",
        }));
      }),
    [shown],
  );
  const markSize = radius * 0.09;

  // capture: the camera plus the pen ink, converted to the camera's image plane
  const inkRef = useRef(ink);
  inkRef.current = ink;
  useEffect(() => {
    if (!viewRef) return;
    viewRef.current = () => {
      const api = screen.current;
      if (!api) throw new Error("Mô hình chưa sẵn sàng");
      const { width, height } = api.size();
      const toPlane = (p: P2): [number, number] => [
        ((p[0] - width / 2) / (height / 2)) * api.tanHalf,
        ((p[1] - height / 2) / (height / 2)) * api.tanHalf,
      ];
      const overlay: Overlay[] = inkRef.current.map(({ overlay: o }) =>
        o.kind === "circle"
          ? { kind: "circle", center: toPlane(o.center), r: (o.r / (height / 2)) * api.tanHalf }
          : o.kind === "segment"
            ? { kind: "path", points: [toPlane(o.a), toPlane(o.b)] }
            : o.kind === "polygon"
              ? { kind: "path", points: o.vertices.map(toPlane), closed: true }
              : { kind: "path", points: o.points.map(toPlane) },
      );
      return { ...api.view(), overlay };
    };
    return () => {
      viewRef.current = null;
    };
  }, [viewRef]);

  function screenFigure(): ScreenFigure | null {
    const api = screen.current;
    if (!api) return null;
    const points: Record<string, P2> = {};
    for (const [n, p] of Object.entries(shown.points)) points[n] = api.project(p);
    return { points, segments: shown.segments };
  }
  const reach = (e: React.PointerEvent) => (e.pointerType === "touch" ? 26 : 18);
  function finish(shape: Shape, r: number) {
    const fig = screenFigure();
    const api = screen.current;
    if (!fig || !api) return;
    const build = shapeGeometry(shape, fig, r, (a, b, p) => {
      const ray = api.ray(p[0], p[1]);
      return rayLineT(figurePoint(shown, a), figurePoint(shown, b), ray.origin, ray.dir);
    });
    if (build) {
      if (onDraw) {
        if (!onDraw(build)) setInk((cur) => [...cur, { id: ++inkId.current, overlay: shape }]);
      } else {
        setLocal((cur) => ({
          ...cur,
          points: [...cur.points, ...build.points],
          segments: [...cur.segments, ...build.segments],
          planes: [...cur.planes, ...build.planes],
          unlabeled: [...cur.unlabeled, ...build.unlabeled],
        }));
      }
      setNote("");
      return;
    }
    setInk((cur) => [...cur, { id: ++inkId.current, overlay: shape }]);
  }
  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button > 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* some pens/boards do not support capture; drawing still works inside the model */
    }
    const box = e.currentTarget.getBoundingClientRect();
    const p: P2 = [e.clientX - box.left, e.clientY - box.top];
    samples.current = [{ p, at: e.timeStamp }];
    held.current = null;
    setPreview(null);
    setStroke([p]);
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const p: P2 = [e.clientX - box.left, e.clientY - box.top];
    const fig = screenFigure();
    const s = fig ? snapAt(p, fig, reach(e)) : null;
    setSnapMark(s && fig ? snapPosition(s, fig, p) : null);
    if (!stroke) return;
    samples.current.push({ p, at: e.timeStamp });
    if (held.current) return;
    setStroke((cur) => (cur ? [...cur, p] : cur));
  };
  // "hold the pen still for 1 s": checked on a timer, since a still pen sends no moves
  useEffect(() => {
    if (!stroke) return;
    const t = setInterval(() => {
      if (held.current || !samples.current.length) return;
      const last = samples.current[samples.current.length - 1]!;
      const now = performance.now();
      if (isHeld([...samples.current, { p: last.p, at: now }], now)) {
        const shape = recognizeStroke(samples.current.map((s) => s.p));
        if (shape.kind !== "free") {
          held.current = shape;
          setPreview(shape);
        }
      }
    }, 100);
    return () => clearInterval(t);
  }, [stroke]);
  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!stroke) return;
    const shape: Shape = held.current ?? { kind: "free", points: stroke };
    setStroke(null);
    setPreview(null);
    held.current = null;
    if (shape.kind === "free" && shape.points.length < 2) return;
    finish(shape, reach(e));
  };

  function zoom(factor: number) {
    const c = controls.current;
    if (!c) return;
    c.object.position.sub(c.target).multiplyScalar(factor).add(c.target);
    c.update();
  }
  const drawnHere = local.points.length + local.segments.length + local.planes.length > 0;
  return (
    <div
      className="cube-practice-view solid-view"
      data-scene-ready={ready || undefined}
      data-figure={figure.id}
      data-pen={pen || undefined}
      aria-label={figure.name}
    >
      {palette && (
        <Canvas camera={{ position: camera.position, fov: FOV }} dpr={[1, 1.5]}>
          {shown.faces.map((face, i) => (
            <Patch
              key={`f${i}`}
              points={face.map((n) => figurePoint(shown, n))}
              color={palette.face}
              opacity={0.12}
            />
          ))}
          {(shown.planes ?? []).map((p, i) => (
            <Patch
              key={`p${i}-${p.points.join("")}`}
              points={p.points.map((n) => figurePoint(shown, n))}
              color={TONE[p.tone]}
              opacity={0.22}
            />
          ))}
          {pieces.map((p) => (
            <Piece
              key={p.key}
              a={p.a}
              b={p.b}
              solid={solid}
              color={p.tone === "edge" ? palette.edge : TONE[p.tone]}
              width={p.tone === "edge" ? 2.6 : 3.4}
            />
          ))}
          {(shown.marks ?? []).map((m, i) => {
            const at = figurePoint(shown, m.at),
              a = figurePoint(shown, m.a),
              b = figurePoint(shown, m.b);
            const line =
              m.kind === "right"
                ? rightMark(at, a, b, markSize)
                : angleArc(at, a, b, markSize * 1.6);
            return (
              <Line
                key={`m${i}`}
                points={line.map(toScene)}
                color={m.kind === "angle" ? TONE[m.tone ?? "second"] : palette.ink}
                lineWidth={1.8}
              />
            );
          })}
          {(shown.dots ?? []).map((n) => (
            <mesh key={n} position={toScene(figurePoint(shown, n))}>
              <sphereGeometry args={[radius * 0.018, 16, 12]} />
              <meshBasicMaterial color={palette.ink} />
            </mesh>
          ))}
          <Labels figure={shown} nodes={nodes} />
          <OrbitControls
            ref={controls}
            target={camera.target}
            enabled={!pen}
            enablePan={false}
            minDistance={radius * 1.4}
            maxDistance={radius * 8}
            onChange={() => setInk((cur) => (cur.length ? [] : cur))}
          />
          <KeepView controls={controls} />
          <ScreenBridge api={screen} controls={controls} />
          <Ready onReady={() => setReady(true)} />
        </Canvas>
      )}
      {Object.keys(shown.points)
        .filter((n) => !shown.unlabeled?.includes(n))
        .map((name) => (
          <div
            key={name}
            ref={(el) => {
              nodes.current[name] = el;
            }}
            className="pair-math-label absolute left-0 top-0"
          >
            <MathText text={`$${labelTex(name)}$`} />
          </div>
        ))}
      <svg
        className="absolute inset-0 z-[2] h-full w-full"
        style={{
          pointerEvents: pen ? "auto" : "none",
          touchAction: pen ? "none" : "auto",
          cursor: pen ? "crosshair" : undefined,
        }}
        aria-hidden={!pen}
        data-testid="pen-layer"
        onPointerDown={pen ? down : undefined}
        onPointerMove={pen ? move : undefined}
        onPointerUp={pen ? up : undefined}
        onPointerCancel={pen ? up : undefined}
        onPointerLeave={() => setSnapMark(null)}
      >
        {ink.map(({ id, overlay }) => (
          <InkShape key={id} shape={overlay} />
        ))}
        {preview ? (
          <InkShape shape={preview} live />
        ) : stroke ? (
          <path
            d={inkPath(stroke)}
            fill="none"
            stroke="#7c3aed"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {snapMark ? (
          <circle
            cx={snapMark[0]}
            cy={snapMark[1]}
            r={9}
            fill="none"
            stroke="#f59e0b"
            strokeWidth={2.5}
          />
        ) : null}
      </svg>
      {pen ? (
        <p
          className="pointer-events-none absolute left-3 top-2 z-[3] rounded bg-background/85 px-2 py-1 text-xs"
          role="status"
        >
          {note ||
            "Bút: vẽ lên mô hình · giữ yên 1 giây để nắn thành đoạn thẳng, đa giác, đường tròn · vòng cam = điểm sẽ bắt"}
        </p>
      ) : null}
      <div className="scene-tools">
        <Button
          variant={pen ? "default" : "ghost"}
          size="icon"
          title={pen ? "Tắt bút (xoay mô hình)" : "Bút vẽ (bảng điện tử, cảm ứng, chuột)"}
          aria-label="Bút vẽ"
          aria-pressed={pen}
          onClick={() => {
            setPen(!pen);
            setSnapMark(null);
          }}
        >
          <PenLine />
        </Button>
        {ink.length || drawnHere ? (
          <Button
            variant="ghost"
            size="icon"
            title="Xóa nét vẽ"
            aria-label="Xóa nét vẽ"
            onClick={() => {
              setInk([]);
              setLocal(EMPTY_BUILD());
            }}
          >
            <Eraser />
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="icon"
          title="Phóng to"
          aria-label="Phóng to"
          onClick={() => zoom(0.85)}
        >
          <Plus />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="Thu nhỏ"
          aria-label="Thu nhỏ"
          onClick={() => zoom(1.15)}
        >
          <Minus />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="Góc nhìn ban đầu"
          aria-label="Góc nhìn ban đầu"
          onClick={() => controls.current?.reset()}
        >
          <RotateCcw />
        </Button>
      </div>
    </div>
  );
}

/** Where the snap ring is drawn for a snap result. */
function snapPosition(s: NonNullable<ReturnType<typeof snapAt>>, fig: ScreenFigure, p: P2): P2 {
  if (s.kind === "point") return fig.points[s.name]!;
  const a = fig.points[s.a]!,
    b = fig.points[s.b]!;
  if (s.kind === "mid") return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const t = toSegment(p, a, b).t;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function InkShape({ shape, live = false }: { shape: Shape; live?: boolean }) {
  const common = {
    fill: "none",
    stroke: live ? "#f59e0b" : "#7c3aed",
    strokeWidth: 3,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (shape.kind === "circle")
    return <circle cx={shape.center[0]} cy={shape.center[1]} r={shape.r} {...common} />;
  if (shape.kind === "segment")
    return <line x1={shape.a[0]} y1={shape.a[1]} x2={shape.b[0]} y2={shape.b[1]} {...common} />;
  if (shape.kind === "polygon")
    return <polygon points={shape.vertices.map((v) => v.join(",")).join(" ")} {...common} />;
  return <path d={inkPath(shape.points)} {...common} />;
}
