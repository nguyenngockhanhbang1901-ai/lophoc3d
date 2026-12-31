import type { CSSProperties, ReactNode } from "react";
import { MathText } from "../MathText";
import { shownParagraphs, visibleIds } from "@/lib/slides/animation";
import {
  REFERENCE_WIDTH,
  type Slide,
  type SlideBackground,
  type SlideElement,
} from "@/lib/slides/types";
import {
  arrowHead,
  boxPx,
  dashArray,
  lineEnds,
  shapePath,
  type HeadShape,
} from "@/lib/slides/shapes";
import { cqw, fontFallback, plainParagraphs, richHtml, stepsHtml } from "./rich";
import { GeoGebraView, VideoView } from "./EmbedView";
import { TrigView } from "./TrigView";
import { VarTableView } from "./VarTableView";
import { modelName } from "@/lib/slides/model-library";
import { GraphView } from "./GraphView";
import { ModelView } from "./ModelView";
import type { ModelLook } from "../KeepView";
import { SOLID_PREFIX } from "@/lib/slides/model-library";
import type { SolidExtra } from "@/lib/solids/extras";

/** what the teacher did to a model on the slide itself */
export type ModelWork = (id: string, patch: { view: ModelLook } | { solid: SolidExtra }) => void;
import "./slides.css";

/** Text size in cqw: stored px of a 1280px slide, times the editor's fit factor. */
export function textSizeCqw(el: Pick<SlideElement, "fontSize" | "fit" | "type">): number {
  // titles 40, other text 24 (table cells 18) unless the element says
  const base = el.fontSize ?? (el.type === "title" ? 40 : 24);
  return Math.round(((base * (el.fit ?? 1)) / (REFERENCE_WIDTH / 100)) * 1000) / 1000;
}
export function textStyle(
  el: Pick<
    SlideElement,
    "fontSize" | "fit" | "type" | "bold" | "italic" | "align" | "color" | "font"
  >,
): CSSProperties {
  return {
    fontSize: `${textSizeCqw(el)}cqw`,
    fontWeight: (el.bold ?? el.type === "title") ? 700 : 400,
    fontStyle: el.italic ? "italic" : "normal",
    textAlign: el.align ?? "left",
    ...(el.color ? { color: el.color } : {}),
    ...(el.font
      ? { fontFamily: `'${el.font.replace(/[^\p{L}\p{N} -]/gu, "")}',${fontFallback(el.font)}` }
      : {}),
  };
}

/** Rotation, flips and see-through of the whole element box. */
function boxTransform(el: SlideElement, visible: boolean): CSSProperties {
  const out: CSSProperties = {};
  if (el.rot) out.transform = `rotate(${el.rot}deg)`;
  // a hidden element's opacity comes from the stylesheet (0), so it can fade in
  if (visible && el.opacity !== undefined && el.opacity < 1) out.opacity = el.opacity;
  return out;
}

