// The side a teacher has turned a model to on a slide: every scene of the library starts from it
// (editor, slide show, students) and tells the editor when it is turned again. Where nothing
// provides ModelHome (the lessons' own pages) the scenes are exactly as before.
import { createContext, useContext, useEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { OrbitControls as Controls } from "three-stdlib";

/** camera minus the point it looks at, in the scene's own units */
export type ModelLook = [number, number, number];
export interface ModelHome {
  view?: ModelLook | undefined;
  onView?: ((view: ModelLook) => void) | undefined;
}
export const ModelHomeContext = createContext<ModelHome | null>(null);

const far = (a: ModelLook, b: ModelLook) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.01 * Math.hypot(...a);

/** Inside the Canvas, after the controls. `fitted`: the scene frames itself, only tell. */
export function KeepView({
  controls,
  fitted = false,
}: {
  controls?: RefObject<Controls | null>;
  fitted?: boolean;
}) {
  const home = useContext(ModelHomeContext);
  const shared = useThree((s) => s.controls) as unknown as Controls | null;
  const latest = useRef(home);
  latest.current = home;
  const known = useRef<ModelLook | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const get = () => controls?.current ?? shared;
  const look = (c: Controls): ModelLook => {
    const p = c.object.position;
    return [p.x - c.target.x, p.y - c.target.y, p.z - c.target.z];
  };
  const place = (c: Controls, v: ModelLook) => {
    c.object.position.set(c.target.x + v[0], c.target.y + v[1], c.target.z + v[2]);
    c.update();
    known.current = look(c);
  };
  // the scene has set its own camera in effects; the first frame comes after them
  useFrame(() => {
    if (known.current) return;
    const c = get();
    if (!c) return;
    const v = latest.current?.view;
    if (v && !fitted) place(c, v);
    else known.current = look(c);
  });
  // undone in the editor: turn back
  const want = home?.view?.join();
  useEffect(() => {
    const c = get();
    const v = latest.current?.view;
    if (c && v && known.current && far(v, known.current)) place(c, v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);
  const listening = !!home?.onView;
  useEffect(() => {
    const c = controls?.current ?? shared;
    if (!c || !listening) return;
    const tell = () => {
      timer.current = null;
      const v = look(c);
      if (!known.current || !far(v, known.current)) return;
      known.current = v;
      latest.current?.onView?.(v.map((n) => Math.round(n * 1000) / 1000) as ModelLook);
    };
    const changed = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(tell, 350);
    };
    c.addEventListener("change", changed);
    return () => {
      c.removeEventListener("change", changed);
      if (timer.current) {
        clearTimeout(timer.current);
        tell();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls, shared, listening]);
  return null;
}
