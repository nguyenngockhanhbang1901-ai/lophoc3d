// A YouTube film or a GeoGebra activity on a slide. While composing (and in thumbnails) only a
// picture is shown; the real thing opens in the lesson.
import { useEffect, useRef } from "react";
import { Shapes } from "lucide-react";
import { geogebraFrame, showTime, videoFrame, videoPicture } from "@/lib/slides/embeds";
import { boxPx } from "@/lib/slides/shapes";
import type { SlideElement } from "@/lib/slides/types";

/**
 * A click inside the frame takes the keyboard with it. It is taken back when the pointer leaves
 * the frame, so Enter and the arrows move the lesson on again.
 */
function Frame({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const back = () => {
      if (document.activeElement === el) {
        el.blur();
        window.focus();
      }
    };
    el.addEventListener("mouseleave", back);
    return () => el.removeEventListener("mouseleave", back);
  }, []);
  return (
    <iframe
      ref={ref}
      className="slide-frame-embed"
      src={src}
      title={title}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      referrerPolicy="strict-origin-when-cross-origin"
      onClick={(e) => e.stopPropagation()}
    />
  );
}

export function VideoView({ el, live }: { el: SlideElement; live: boolean }) {
  const v = el.video;
  if (!v) return <div className="slide-placeholder">Chưa chọn video</div>;
  if (live) return <Frame src={videoFrame(v)} title="Video YouTube" />;
  return (
    <div className="slide-embed-still">
      <img src={videoPicture(v)} alt="" draggable={false} />
      <span className="play" aria-hidden="true">
        ▶
      </span>
      {(v.start || v.end) && (
        <span className="part">
          {showTime(v.start ?? 0)}
          {v.end ? ` – ${showTime(v.end)}` : ""}
        </span>
      )}
    </div>
  );
}

export function GeoGebraView({ el, live }: { el: SlideElement; live: boolean }) {
  const g = el.geogebra;
  const { W, H } = boxPx(el);
  if (!g) return <div className="slide-placeholder">Chưa chọn hình GeoGebra</div>;
  if (live) return <Frame src={geogebraFrame(g, W, H)} title="GeoGebra" />;
  return (
    <div className="slide-embed-still" data-kind="geogebra">
      <Shapes aria-hidden="true" />
      <span>GeoGebra · {g.id}</span>
    </div>
  );
}
