import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Move } from "lucide-react";
import {
  HANDLES,
  moveBox,
  nudge,
  resizeBox,
  snapMove,
  snapResize,
  type Guides,
  type Handle,
} from "@/lib/slides/boxes";
import { groupShift } from "@/lib/slides/group";
import type { Box, Slide, SlideElement } from "@/lib/slides/types";
import { isTextElement } from "@/lib/slides/fit";
import { SlideCanvas, textStyle, type ModelWork } from "./SlideCanvas";

type Drag = {
  id: string;
  handle: Handle | null;
  startX: number;
  startY: number;
  start: Box;
  keepRatio: boolean;
  /** lines may be as thin as 0.5 % */
  thin: boolean;
};
/** Text boxes and drawn shapes take typing in place. */
const typable = (el: SlideElement) => (isTextElement(el) && !el.aligned) || el.type === "shape";
const NO_GROUP: readonly string[] = [];
const NO_GUIDES: Guides = { vertical: [], horizontal: [] };
const boxStyle = (b: Box): CSSProperties => ({
  left: `${b.x}%`,
  top: `${b.y}%`,
  width: `${b.w}%`,
  height: `${b.h}%`,
});
const pick = (b: Box): Box => ({ x: b.x, y: b.y, w: b.w, h: b.h });

/**
 * The slide being edited, PowerPoint style: click to select (blue frame, 8 handles), drag to move,
 * drag a handle to resize (corners of pictures and models keep their shape; Shift keeps it for any
 * box), double-click text to type in place, arrow keys nudge (Shift = bigger steps), Delete removes.
 * Boxes snap to other boxes and to the slide centre (hold Alt to place freely). Nothing is saved
 * while dragging: the finished box is handed to `onCommitBox` once, so one drag is one undo step.
 */
