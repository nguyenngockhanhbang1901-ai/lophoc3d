import { lazy, Suspense, useMemo } from "react";
import { SOLID_PREFIX, isKnownModel } from "@/lib/slides/model-library";
import { solidFigure } from "@/lib/solids/catalog";
import { applyExtras, type SolidExtra } from "@/lib/solids/extras";

const GeometryView = lazy(() => import("../GeometryView"));
const LinePairView = lazy(() => import("../LinePairView"));
const CubePracticeView = lazy(() => import("../CubePracticeView"));
const UserModelView = lazy(() => import("./UserModelView"));
const SolidView = lazy(() => import("../solids/SolidView"));
const GoalModelViewer = lazy(() =>
  import("../ActivityOne").then((m) => ({ default: m.GoalModelViewer })),
);

/** One library model, drawn by the lesson's own scene component; sized by `.slide-model3d` to fill its box. */
export function ModelView({
  id,
  src,
  solid,
}: {
  id: string | undefined;
  src?: string | undefined;
  solid?: SolidExtra | undefined;
}) {
  // one figure object per change, so the 3D scene is not rebuilt on every render
  const figure = useMemo(() => {
    const base = id?.startsWith(SOLID_PREFIX)
      ? solidFigure(id.slice(SOLID_PREFIX.length))
      : undefined;
    return base ? applyExtras(base, solid).figure : undefined;
  }, [id, solid]);
  if (!id && src)
    return (
      <div className="slide-model3d slide-model-user" data-model="user">
        <Suspense fallback={<p className="slide-model-missing">Đang tải mô hình…</p>}>
          <UserModelView src={src} />
        </Suspense>
      </div>
    );
  if (!isKnownModel(id))
    return <p className="slide-model-missing">Mô hình không có trong thư viện</p>;
  return (
    <div className="slide-model3d" data-model={id}>
      <Suspense fallback={<p className="slide-model-missing">Đang tải mô hình…</p>}>
        {figure ? (
          <SolidView figure={figure} />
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
}
