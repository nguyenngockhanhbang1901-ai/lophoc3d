// A textbook solid as a rotatable model. Everything mathematical (points, which parts are hidden)
// comes from src/lib/solids/figure.ts; this scene only draws it. Hidden parts are recomputed from
// the live camera every frame with the same rule as the SGK picture, so they turn dashed as the
// model is turned.
import { useEffect, useMemo, useRef, useState } from "react";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Vector3 } from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import type { Line2, OrbitControls as Controls } from "three-stdlib";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MathText } from "@/components/MathText";
import { screenPoint, placeAt } from "@/components/PlaneNamePosition";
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
  type CameraView,
  type HalfSpace,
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

/** Lets the page read the live camera (in math coordinates) to capture the current view. */
function CameraBridge({
  viewRef,
  controls,
}: {
  viewRef: React.MutableRefObject<(() => CameraView) | null>;
  controls: React.RefObject<Controls | null>;
}) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    viewRef.current = () => {
      const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      return {
        eye: fromScene(camera.position),
        target: fromScene(controls.current?.target ?? new Vector3()),
        up: fromScene(up),
      };
    };
    return () => {
      viewRef.current = null;
    };
  }, [camera, controls, viewRef]);
  return null;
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

export default function SolidView({
  figure,
  viewRef,
}: {
  figure: SolidFigure;
  /** filled with a function returning the current camera, for "Chụp ảnh" */
  viewRef?: React.MutableRefObject<(() => CameraView) | null>;
}) {
  const controls = useRef<Controls | null>(null);
  const nodes = useRef<Record<string, HTMLDivElement | null>>({});
  const [palette, setPalette] = useState<{ edge: string; face: string; ink: string } | null>(null);
  const [ready, setReady] = useState(false);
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

  const solid = useMemo(() => halfSpaces(figure), [figure]);
  const center = useMemo(() => figureCenter(figure), [figure]);
  const radius = useMemo(() => figureRadius(figure), [figure]);
  const camera = useMemo(() => {
    const dist = (radius / Math.tan(((FOV / 2) * Math.PI) / 180)) * 1.22;
    const dir = scale(VIEW, 1 / Math.hypot(...VIEW));
    return { position: toScene(add(center, scale(dir, dist))), target: toScene(center) };
  }, [center, radius]);
  const pieces = useMemo(
    () =>
      figure.segments.flatMap((s, i) => {
        const a = figurePoint(figure, s.from),
          b = figurePoint(figure, s.to);
        const n = inOneFace(figure, s.from, s.to) ? 1 : 12;
        return Array.from({ length: n }, (_, k) => ({
          key: `${i}-${k}`,
          a: lerp(a, b, k / n),
          b: lerp(a, b, (k + 1) / n),
          tone: s.tone ?? "edge",
        }));
      }),
    [figure],
  );
  const markSize = radius * 0.09;

  function zoom(factor: number) {
    const c = controls.current;
    if (!c) return;
    c.object.position.sub(c.target).multiplyScalar(factor).add(c.target);
    c.update();
  }
  return (
    <div
      className="cube-practice-view solid-view"
      data-scene-ready={ready || undefined}
      data-figure={figure.id}
      aria-label={figure.name}
    >
      {palette && (
        <Canvas camera={{ position: camera.position, fov: FOV }} dpr={[1, 1.5]}>
          {figure.faces.map((face, i) => (
            <Patch
              key={`f${i}`}
              points={face.map((n) => figurePoint(figure, n))}
              color={palette.face}
              opacity={0.12}
            />
          ))}
          {(figure.planes ?? []).map((p, i) => (
            <Patch
              key={`p${i}`}
              points={p.points.map((n) => figurePoint(figure, n))}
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
          {(figure.marks ?? []).map((m, i) => {
            const at = figurePoint(figure, m.at),
              a = figurePoint(figure, m.a),
              b = figurePoint(figure, m.b);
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
          {(figure.dots ?? []).map((n) => (
            <mesh key={n} position={toScene(figurePoint(figure, n))}>
              <sphereGeometry args={[radius * 0.018, 16, 12]} />
              <meshBasicMaterial color={palette.ink} />
            </mesh>
          ))}
          <Labels figure={figure} nodes={nodes} />
          <OrbitControls
            ref={controls}
            target={camera.target}
            enablePan={false}
            minDistance={radius * 1.4}
            maxDistance={radius * 8}
          />
          {viewRef ? <CameraBridge viewRef={viewRef} controls={controls} /> : null}
          <Ready onReady={() => setReady(true)} />
        </Canvas>
      )}
      {Object.keys(figure.points)
        .filter((n) => !figure.unlabeled?.includes(n))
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
      <div className="scene-tools">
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