export function SlideStage({
  slide,
  selectedId,
  numbers,
  onSelect,
  onCommitBox,
  onCommitText,
  onDelete,
  onDuplicate,
  onActivate,
  editRequest = null,
  group = NO_GROUP,
  onGroup,
  onMoveGroup,
  onDeleteGroup,
  onModel,
}: {
  slide: Slide;
  selectedId: string | null;
  numbers?: ReadonlyMap<string, number>;
  onSelect: (id: string | null) => void;
  onCommitBox: (id: string, box: Box) => void;
  onCommitText: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  /** Double-click on a picture or model (opens its picker). */
  onActivate: (el: SlideElement) => void;
  /** Id of a text box that should open for typing right away (a box just added). */
  editRequest?: string | null;
  /** two elements or more chosen together (Shift + click, or a frame drawn around them) */
  group?: readonly string[];
  onGroup?: (ids: string[]) => void;
  onMoveGroup?: (dx: number, dy: number) => void;
  onDeleteGroup?: () => void;
  /** a chosen model was turned or drawn on */
  onModel?: ModelWork;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<{ id: string; box: Box; guides: Guides } | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const many = group.length > 1;
  // dragging the group: how far; drawing a frame: the frame; both live only while dragging
  const groupDrag = useRef<{ startX: number; startY: number; id: string } | null>(null);
  const [shift, setShift] = useState<{ dx: number; dy: number } | null>(null);
  const frameDrag = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const [frame, setFrame] = useState<Box | null>(null);
  const live = useRef({ shift, frame });
  live.current = { shift, frame };
  const selected = many ? null : (slide.elements.find((e) => e.id === selectedId) ?? null);
  const drawn: Slide = shift
    ? {
        ...slide,
        elements: slide.elements.map((e) =>
          group.includes(e.id) ? { ...e, x: e.x + shift.dx, y: e.y + shift.dy } : e,
        ),
      }
    : draft
      ? {
          ...slide,
          elements: slide.elements.map((e) => (e.id === draft.id ? { ...e, ...draft.box } : e)),
        }
      : slide;
  const shown = many ? null : (drawn.elements.find((e) => e.id === selectedId) ?? null);

  /** a chosen model takes the mouse itself: it turns; it is moved by its frame and its grip */
  const worked =
    onModel && shown?.type === "model3d" && (shown.modelId || shown.src)
      ? { id: shown.id, work: onModel }
      : null;

  useEffect(() => {
    const el = editRequest ? slide.elements.find((e) => e.id === editRequest) : undefined;
    if (el && typable(el)) setEditing({ id: el.id, text: el.text });
    // only when a new request arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRequest]);

  // A slide switch or an outside change ends any typing in place.
  useEffect(() => {
    setEditing((cur) => (cur && slide.elements.some((e) => e.id === cur.id) ? cur : null));
  }, [slide]);

  function percent(clientX: number, clientY: number, from: { startX: number; startY: number }) {
    const canvas = wrap.current?.querySelector(".slide-canvas");
    const r = canvas?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return { dx: 0, dy: 0 };
    return {
      dx: ((clientX - from.startX) / r.width) * 100,
      dy: ((clientY - from.startY) / r.height) * 100,
    };
  }

  useEffect(() => {
    function onMove(e: globalThis.PointerEvent) {
      if (groupDrag.current) {
        const by = percent(e.clientX, e.clientY, groupDrag.current);
        const boxes = slide.elements.filter((x) => group.includes(x.id)).map(pick);
        setShift(groupShift(boxes, by.dx, by.dy));
        return;
      }
      if (frameDrag.current) {
        const f = frameDrag.current;
        const { dx, dy } = percent(e.clientX, e.clientY, f);
        setFrame({
          x: Math.min(f.x, f.x + dx),
          y: Math.min(f.y, f.y + dy),
          w: Math.abs(dx),
          h: Math.abs(dy),
        });
        return;
      }
      const d = drag.current;
      if (!d) return;
      const { dx, dy } = percent(e.clientX, e.clientY, d);
      const others = slide.elements.filter((o) => o.id !== d.id).map(pick);
      let next: { box: Box; guides: Guides };
      if (d.handle) {
        const raw = resizeBox(
          d.start,
          d.handle,
          dx,
          dy,
          d.keepRatio || e.shiftKey,
          d.thin ? 0.5 : undefined,
        );
        next =
          e.altKey || d.keepRatio || e.shiftKey
            ? { box: raw, guides: NO_GUIDES }
            : snapResize(raw, d.handle, others);
      } else {
        const raw = moveBox(d.start, dx, dy);
        next = e.altKey ? { box: raw, guides: NO_GUIDES } : snapMove(raw, others);
      }
      setDraft({ id: d.id, ...next });
    }
    function onUp() {
      if (groupDrag.current) {
        const { id } = groupDrag.current;
        groupDrag.current = null;
        const by = live.current.shift;
        setShift(null);
        if (by && Math.abs(by.dx) + Math.abs(by.dy) > 0.05) onMoveGroup?.(by.dx, by.dy);
        // a click without moving picks that one out of the group
        else onSelect(id);
        return;
      }
      if (frameDrag.current) {
        frameDrag.current = null;
        const f = live.current.frame;
        setFrame(null);
        if (!f || f.w + f.h < 1) return;
        const inside = slide.elements
          .filter((x) => x.x < f.x + f.w && x.x + x.w > f.x && x.y < f.y + f.h && x.y + x.h > f.y)
          .map((x) => x.id);
        if (inside.length > 1) onGroup?.(inside);
        else if (inside[0]) onSelect(inside[0]);
        return;
      }
      const d = drag.current;
      drag.current = null;
      const done = draftRef.current;
      setDraft(null);
      if (!d || !done) return;
      const b = done.box;
      const s = d.start;
      if (
        Math.abs(b.x - s.x) + Math.abs(b.y - s.y) + Math.abs(b.w - s.w) + Math.abs(b.h - s.h) >
        0.05
      )
        onCommitBox(d.id, b);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [slide, onCommitBox, group, onMoveGroup, onGroup, onSelect]);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest(".slide-inline-editor")) return;
    if (worked && target.closest(".slide-el[data-live] .slide-model3d")) return;
    wrap.current?.focus({ preventScroll: true });
    const handle = target.closest<HTMLElement>("[data-handle]")?.dataset["handle"] as
      Handle | undefined;
    const inFrame = target.closest(".slide-selection");
    const id =
      inFrame && selected
        ? selected.id
        : target.closest<HTMLElement>("[data-el-id]")?.dataset["elId"];
    const el = slide.elements.find((x) => x.id === id);
    if (!el) {
      if (editing) commitEditing();
      onSelect(null);
      const r = onGroup && wrap.current?.querySelector(".slide-canvas")?.getBoundingClientRect();
      if (r && r.width && r.height)
        frameDrag.current = {
          startX: e.clientX,
          startY: e.clientY,
          x: ((e.clientX - r.left) / r.width) * 100,
          y: ((e.clientY - r.top) / r.height) * 100,
        };
      return;
    }
    if (editing && editing.id !== el.id) commitEditing();
    if (onGroup && !handle && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const now = many ? [...group] : selectedId ? [selectedId] : [];
      onGroup(now.includes(el.id) ? now.filter((x) => x !== el.id) : [...now, el.id]);
      return;
    }
    if (many && group.includes(el.id)) {
      e.preventDefault();
      groupDrag.current = { startX: e.clientX, startY: e.clientY, id: el.id };
      return;
    }
    if (el.id !== selectedId) onSelect(el.id);
    e.preventDefault();
    drag.current = {
      id: el.id,
      handle: handle ?? null,
      startX: e.clientX,
      startY: e.clientY,
      start: pick(el),
      keepRatio: Boolean(
        handle && handle.length === 2 && (el.type === "image" || el.type === "model3d"),
      ),
      thin: el.type === "line",
    };
  }

  function startEditing(el: SlideElement) {
    if (typable(el)) setEditing({ id: el.id, text: el.text });
    else onActivate(el);
  }
  function commitEditing() {
    if (!editing) return;
    const el = slide.elements.find((x) => x.id === editing.id);
    setEditing(null);
    if (el && el.text !== editing.text) onCommitText(el.id, editing.text);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (editing) return;
    if ((e.target as HTMLElement).closest(".slide-inline-editor")) return;
    // Tab / Shift+Tab walk through the slide's elements, as in PowerPoint (reaches boxes hidden
    // under others)
    if (e.key === "Tab" && slide.elements.length) {
      e.preventDefault();
      const i = selected ? slide.elements.findIndex((x) => x.id === selected.id) : -1;
      const n = slide.elements.length;
      const next = e.shiftKey ? (i <= 0 ? n - 1 : i - 1) : (i + 1) % n;
      onSelect(slide.elements[next]!.id);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && onGroup) {
      e.preventDefault();
      onGroup(slide.elements.map((x) => x.id));
      return;
    }
    if (!selected && !many) return;
    const step = e.shiftKey ? 5 : 0.5;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const mv = moves[e.key];
    if (many) {
      if (mv) {
        e.preventDefault();
        onMoveGroup?.(mv[0], mv[1]);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        onDeleteGroup?.();
      } else if (e.key === "Escape") onSelect(null);
      return;
    }
    if (!selected) return;
    if (mv) {
      e.preventDefault();
      onCommitBox(selected.id, nudge(pick(selected), mv[0], mv[1]));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      onDelete(selected.id);
    } else if (e.key === "Escape") {
      onSelect(null);
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      startEditing(selected);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      onDuplicate(selected.id);
    }
  }

  const editEl = editing ? drawn.elements.find((x) => x.id === editing.id) : null;
  return (
    <div
      ref={wrap}
      className="slide-stage"
      tabIndex={0}
      role="application"
      aria-label="Khung soạn slide: bấm để chọn, kéo để di chuyển, bấm đúp để sửa chữ"
      data-dragging={draft ? "true" : undefined}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest(".slide-inline-editor")) return;
        if (worked && target.closest(".slide-el[data-live] .slide-model3d")) return;
        const id =
          target.closest(".slide-selection") && selected
            ? selected.id
            : target.closest<HTMLElement>("[data-el-id]")?.dataset["elId"];
        const el = slide.elements.find((x) => x.id === id);
        if (el) startEditing(el);
      }}
      onKeyDown={onKeyDown}
    >
      <SlideCanvas slide={drawn} edit live={worked} {...(numbers ? { numbers } : {})}>
        {drawn.elements
          .filter((el) => el.custom)
          .map((el) => (
            <span
              key={`c-${el.id}`}
              className="slide-custom-mark"
              style={{ left: `${el.x + el.w}%`, top: `${el.y}%` }}
              title="Đã chỉnh ngoài layout"
              aria-label="Đã chỉnh ngoài layout"
            />
          ))}
        {shown && !editing && (
          <div
            className="slide-selection"
            data-testid="slide-selection"
            data-custom={shown.custom ? "true" : undefined}
            data-live={worked ? "true" : undefined}
            style={boxStyle(shown)}
          >
            {worked && (
              <span className="slide-grip" data-low={shown.y < 6 || undefined}>
                <Move size={13} /> Kéo ở đây để di chuyển · kéo trong hình để xoay
              </span>
            )}
            {HANDLES.map((h) => (
              <span key={h} className="slide-handle" data-handle={h} aria-hidden="true" />
            ))}
          </div>
        )}
        {many &&
          drawn.elements
            .filter((el) => group.includes(el.id))
            .map((el) => (
              <div
                key={`g-${el.id}`}
                className="slide-selection"
                data-testid="slide-group-item"
                data-el-id={el.id}
                style={boxStyle(el)}
              />
            ))}
        {frame && <div className="slide-frame-select" style={boxStyle(frame)} />}
        {draft?.guides.vertical.map((x) => (
          <span key={`v${x}`} className="slide-guide" data-dir="v" style={{ left: `${x}%` }} />
        ))}
        {draft?.guides.horizontal.map((y) => (
          <span key={`h${y}`} className="slide-guide" data-dir="h" style={{ top: `${y}%` }} />
        ))}
        {editing && editEl && (
          <textarea
            className="slide-inline-editor"
            aria-label="Sửa chữ trên slide"
            autoFocus
            value={editing.text}
            placeholder={
              editEl.type === "title" ? "Tiêu đề slide" : "Văn bản; công thức viết trong $…$"
            }
            style={{ ...boxStyle(editEl), ...textStyle(editEl) }}
            onChange={(e) => setEditing({ id: editing.id, text: e.target.value })}
            onBlur={commitEditing}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") {
                e.preventDefault();
                setEditing(null);
              } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                commitEditing();
              }
            }}
          />
        )}
      </SlideCanvas>
    </div>
  );
}
