import { lazy, Suspense, useMemo } from "react";
import { LAB_MODEL, SOLID_PREFIX, isKnownModel } from "@/lib/slides/model-library";
import type { LabFigure } from "@/lib/lab3d/figure";
import { solidFigure } from "@/lib/solids/catalog";
import { EMPTY_EXTRA, applyExtras, solidExtraSchema, type SolidExtra } from "@/lib/solids/extras";
import type { Build } from "@/lib/solids/ink";
import { ModelHomeContext, type ModelLook } from "../KeepView";

const GeometryView = lazy(() => import("../GeometryView"));
const LinePairView = lazy(() => import("../LinePairView"));
const CubePracticeView = lazy(() => import("../CubePracticeView"));
const UserModelView = lazy(() => import("./UserModelView"));
const LabView = lazy(() => import("../lab3d/LabView"));
const SolidView = lazy(() => import("../solids/SolidView"));
const GoalModelViewer = lazy(() =>
  import("../ActivityOne").then((m) => ({ default: m.GoalModelViewer })),
);

/** One library model, drawn by the lesson's own scene component; sized by `.slide-model3d` to fill its box. */
export function ModelView({
  id,
  src,
  solid,
  lab,
  view,
  onView,
  onSolid,
}: {
  id: string | undefined;
  src?: string | undefined;
  solid?: SolidExtra | undefined;
  /** a figure made in "Dựng hình 3D" */
  lab?: LabFigure | undefined;
  /** the side it is shown from; `onView`, `onSolid` when it is being worked on in the editor */
  view?: ModelLook | undefined;
  onView?: ((view: ModelLook) => void) | undefined;
  onSolid?: ((solid: SolidExtra) => void) | undefined;
}) {
  const home = useMemo(() => ({ view, onView }), [view, onView]);
  // one figure object per change, so the 3D scene is not rebuilt on every render
  const figure = useMemo(() => {
    const base = id?.startsWith(SOLID_PREFIX)
      ? solidFigure(id.slice(SOLID_PREFIX.length))
      : undefined;
    return base ? applyExtras(base, solid).figure : undefined;
  }, [id, solid]);
  /** the pen of the model draws into the slide; false: what it drew does not fit the figure */
  const draw = (b: Build) => {
    const base = solidFigure(id!.slice(SOLID_PREFIX.length));
    const was = solid ?? EMPTY_EXTRA;
    const next = solidExtraSchema.safeParse({
      ...was,
      points: [...was.points, ...b.points],
      segments: [...was.segments, ...b.segments],
      planes: [...was.planes, ...b.planes],
      unlabeled: [...was.unlabeled, ...b.unlabeled],
    });
    if (!base || !next.success) return false;
    if (applyExtras(base, next.data).errors.length > applyExtras(base, solid).errors.length)
      return false;
    onSolid?.(next.data);
    return true;
  };
  const scene = (() => {
    if (!id && src)
      return (
        <div className="slide-model3d slide-model-user" data-model="user">
          <Suspense fallback={<p className="slide-model-missing">Đang tải mô hình…</p>}>
            <UserModelView src={src} />
          </Suspense>
        </div>
      );
    if (!isKnownModel(id) || (id === LAB_MODEL && !lab))
      return <p className="slide-model-missing">Mô hình không có trong thư viện</p>;
    return (
      <div className="slide-model3d" data-model={id}>
        <Suspense fallback={<p className="slide-model-missing">Đang tải mô hình…</p>}>
          {id === LAB_MODEL && lab ? (
            <LabView figure={lab} />
          ) : figure ? (
            <SolidView figure={figure} {...(onSolid && { onDraw: draw })} />
          ) : id === "line-plane-cut" ? (
            <GeometryView index={0} compact />
          ) : id === "line-plane-parallel" ? (
            <GeometryView index={1} compact />
          ) : id === "line-plane-contained" ? (
            <GeometryView index={2} compact />
          ) : id === "pair-parallel" ? (
            <LinePairView kind="parallel" />
          ) : id === "pair-intersecting" ? (
            <LinePairView kind="intersecting" />
          ) : id === "pair-coincident" ? (
            <LinePairView kind="coincident" />
          ) : id === "pair-skew" ? (
            <LinePairView kind="skew" />
          ) : id === "goal" ? (
            <GoalModelViewer highlightedMember={null} questionNumber={0} compact />
          ) : (
            <CubePracticeView />
          )}
        </Suspense>
      </div>
    );
  })();
  return <ModelHomeContext.Provider value={home}>{scene}</ModelHomeContext.Provider>;
}
