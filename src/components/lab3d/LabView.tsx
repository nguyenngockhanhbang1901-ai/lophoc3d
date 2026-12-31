// A figure made in "Dựng hình 3D" inside a slide: turned like the other models, and opened flat.
import { useContext, useRef, useState } from "react";
import { Package, PackageOpen } from "lucide-react";
import type { LabFigure } from "@/lib/lab3d/figure";
import { lookToView, viewToLook } from "@/lib/lab3d/slide";
import { ModelHomeContext } from "../KeepView";
import { LabCanvas, type LabHandle } from "./LabCanvas";
import "./lab3d.css";

export default function LabView({ figure }: { figure: LabFigure }) {
  const home = useContext(ModelHomeContext);
  const stage = useRef<LabHandle>(null);
  const [flat, setFlat] = useState(false);
  const onView = home?.onView;
  return (
    <>
      <LabCanvas
        ref={stage}
        figure={figure}
        start={home?.view ? lookToView(home.view) : undefined}
        onFold={setFlat}
        // a net is shown for a moment, it is not the side the slide keeps
        onView={onView && !flat ? (v) => onView(viewToLook(v)) : undefined}
        label={figure.title.replace(/[$\\{}]/g, "")}
      />
      {figure.body ? (
        <button
          type="button"
          className="lab-tool absolute bottom-2 right-2"
          title={flat ? "Gấp lại" : "Trải hình"}
          aria-label={flat ? "Gấp lại" : "Trải hình"}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            stage.current?.act({ k: "fold", open: !flat });
          }}
        >
          {flat ? <Package /> : <PackageOpen />}
        </button>
      ) : null}
    </>
  );
}
