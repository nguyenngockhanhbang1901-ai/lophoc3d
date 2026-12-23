import { modelName } from "@/lib/slides/model-library";
import type { ArrowHead, ElementType, ShapeKind, SlideElement } from "@/lib/slides/types";

export const TYPE_NAMES: Record<ElementType, string> = {
  title: "Tiêu đề",
  text: "Văn bản",
  image: "Hình ảnh",
  model3d: "Mô hình 3D",
  shape: "Hình vẽ",
  line: "Đường",
  table: "Bảng",
  graph: "Đồ thị hàm số",
  video: "Video YouTube",
  geogebra: "GeoGebra",
  vartable: "Bảng biến thiên",
  trig: "Đường tròn lượng giác",
};
/** Short name of an element for lists: its kind plus the start of its text or its model. */
export function elementLabel(el: SlideElement): string {
  if (el.type === "title" || el.type === "text") {
    const t = el.text.replace(/\s+/g, " ").trim();
    return t ? (t.length > 34 ? `${t.slice(0, 34)}…` : t) : `${TYPE_NAMES[el.type]} (trống)`;
  }
  if (el.type === "shape" || el.type === "table") {
    const t = el.text.replace(/\s+/g, " ").trim();
    return t ? (t.length > 34 ? `${t.slice(0, 34)}…` : t) : TYPE_NAMES[el.type];
  }
  if (el.type === "vartable" && !el.vartable?.fn) return "Bảng xét dấu";
  if (["video", "geogebra", "vartable", "trig"].includes(el.type)) return TYPE_NAMES[el.type];
  if (el.type === "graph")
    return el.graph?.fns.length ? `Đồ thị y = ${el.graph.fns[0]!.expr}` : TYPE_NAMES.graph;
  if (el.type === "line") return el.headEnd && el.headEnd !== "none" ? "Mũi tên" : TYPE_NAMES.line;
  if (el.type === "model3d")
    return el.modelId
      ? modelName(el.modelId)
      : el.src
        ? "Mô hình của bạn"
        : "Mô hình 3D (chưa chọn)";
  return el.alt?.trim() || (el.src ? "Hình ảnh" : "Hình ảnh (chưa chọn)");
}

export const SHAPE_NAMES: Record<ShapeKind, string> = {
  rect: "Hình chữ nhật",
  roundRect: "Chữ nhật bo góc",
  ellipse: "Hình tròn, elip",
  triangle: "Tam giác",
  rtTriangle: "Tam giác vuông",
  diamond: "Hình thoi",
  parallelogram: "Hình bình hành",
  trapezoid: "Hình thang",
  pentagon: "Ngũ giác",
  hexagon: "Lục giác",
  octagon: "Bát giác",
  star5: "Ngôi sao 5 cánh",
  star4: "Ngôi sao 4 cánh",
  plus: "Dấu cộng",
  rightArrow: "Mũi tên sang phải",
  leftArrow: "Mũi tên sang trái",
  upArrow: "Mũi tên lên",
  downArrow: "Mũi tên xuống",
  leftRightArrow: "Mũi tên hai chiều",
  chevron: "Hình chữ V",
  homePlate: "Mũi tên khối",
  heart: "Trái tim",
  callout: "Khung chú thích",
  roundCallout: "Chú thích bo góc",
  ovalCallout: "Chú thích tròn",
  cloud: "Đám mây",
  path: "Hình tự do",
};
export const HEAD_NAMES: Record<ArrowHead, string> = {
  none: "Không",
  arrow: "Mũi tên",
  triangle: "Tam giác",
  stealth: "Mũi nhọn",
  oval: "Chấm tròn",
  diamond: "Hình thoi",
};
export const DASH_NAMES = {
  solid: "Liền",
  dash: "Gạch",
  dot: "Chấm",
  dashDot: "Gạch chấm",
} as const;
