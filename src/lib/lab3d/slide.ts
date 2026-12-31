// A figure of this page as part of a slide lesson (pure): it goes in whole, turns there like the
// other models and needs none of this page's commands.
import {
  MAX_ACTIVITIES,
  MAX_SLIDES_PER_ACTIVITY,
  type IdFactory,
  type Slide,
  type SlideContent,
} from "@/lib/slides/types";
import { newSlide } from "@/lib/slides/model";
import { LAB_MODEL } from "@/lib/slides/model-library";
import { labFigureSchema, type LabFigure } from "./figure";
import type { View } from "./draw";

export const viewToLook = (v: View): [number, number, number] =>
  [v.yaw, v.pitch, v.zoom].map((n) => Math.round(n * 1000) / 1000) as [number, number, number];
export const lookToView = (l: readonly number[]): View => ({
  yaw: l[0]!,
  pitch: l[1]!,
  zoom: l[2]! || 1,
});

export function labSlide(figure: LabFigure, view: View, title: string, id: IdFactory): Slide {
  const base = newSlide("title-only", id);
  const titleEl = base.elements.find((e) => e.type === "title");
  const model = {
    id: id(),
    type: "model3d" as const,
    x: 14,
    y: 17,
    w: 72,
    h: 78,
    text: "",
    anim: "immediate" as const,
    modelId: LAB_MODEL,
    lab: labFigureSchema.parse(figure),
    view: viewToLook(view),
  };
  const kept = titleEl ? [{ ...titleEl, text: title, anim: "immediate" as const }] : [];
  return { ...base, elements: [...kept, model], order: [...kept.map((e) => e.id), model.id] };
}
/** Adds the slide at the end of the lesson; null when the lesson is full. */
export function appendSlide(
  content: SlideContent,
  slide: Slide,
  id: IdFactory,
): SlideContent | null {
  const last = content.activities[content.activities.length - 1];
  if (last && last.slides.length < MAX_SLIDES_PER_ACTIVITY)
    return {
      ...content,
      activities: content.activities.map((a) =>
        a === last ? { ...a, slides: [...a.slides, slide] } : a,
      ),
    };
  if (content.activities.length >= MAX_ACTIVITIES) return null;
  return {
    ...content,
    activities: [...content.activities, { id: id(), title: "Dựng hình 3D", slides: [slide] }],
  };
}