/** Fill and outline of a text box (PowerPoint text boxes may have both). */
function boxFill(el: SlideElement): CSSProperties {
  const out: CSSProperties = {};
  if (el.gradient) out.backgroundImage = cssGradient(el.gradient);
  else if (el.fill) out.backgroundColor = el.fill;
  if (el.radius && el.type !== "shape") out.borderRadius = cqw(el.radius);
  if (el.stroke && (el.strokeW ?? 1) > 0)
    out.border = `${cqw(el.strokeW ?? 1)} ${el.dash && el.dash !== "solid" ? (el.dash === "dot" ? "dotted" : "dashed") : "solid"} ${el.stroke}`;
  return out;
}
export function cssGradient(g: NonNullable<SlideBackground["gradient"]>): string {
  return `linear-gradient(${g.angle}deg, ${g.stops.map((s) => `${s.color} ${s.at}%`).join(", ")})`;
}
/** The slide's own background (white when it has none). */
export function backgroundStyle(bg: SlideBackground | undefined): CSSProperties {
  if (!bg) return {};
  const layers: string[] = [];
  if (bg.image) layers.push(`url("${bg.image.replace(/["\\]/g, "")}")`);
  if (bg.gradient) layers.push(cssGradient(bg.gradient));
  return {
    ...(bg.color ? { backgroundColor: bg.color } : {}),
    ...(layers.length
      ? {
          backgroundImage: layers.join(", "),
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : {}),
  };
}

const VALIGN = { top: "flex-start", middle: "center", bottom: "flex-end" } as const;

/** The words of a text box, shape or cell: rich paragraphs, or plain text with formulas. */
function TextBody({
  el,
  shown,
}: {
  el: Pick<SlideElement, "text" | "rich" | "byParagraph" | "fit" | "aligned">;
  shown: number | undefined;
}) {
  if (el.aligned)
    return (
      <div className="slide-rich" dangerouslySetInnerHTML={{ __html: stepsHtml(el.text, shown) }} />
    );
  if (el.rich || (el.byParagraph && shown !== undefined))
    return (
      <div
        className="slide-rich"
        dangerouslySetInnerHTML={{
          __html: richHtml(el.rich ?? plainParagraphs(el.text), el.fit ?? 1, shown),
        }}
      />
    );
  return <MathText text={el.text} />;
}

function ShapeView({ el, shown }: { el: SlideElement; shown: number | undefined }) {
  const { W, H } = boxPx(el);
  const sw = el.stroke ? (el.strokeW ?? 1) : 0;
  const gradId = `g-${el.id}`;
  const flip =
    el.flipH || el.flipV
      ? `translate(${el.flipH ? W : 0} ${el.flipV ? H : 0}) scale(${el.flipH ? -1 : 1} ${el.flipV ? -1 : 1})`
      : undefined;
  const g = el.gradient;
  const a = g ? (g.angle * Math.PI) / 180 : 0;
  return (
    <>
      <svg
        className="slide-shape"
        viewBox={`0 0 ${Math.max(W, 0.01)} ${Math.max(H, 0.01)}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {g && (
          <defs>
            <linearGradient
              id={gradId}
              x1={0.5 - Math.sin(a) / 2}
              y1={0.5 + Math.cos(a) / 2}
              x2={0.5 + Math.sin(a) / 2}
              y2={0.5 - Math.cos(a) / 2}
            >
              {g.stops.map((s, i) => (
                <stop key={i} offset={`${s.at}%`} stopColor={s.color} />
              ))}
            </linearGradient>
          </defs>
        )}
        <path
          d={shapePath(el.shape ?? "rect", W, H, { radius: el.radius, d: el.d })}
          transform={flip}
          fill={g ? `url(#${gradId})` : (el.fill ?? "none")}
          stroke={sw > 0 ? el.stroke : "none"}
          strokeWidth={sw}
          strokeDasharray={dashArray(el.dash, sw)}
          strokeLinejoin="round"
        />
      </svg>
      {el.text || el.rich ? (
        <div
          className="slide-text slide-shape-text"
          style={{
            ...textStyle({ ...el, align: el.align ?? "center" }),
            justifyContent: VALIGN[el.valign ?? "middle"],
            // a callout's words sit in its body, not over its tail
            ...(el.shape?.endsWith("allout") ? { bottom: "20%" } : {}),
          }}
        >
          <TextBody el={el} shown={shown} />
        </div>
      ) : null}
    </>
  );
}

function LineView({ el }: { el: SlideElement }) {
  const { W, H } = boxPx(el);
  const sw = el.strokeW ?? 2;
  const color = el.stroke ?? "#111827";
  let { x1, y1, x2, y2 } = lineEnds(el);
  const start = arrowHead(el.headStart ?? "none", x2, y2, x1, y1, sw);
  const end = arrowHead(el.headEnd ?? "none", x1, y1, x2, y2, sw);
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  x1 += ux * start.back;
  y1 += uy * start.back;
  x2 -= ux * end.back;
  y2 -= uy * end.back;
  const head = (h: HeadShape | null, key: string) =>
    !h ? null : h.kind === "circle" ? (
      <circle key={key} cx={h.cx} cy={h.cy} r={h.r} fill={color} />
    ) : (
      <polygon
        key={key}
        points={h.points}
        fill={h.filled ? color : "none"}
        stroke={color}
        strokeWidth={h.filled ? 0 : sw}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    );
  return (
    <svg
      className="slide-shape"
      viewBox={`0 0 ${Math.max(W, 0.01)} ${Math.max(H, 0.01)}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth={sw}
        strokeDasharray={dashArray(el.dash, sw)}
        strokeLinecap={el.dash === "dot" ? "round" : "butt"}
      />
      {head(start.shape, "s")}
      {head(end.shape, "e")}
    </svg>
  );
}

function TableView({ el }: { el: SlideElement }) {
  const t = el.table;
  if (!t) return null;
  const bw = t.borderW ?? 1;
  const line = bw > 0 ? `${cqw(bw)} solid ${t.border ?? "#94a3b8"}` : "none";
  return (
    <div
      className="slide-table"
      style={{
        gridTemplateColumns: t.cols.map((c) => `${c}fr`).join(" "),
        gridTemplateRows: t.rows.map((r) => `${r.h}fr`).join(" "),
        borderTop: line,
        borderLeft: line,
        ...textStyle({ ...el, fontSize: el.fontSize ?? 18 }),
      }}
    >
      {t.rows.flatMap((row, ri) =>
        row.cells.map((cell, ci) =>
          cell.covered ? null : (
            <div
              key={`${ri}-${ci}`}
              className="slide-cell"
              style={{
                gridRow: `${ri + 1} / span ${cell.rowSpan ?? 1}`,
                gridColumn: `${ci + 1} / span ${cell.colSpan ?? 1}`,
                borderRight: line,
                borderBottom: line,
                justifyContent: VALIGN[cell.valign ?? "top"],
                ...(cell.fill ? { backgroundColor: cell.fill } : {}),
              }}
            >
              <TextBody el={{ text: cell.text, rich: cell.rich, fit: el.fit }} shown={undefined} />
            </div>
          ),
        ),
      )}
    </div>
  );
}

function ImageView({ el }: { el: SlideElement }) {
  const flip =
    el.flipH || el.flipV ? `scale(${el.flipH ? -1 : 1}, ${el.flipV ? -1 : 1})` : undefined;
  const c = el.crop;
  if (!c)
    return (
      <img
        className="slide-image"
        src={el.src}
        alt={el.alt ?? ""}
        draggable={false}
        style={flip ? { transform: flip } : undefined}
      />
    );
  // a cropped picture fills its box like PowerPoint: the kept part is stretched to the box
  const kw = Math.max(1, 100 - c.l - c.r);
  const kh = Math.max(1, 100 - c.t - c.b);
  return (
    <div className="slide-image-crop" style={flip ? { transform: flip } : undefined}>
      <img
        src={el.src}
        alt={el.alt ?? ""}
        draggable={false}
        style={{
          width: `${(100 / kw) * 100}%`,
          height: `${(100 / kh) * 100}%`,
          left: `${(-c.l / kw) * 100}%`,
          top: `${(-c.t / kh) * 100}%`,
        }}
      />
    </div>
  );
}

export function ElementView({
  el,
  visible,
  edit = false,
  number,
  shown,
  lite = false,
  still,
  work,
}: {
  el: SlideElement;
  visible: boolean;
  edit?: boolean;
  number?: number;
  /** thumbnails: a 3D model is only a labelled box (no 3D scene is started) */
  lite?: boolean;
  /** the model chosen in the editor: it can be turned and drawn on */
  work?: ModelWork | undefined;
  /** printing: the picture standing in for a 3D model */
  still?: string | undefined;
  /** "Từng đoạn": how many paragraphs are on screen (all when undefined) */
  shown?: number | undefined;
}) {
  const isText = el.type === "title" || el.type === "text";
  const textBox = (Tag: "h2" | "div", hint: string) => (
    <Tag
      className="slide-text"
      data-overflow={el.custom ? "visible" : undefined}
      style={{
        ...textStyle(el),
        ...boxFill(el),
        ...(el.valign
          ? { display: "flex", flexDirection: "column", justifyContent: VALIGN[el.valign] }
          : {}),
      }}
    >
      {edit && !el.text && !el.rich ? (
        <span className="slide-empty-hint">{hint}</span>
      ) : (
        <TextBody el={el} shown={shown} />
      )}
    </Tag>
  );
  return (
    <div
      className="slide-el"
      data-el-id={el.id}
      data-type={el.type}
      data-hidden={visible ? undefined : "true"}
      data-edit={edit ? "true" : undefined}
      data-live={work ? "true" : undefined}
      style={{
        left: `${el.x}%`,
        top: `${el.y}%`,
        width: `${el.w}%`,
        height: `${el.h}%`,
        ...boxTransform(el, visible),
      }}
    >
      {isText ? (
        el.type === "title" ? (
          textBox("h2", "Bấm đúp để nhập tiêu đề")
        ) : (
          textBox("div", "Bấm đúp để nhập văn bản")
        )
      ) : el.type === "shape" ? (
        <ShapeView el={el} shown={shown} />
      ) : el.type === "line" ? (
        <LineView el={el} />
      ) : el.type === "table" ? (
        <TableView el={el} />
      ) : el.type === "graph" ? (
        <GraphView el={el} live={!edit && !lite && visible} />
      ) : el.type === "vartable" ? (
        <VarTableView el={el} />
      ) : el.type === "trig" ? (
        <TrigView el={el} live={!edit && !lite && visible} />
      ) : el.type === "video" ? (
        <VideoView el={el} live={!edit && !lite && visible} />
      ) : el.type === "geogebra" ? (
        <GeoGebraView el={el} live={!edit && !lite && visible} />
      ) : el.type === "image" ? (
        el.src ? (
          <ImageView el={el} />
        ) : edit ? (
          <div className="slide-placeholder">Chọn hình ảnh</div>
        ) : null
      ) : // a 3D scene only starts once it is on screen
      el.modelId || el.src ? (
        still ? (
          <img className="slide-image" src={still} alt={modelName(el.modelId)} />
        ) : lite ? (
          <div className="slide-lite-model">{modelName(el.modelId)}</div>
        ) : visible || edit ? (
          <ModelView
            id={el.modelId}
            src={el.src}
            solid={el.solid}
            lab={el.lab}
            view={el.view}
            {...(work && {
              onView: (view: ModelLook) => work(el.id, { view }),
              ...(el.modelId?.startsWith(SOLID_PREFIX) && {
                onSolid: (solid: SolidExtra) => work(el.id, { solid }),
              }),
            })}
          />
        ) : null
      ) : edit ? (
        <div className="slide-placeholder">Chọn {modelName(undefined).toLowerCase()}</div>
      ) : null}
      {number !== undefined && (
        <span className="slide-order-badge" aria-hidden="true">
          {number}
        </span>
      )}
    </div>
  );
}

/** One slide, drawn from its data. `step` is how many Enters have been pressed; `edit` shows everything. */
export function SlideCanvas({
  slide,
  step = 0,
  edit = false,
  numbers,
  className = "",
  children,
  lite = false,
  stills,
  live,
}: {
  slide: Slide;
  step?: number;
  edit?: boolean;
  numbers?: ReadonlyMap<string, number>;
  className?: string;
  children?: ReactNode;
  /** thumbnails: no 3D scenes, no fading */
  lite?: boolean;
  /** printing: pictures of the 3D models, by element id (stills.tsx) */
  stills?: ReadonlyMap<string, string> | undefined;
  /** the model being worked on in the editor */
  live?: { id: string; work: ModelWork } | null;
}) {
  const shown = edit ? null : visibleIds(slide, step);
  const parts = edit ? null : shownParagraphs(slide, step);
  return (
    <div
      className={`slide-canvas ${className}`.trim()}
      data-testid="slide-canvas"
      data-layout={slide.layout}
      data-lite={lite || undefined}
      style={backgroundStyle(slide.bg)}
    >
      {slide.elements.map((el) => (
        <ElementView
          key={el.id}
          el={el}
          visible={!shown || shown.has(el.id)}
          edit={edit}
          shown={parts?.get(el.id)}
          lite={lite}
          still={stills?.get(el.id)}
          {...(live?.id === el.id && { work: live.work })}
          {...(numbers?.has(el.id) ? { number: numbers.get(el.id) as number } : {})}
        />
      ))}
      {children}
    </div>
  );
}
