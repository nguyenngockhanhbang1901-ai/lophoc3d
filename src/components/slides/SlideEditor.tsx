import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  LibraryBig,
  AArrowDown,
  AArrowUp,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  BookOpen,
  Box as BoxIcon,
  ChartSpline,
  ChevronsDown,
  ChevronsUp,
  CircleDot,
  ClipboardList,
  Copy,
  CopyPlus,
  Dices,
  Diff,
  Eraser,
  FileDown,
  FileUp,
  Files,
  FolderOpen,
  History as HistoryIcon,
  ImagePlus,
  Italic,
  Layers,
  LayoutTemplate,
  Library,
  ListChecks,
  ListOrdered,
  MonitorPlay,
  MonitorSmartphone,
  PaintBucket,
  Paintbrush,
  Palette,
  PenLine,
  Play,
  Plus,
  Presentation,
  QrCode,
  Redo2,
  RotateCcw,
  Shapes,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  Video,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  addActivity,
  allSlides,
  addElement,
  insertSlidesAfter,
  addSlide,
  deleteActivity,
  deleteElement,
  deleteSlide,
  duplicateElement,
  duplicateSlide,
  findSlide,
  firstSlideId,
  moveActivity,
  moveElementInOrder,
  moveSlide,
  newSlideContent,
  patchFor,
  newSlideLessonKey,
  randomId,
  renameActivity,
  reorderElement,
  replaceElement,
  resetSlideAnimation,
  restoreSlideLayout,
  setBackgroundEverywhere,
  setElementAnim,
  setSlideBackground,
  setSlideLayout,
  updateElement,
  updateSlide,
  MAX_TEXT_LENGTH,
  type Box,
  type ElementPatch,
  type ElementType,
  type SlideContent,
  type SlideElement,
} from "@/lib/slides/model";
import type { Slide } from "@/lib/slides/types";
import { appearances, stepCount } from "@/lib/slides/animation";
import { fitElement, markCustom, refitSlide, type Measure } from "@/lib/slides/fit";
import { getLayout } from "@/lib/slides/layouts";
import {
  canRedo,
  canUndo,
  commit,
  redo,
  startHistory,
  undo,
  type History,
} from "@/lib/slides/history";
import {
  deleteSlideLesson,
  listSlideLessons,
  saveSlideLesson,
  type SlideLessonRow,
  type SlideStore,
} from "@/lib/slides/storage";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { SlideCanvas } from "./SlideCanvas";
import { SlideThumbs } from "./SlideThumbs";
import { SelectionPane } from "./SelectionPane";
import { Presenter, enterFullscreen, type ShowResult } from "./Presenter";

const NO_NUMBERS: ReadonlyMap<string, number> = new Map();
type RibbonTab = "home" | "insert" | "design" | "anim" | "show";
const RIBBON_TABS: [RibbonTab, string][] = [
  ["home", "Trang chủ"],
  ["insert", "Chèn"],
  ["design", "Thiết kế"],
  ["anim", "Hoạt hình"],
  ["show", "Trình chiếu"],
];
import { SlideStage } from "./SlideStage";
import { ElementInspector } from "./ElementInspector";
import { AnimationPanel } from "./AnimationPanel";
import { BankSlidesDialog } from "./BankSlidesDialog";
import { GraphDialog } from "./GraphDialog";
import { NameSettings } from "./NameSettings";
import { GroupPanel } from "./GroupPanel";
import { SpecialDialog, type SpecialKind, type SpecialResult } from "./SpecialDialogs";
import { TakeSlidesDialog } from "./TakeSlidesDialog";
import { imageFileToDataUrl } from "./media-files";
import {
  CLIP_MARK,
  deleteMany,
  freshSlide,
  holdClip,
  moveMany,
  pasteElements,
  readClip,
} from "@/lib/slides/group";
import { ShapeMenu, TableMenu } from "./InsertMenus";
import { questionSlides } from "@/lib/slides/question-slides";
import { ImportPptxDialog } from "./ImportPptxDialog";
import { NewLessonDialog } from "./NewLessonDialog";
import { LessonsDialog } from "./LessonsDialog";
import { ThemePicker } from "./ThemePicker";
import { VersionsDialog } from "./VersionsDialog";
import { ExportDialog } from "./ExportDialog";
import { PrintCards } from "./PrintCards";
import { EndShowDialog, worthAsking } from "./EndShowDialog";
import { PresenterConsole, openProjector } from "./PresenterConsole";
import { keepInk } from "@/lib/slides/ink-slides";
import { applyTheme, themeNew } from "@/lib/slides/theme";
import { COPY_EVERY_MS } from "@/lib/slides/versions";
import { keepLessonVersion } from "@/lib/slides/versions.functions";
import { LayoutPicker } from "./LayoutPicker";
import { MediaDialog, type MediaKind, type MediaLibrary, type MediaPick } from "./MediaDialog";
import {
  deleteMedia,
  listMedia,
  loadMediaSrc,
  renameMedia,
  saveMedia,
} from "@/lib/slides/media-library";
import { domMeasure } from "./measure";
import type { Graph } from "@/lib/slides/graph";
import type { QuestionBody } from "@/lib/exam/questions";
import { GameDialog } from "./GameDialog";
import { gameSummary } from "@/lib/slides/game";
import { SolidExtrasDialog } from "../solids/SolidExtrasDialog";
import { clampBox } from "@/lib/slides/boxes";
import { solidFigure } from "@/lib/solids/catalog";
import { SOLID_PREFIX } from "@/lib/slides/model-library";

const SampleDialog = lazy(() =>
  import("./SampleDialog").then((m) => ({ default: m.SampleDialog })),
);

/** "Ghi chú": kept when the box is left, so typing is not one save a letter. */
function NotesBox({ notes, onSave }: { notes: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(notes);
  const now = useRef({ text, notes, onSave });
  now.current = { text, notes, onSave };
  const save = () => {
    const { text: t, notes: was, onSave: put } = now.current;
    if (t.trim() !== was) put(t.trim());
  };
  useEffect(() => setText(notes), [notes]);
  return (
    <textarea
      className="ppt-notes"
      aria-label="Ghi chú của giáo viên"
      placeholder="Ghi chú cho riêng bạn (hiện ở màn hình giáo viên khi chiếu bằng Hai màn hình)"
      rows={2}
      maxLength={5000}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
    />
  );
}

/** The library solid behind a model element, if it is one. */
function solidBase(el: SlideElement | null | undefined) {
  return el?.type === "model3d" && el.modelId?.startsWith(SOLID_PREFIX)
    ? solidFigure(el.modelId.slice(SOLID_PREFIX.length))
    : undefined;
}

export const OVERFLOW_MESSAGE =
  "Nội dung vượt quá khung của layout. Tiếp tục chỉnh sửa có thể làm slide kém đẹp hơn mặc định. Bạn có muốn tiếp tục?";

function withMedia(el: SlideElement, pick: MediaPick, kind: MediaKind): SlideElement {
  const { src: _s, modelId: _m, alt: _a, solid: _d, lab: _l, ...rest } = el;
  void _s;
  void _m;
  void _a;
  void _l;
  // drawings belong to the old solid; keep them only when the same model is picked again
  const keep = _d && pick.modelId === _m ? { solid: _d } : {};
  return {
    ...rest,
    ...keep,
    type: kind,
    ...(pick.src ? { src: pick.src } : {}),
    ...(pick.modelId ? { modelId: pick.modelId } : {}),
    ...(pick.alt ? { alt: pick.alt } : {}),
  };
}

const pictureRatio = (src: string) =>
  new Promise<number>((done) => {
    const img = new Image();
    img.onload = () => done(img.naturalWidth / (img.naturalHeight || 1) || 1.5);
    img.onerror = () => done(1.5);
    img.src = src;
  });

export const AUTOSAVE_DELAY_MS = 800;
type Status = "idle" | "saving" | "saved" | "error";
type Pending = { row: SlideLessonRow };

/**
 * Phase 2 editor (normal mode): outline of activities and slides on the left, the slide in the
 * middle, the selected slide's content on the right. Everything is saved to the signed-in
 * teacher's own `lessons` rows, automatically.
 */
export function SlideEditor({
  userId,
  client = supabase,
  initialKey = "",
  measure = domMeasure,
}: {
  userId: string;
  client?: SlideStore;
  /** How tall a text box's text is (percent of slide height); the tests pass a fake. */
  measure?: Measure;
  /** Lesson to open first (from the Bài học page or the viewer); falls back to the first lesson. */
  initialKey?: string;
}) {
  const [lessons, setLessons] = useState<SlideLessonRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [unreadable, setUnreadable] = useState(0);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [hist, setHist] = useState<History<SlideContent> | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [confirm, setConfirm] = useState<{ message: string; onOk: () => void } | null>(null);
  const [dragFrom, setDragFrom] = useState<{ activityId: string; index: number } | null>(null);
  const [elementId, setElementId] = useState<string | null>(null);
  const [tab, setTab] = useState("format");
  const [media, setMedia] = useState<{
    kind: MediaKind;
    elementId: string | null;
    switchable: boolean;
  } | null>(null);
  const [layoutFor, setLayoutFor] = useState<{ activityId: string | null } | null>(null);
  const [overflow, setOverflow] = useState<{ apply: () => void } | null>(null);
  const [previewStep, setPreviewStep] = useState<number | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>("home");
  const [richFor, setRichFor] = useState<string | null>(null);
  const [show, setShow] = useState<{ from: string | null } | null>(null);
  const [editRequest, setEditRequest] = useState<string | null>(null);
  const [gameOpen, setGameOpen] = useState(false);
  const [graphFor, setGraphFor] = useState<{ elementId: string | null } | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [namesOpen, setNamesOpen] = useState(false);
  const [takeOpen, setTakeOpen] = useState(false);
  const [dialog, setDialog] = useState<
    "new" | "samples" | "lessons" | "theme" | "versions" | "export" | "cards" | null
  >(null);
  const [twoScreens, setTwoScreens] = useState<{
    id: string;
    from: string | null;
    projector: Window | null;
  } | null>(null);
  const [ended, setEnded] = useState<ShowResult | null>(null);
  /** when an earlier copy of each lesson was last kept, and the lesson as it was then */
  const copies = useRef(new Map<string, number>());
  const [special, setSpecial] = useState<{ kind: SpecialKind; elementId: string | null } | null>(
    null,
  );
  /** two elements or more chosen together; then `elementId` is null */
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [pasteError, setPasteError] = useState("");
  const [solidFor, setSolidFor] = useState<string | null>(null);
  const pending = useRef<Pending | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const content = hist?.present ?? null;
  const slideId = content
    ? selectedId && findSlide(content, selectedId)
      ? selectedId
      : firstSlideId(content)
    : null;
  const found = content && slideId ? findSlide(content, slideId) : null;
  const slide = found?.slide ?? null;
  const library = useMemo<MediaLibrary>(
    () => ({
      list: (type) => listMedia(client, userId, type),
      load: (key) => loadMediaSrc(client, userId, key),
      save: (type, name, src, thumb) => saveMedia(client, userId, type, name, src, thumb),
      rename: (key, name) => renameMedia(client, userId, key, name),
      remove: (key) => deleteMedia(client, userId, key),
    }),
    [client, userId],
  );
  const selectedEl = slide?.elements.find((e) => e.id === elementId) ?? null;
  const groupEls = useMemo(
    () => slide?.elements.filter((e) => groupIds.includes(e.id)) ?? [],
    [slide, groupIds],
  );
  const chosenIds = useMemo(() => groupEls.map((e) => e.id), [groupEls]);
  const chooseOne = useCallback((id: string | null) => {
    setGroupIds([]);
    setElementId(id);
  }, []);
  const chooseGroup = useCallback((ids: string[]) => {
    setGroupIds(ids.length > 1 ? ids : []);
    setElementId(ids.length === 1 ? ids[0]! : null);
    if (ids.length > 1) setTab("format");
  }, []);
  // anything that selects one element (adding, a click in a panel) lets the group go
  useEffect(() => {
    if (elementId) setGroupIds([]);
  }, [elementId]);
  const numbers = useMemo(
    () =>
      new Map(
        slide
          ? appearances(slide)
              .filter((a) => a.step > 0)
              .map((a) => [a.id, a.step])
          : [],
      ),
    [slide],
  );

  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const job = pending.current;
    if (!job) return;
    pending.current = null;
    setStatus("saving");
    try {
      await saveSlideLesson(client, userId, job.row);
      setStatus(pending.current ? "saving" : "saved");
    } catch {
      if (!pending.current) pending.current = job;
      setStatus("error");
    }
  }, [client, userId]);

  /** Keeps the lesson as it was before this edit, at most every 15 minutes. Never in the way. */
  function keepCopy(before: SlideContent) {
    if (client !== supabase || !activeKey) return;
    const last = copies.current.get(activeKey) ?? 0;
    if (Date.now() - last < COPY_EVERY_MS) return;
    copies.current.set(activeKey, Date.now());
    const key = activeKey;
    void Promise.resolve()
      .then(() => keepLessonVersion({ data: { key, title, content: JSON.stringify(before) } }))
      .catch(() => copies.current.delete(key));
  }

  const queueSave = useCallback(
    (row: SlideLessonRow) => {
      pending.current = { row };
      setLessons((rows) => rows.map((r) => (r.lesson_key === row.lesson_key ? row : r)));
      setStatus("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void flush();
      }, AUTOSAVE_DELAY_MS);
    },
    [flush],
  );

  // Load this teacher's slide lessons once.
  useEffect(() => {
    let cancelled = false;
    listSlideLessons(client, userId)
      .then(({ lessons: rows, unreadable: bad }) => {
        if (cancelled) return;
        setLessons(rows);
        setUnreadable(bad);
        setLoaded(true);
        const first = rows.find((r) => r.lesson_key === initialKey) ?? rows[0];
        if (first) {
          setActiveKey(first.lesson_key);
          setTitle(first.title);
          setHist(startHistory(first.content));
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : "Không tải được bài học");
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client, userId]);

  // Unsaved edits are written when the editor closes or the tab is hidden.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, [flush]);

  function openLesson(row: SlideLessonRow) {
    void flush();
    setActiveKey(row.lesson_key);
    setTitle(row.title);
    setHist(startHistory(row.content));
    setSelectedId(null);
    setStatus("idle");
  }
  function selectLesson(key: string) {
    const row = lessons.find((l) => l.lesson_key === key);
    if (row && row.lesson_key !== activeKey) openLesson(row);
  }
  /** Slide show in this page, full screen (asked for inside the click), from a slide or the first. */
  function present(from: string | null) {
    enterFullscreen();
    setPreviewStep(null);
    setShow({ from });
  }
  /** Saves what is pending, then opens the lesson read from the database in a new tab. */
  function openViewer(mode: "lecture" | "presentation") {
    if (!activeKey) return;
    const url = `/xem-bai?lesson=${encodeURIComponent(activeKey)}&mode=${mode}`;
    void flush().then(() => window.open(url, "_blank"));
  }
  function createLesson(from?: { title: string; content: SlideContent }) {
    void flush();
    const row: SlideLessonRow = {
      lesson_key: newSlideLessonKey(),
      title: from?.title ?? "Bài học mới",
      content: from?.content ?? newSlideContent(),
    };
    setLessons((rows) => [...rows, row]);
    setActiveKey(row.lesson_key);
    setTitle(row.title);
    setHist(startHistory(row.content));
    setSelectedId(null);
    pending.current = { row };
    void flush();
  }
  /** Saves a lesson that is not the open one (its folder changed). */
  function saveOther(row: SlideLessonRow) {
    setLessons((rows) => rows.map((r) => (r.lesson_key === row.lesson_key ? row : r)));
    setStatus("saving");
    saveSlideLesson(client, userId, row).then(
      () => setStatus("saved"),
      () => {
        pending.current ??= { row };
        setStatus("error");
      },
    );
  }
  function moveToFolder(row: SlideLessonRow, folder: string) {
    const put = (c: SlideContent): SlideContent => {
      const { folder: _old, ...rest } = c;
      void _old;
      return folder ? { ...rest, folder } : rest;
    };
    if (row.lesson_key === activeKey) edit(put);
    else saveOther({ ...row, content: put(row.content) });
  }
  function endShow(result: ShowResult) {
    setShow(null);
    setTwoScreens(null);
    if (worthAsking(result)) setEnded(result);
  }
  function presentOnTwo() {
    setPreviewStep(null);
    const id = randomId();
    setTwoScreens({ id, from: slideId, projector: openProjector(id) });
  }
  async function removeLesson(key = activeKey) {
    if (!key) return;
    if (key === activeKey) {
      pending.current = null;
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    }
    try {
      await deleteSlideLesson(client, userId, key);
    } catch {
      setStatus("error");
      return;
    }
    const rest = lessons.filter((l) => l.lesson_key !== key);
    setLessons(rest);
    if (key !== activeKey) return;
    const next = rest[0];
    if (next) openLesson(next);
    else {
      setActiveKey(null);
      setHist(null);
      setTitle("");
      setStatus("idle");
    }
  }

  function rowFor(c: SlideContent, t = title): SlideLessonRow {
    return { lesson_key: activeKey as string, title: t, content: c };
  }
  /** Applies a pure change; a no-op changes nothing and saves nothing. */
  function edit(fn: (c: SlideContent) => SlideContent): SlideContent | null {
    if (!hist || !activeKey) return null;
    const next = themeNew(hist.present, fn(hist.present));
    if (next === hist.present) return null;
    keepCopy(hist.present);
    setHist(commit(hist, next));
    queueSave(rowFor(next));
    return next;
  }
  /** the newest `edit`, for work that ends after the screen was drawn again (a picture shrunk) */
  const latestEdit = useRef(edit);
  latestEdit.current = edit;
  function stepHistory(fn: (h: History<SlideContent>) => History<SlideContent>) {
    if (!hist || !activeKey) return;
    const next = fn(hist);
    if (next === hist) return;
    setHist(next);
    queueSave(rowFor(next.present));
  }
  function changeTitle(value: string) {
    setTitle(value);
    if (content && activeKey) queueSave(rowFor(content, value));
  }

  // A new slide starts with nothing selected and no preview running.
  useEffect(() => {
    setElementId(null);
    setGroupIds([]);
    setPreviewStep(null);
  }, [slideId]);

  // "Xem thử": plays the slide's steps one by one, then returns to editing.
  useEffect(() => {
    if (previewStep === null || !slide) return;
    const total = stepCount(slide);
    const t = setTimeout(
      () => setPreviewStep((s) => (s === null || s >= total ? null : s + 1)),
      previewStep >= total ? 1500 : 900,
    );
    return () => clearTimeout(t);
  }, [previewStep, slide]);

  // Ctrl+Z / Ctrl+Y anywhere except while typing in a field.
  const historyKeys = useRef<(e: KeyboardEvent) => void>(() => {});
  historyKeys.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest("input, textarea, select, [contenteditable='true']")) return;
    // F5: show from the first slide; Shift+F5: from the slide being edited (PowerPoint's keys)
    if (e.key === "F5" && !show && hist) {
      e.preventDefault();
      present(e.shiftKey ? slideId : null);
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) {
      e.preventDefault();
      stepHistory(undo);
    } else if (k === "y" || (k === "z" && e.shiftKey)) {
      e.preventDefault();
      stepHistory(redo);
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => historyKeys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // Ctrl+C, X, V: chosen elements, or the whole slide when none is; pictures and text from anywhere
  const clipboard = useRef<(e: ClipboardEvent) => void>(() => {});
  clipboard.current = (e: ClipboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (
      !slide ||
      show ||
      t?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']")
    )
      return;
    const sid = slide.id;
    if (e.type !== "paste") {
      // words marked with the mouse are copied as usual
      if (window.getSelection()?.toString()) return;
      const els = groupEls.length ? groupEls : selectedEl ? [selectedEl] : [];
      const mark = holdClip(
        els.length ? { kind: "elements", elements: els } : { kind: "slides", slides: [slide] },
      );
      e.clipboardData?.setData("text/plain", mark);
      e.preventDefault();
      if (e.type === "cut" && els.length) removeMany(els.map((x) => x.id));
      return;
    }
    const data = e.clipboardData;
    if (!data) return;
    const words = data.getData("text/plain");
    if (words.startsWith(CLIP_MARK)) {
      e.preventDefault();
      const clip = readClip(words);
      if (!clip) setPasteError("Phần đã chép không còn trên máy này, hãy chép lại.");
      else if (clip.kind === "slides") putSlides(clip.slides.map((s) => freshSlide(s)));
      else {
        let ids: string[] = [];
        edit((c) => {
          const r = pasteElements(c, sid, clip.elements);
          ids = r.ids;
          return r.content;
        });
        chooseGroup(ids);
      }
      return;
    }
    const picture = [...data.files].find((f) => f.type.startsWith("image/"));
    if (picture) {
      e.preventDefault();
      setPasteError("");
      void pastePicture(picture, sid);
    } else if (words.trim()) {
      e.preventDefault();
      insertKind("text", { text: words.trim().slice(0, MAX_TEXT_LENGTH) });
    }
  };
  useEffect(() => {
    const on = (e: ClipboardEvent) => clipboard.current(e);
    for (const t of ["copy", "cut", "paste"] as const) window.addEventListener(t, on);
    return () => {
      for (const t of ["copy", "cut", "paste"] as const) window.removeEventListener(t, on);
    };
  }, []);
  /** The picture keeps its shape, at most 60 × 70 % of the slide, in the middle. */
  async function pastePicture(file: File, sid: string) {
    try {
      const src = await imageFileToDataUrl(file);
      const ratio = await pictureRatio(src);
      const w = Math.min(60, (70 * ratio * 9) / 16);
      const h = (w * 16) / 9 / ratio;
      const newId = randomId();
      latestEdit.current((c) => {
        const added = addElement(c, sid, "image", () => newId, { src });
        const el = findSlide(added, sid)?.slide.elements.find((x) => x.id === newId);
        return el
          ? replaceElement(added, sid, {
              ...el,
              ...clampBox({ x: 50 - w / 2, y: 50 - h / 2, w, h }),
            })
          : added;
      });
      setElementId(newId);
      setTab("format");
    } catch (err) {
      setPasteError(err instanceof Error ? err.message : "Không dán được ảnh");
    }
  }
  function putSlides(slides: Slide[]) {
    if (!slide || !slides[0]) return;
    const sid = slide.id;
    if (edit((c) => insertSlidesAfter(c, sid, slides))) setSelectedId(slides[0].id);
  }
  function removeMany(ids: string[]) {
    if (!slide) return;
    edit((c) => deleteMany(c, slide.id, ids));
    chooseOne(null);
  }
  function duplicateGroup() {
    if (!slide) return;
    let ids: string[] = [];
    edit((c) => {
      const r = pasteElements(c, slide.id, groupEls);
      ids = r.ids;
      return r.content;
    });
    chooseGroup(ids);
  }

  /**
   * Every change to one element goes through here: text is fitted to its box, and a change that
   * would push a layout box's content out of its frame asks first. "Đồng ý" keeps it (the box
   * becomes custom); "Hủy" drops the change.
   */
  function propose(next: SlideElement) {
    if (!slide) return;
    const sid = slide.id;
    const result = fitElement(slide, next, measure);
    if (result.overflow) {
      setOverflow({ apply: () => edit((c) => replaceElement(c, sid, markCustom(next))) });
      return;
    }
    edit((c) => replaceElement(c, sid, result.el));
  }
  const elementById = (id: string) => slide?.elements.find((e) => e.id === id) ?? null;
  function commitBox(id: string, box: Box) {
    const el = elementById(id);
    if (el) propose({ ...el, ...box });
  }
  function commitText(id: string, text: string) {
    const el = elementById(id);
    if (el) propose({ ...el, ...patchFor(el, { text: text.slice(0, MAX_TEXT_LENGTH) }) });
  }
  function patchSelected(patch: ElementPatch) {
    if (selectedEl) propose({ ...selectedEl, ...patchFor(selectedEl, patch) });
  }
  function onAddElement(type: "text" | "image" | "model3d") {
    if (!slide) return;
    if (type !== "text") {
      setMedia({ kind: type, elementId: null, switchable: false });
      return;
    }
    const newId = randomId();
    edit((c) => addElement(c, slide.id, "text", () => newId));
    setElementId(newId);
    setEditRequest(newId);
    setTab("format");
  }
  /** Shapes, lines and tables go straight onto the slide, selected, with their format open. */
  function insertKind(type: ElementType, init: ElementPatch, size: { h?: number } = {}) {
    if (!slide) return;
    const sid = slide.id;
    const newId = randomId();
    edit((c) => {
      const added = addElement(c, sid, type, () => newId, init);
      const el = findSlide(added, sid)?.slide.elements.find((e) => e.id === newId);
      return el && (size.h || el.aligned)
        ? // a worked solution starts wide enough, as tall as its lines
          replaceElement(added, sid, {
            ...el,
            ...(el.aligned
              ? fitElement(findSlide(added, sid)!.slide, { ...el, x: 8, y: 22, w: 84 }, measure).el
              : clampBox({ x: el.x, y: el.y, w: el.w, h: size.h! })),
          })
        : added;
    });
    setElementId(newId);
    setTab("format");
  }
  /** New graph (no element yet) or the one being changed. */
  function saveGraph(graph: Graph) {
    const target = graphFor;
    setGraphFor(null);
    if (!slide || !target) return;
    if (!target.elementId) return insertKind("graph", { graph });
    const el = elementById(target.elementId);
    if (el) edit((c) => replaceElement(c, slide.id, { ...el, graph }));
  }
  function saveSpecial(r: SpecialResult) {
    const target = special;
    setSpecial(null);
    if (!slide || !target) return;
    if (!target.elementId) {
      const table = r.patch.vartable;
      // a sign table is only as tall as its rows
      return insertKind(
        r.type,
        r.patch,
        table && !table.fn ? { h: 10 + 9 * table.rows.length } : {},
      );
    }
    const el = elementById(target.elementId);
    if (el) propose({ ...el, ...patchFor(el, r.patch) });
  }
  function insertQuestions(bodies: QuestionBody[], opts: { solution: boolean; numbered: boolean }) {
    setBankOpen(false);
    if (!slide) return;
    const sid = slide.id;
    const made = bodies.flatMap((b, i) =>
      questionSlides(
        b,
        { label: opts.numbered ? `Câu ${i + 1}` : "", solution: opts.solution },
        measure,
      ),
    );
    edit((c) => insertSlidesAfter(c, sid, made));
    if (made[0]) setSelectedId(made[0].id);
    setElementId(null);
  }
  function openMediaFor(el: SlideElement) {
    if (el.type === "graph") return setGraphFor({ elementId: el.id });
    if (
      el.type === "video" ||
      el.type === "geogebra" ||
      el.type === "vartable" ||
      el.type === "trig"
    )
      return setSpecial({ kind: el.type, elementId: el.id });
    if (el.aligned) return setSpecial({ kind: "steps", elementId: el.id });
    if (el.type !== "image" && el.type !== "model3d") return;
    const empty = !el.src && !el.modelId;
    setMedia({
      kind: el.type === "model3d" ? "model3d" : "image",
      elementId: el.id,
      switchable: Boolean(el.slot) && empty,
    });
  }
  function pickMedia(pick: MediaPick, kind: MediaKind) {
    if (!slide || !media) return;
    const sid = slide.id;
    const target = media.elementId ? elementById(media.elementId) : null;
    if (target) edit((c) => replaceElement(c, sid, withMedia(target, pick, kind)));
    else {
      const newId = randomId();
      edit((c) => {
        const added = addElement(c, sid, kind, () => newId);
        const el = findSlide(added, sid)?.slide.elements.find((e) => e.id === newId);
        return el ? replaceElement(added, sid, withMedia(el, pick, kind)) : added;
      });
      setElementId(newId);
    }
    setMedia(null);
  }
  function removeElement(id: string) {
    if (!slide) return;
    edit((c) => deleteElement(c, slide.id, id));
    setElementId(null);
  }
  function copyElement(id: string) {
    if (!slide) return;
    const newId = randomId();
    if (edit((c) => duplicateElement(c, slide.id, id, () => newId))) setElementId(newId);
  }
  function chooseLayout(layoutId: string) {
    const target = layoutFor;
    setLayoutFor(null);
    if (!target) return;
    if (target.activityId) {
      onAddSlide(target.activityId, layoutId);
      return;
    }
    if (!slide) return;
    const sid = slide.id;
    edit((c) => updateSlide(setSlideLayout(c, sid, layoutId), sid, (s) => refitSlide(s, measure)));
  }
  function restoreLayout() {
    if (!slide) return;
    const sid = slide.id;
    edit((c) => updateSlide(restoreSlideLayout(c, sid), sid, (s) => refitSlide(s, measure)));
  }
  const canRestore = Boolean(
    content && slide && restoreSlideLayout(content, slide.id, () => "x") !== content,
  );

  function onAddActivity() {
    const next = edit((c) => addActivity(c));
    const last = next?.activities[next.activities.length - 1];
    if (last?.slides[0]) setSelectedId(last.slides[0].id);
  }
  function onAddSlide(activityId: string, layoutId?: string) {
    const next = edit((c) => addSlide(c, activityId, layoutId));
    const slides = next?.activities.find((a) => a.id === activityId)?.slides;
    const created = slides?.[slides.length - 1];
    if (created) setSelectedId(created.id);
  }
  function onDuplicate() {
    if (!found) return;
    const next = edit((c) => duplicateSlide(c, found.slide.id));
    const copy = next && findSlide(next, found.slide.id)?.activity.slides[found.index + 1];
    if (copy) setSelectedId(copy.id);
  }
  function onDeleteSlide() {
    if (found) edit((c) => deleteSlide(c, found.slide.id));
  }
  function askDeleteActivity(id: string, name: string, slideCount: number) {
    const run = () => {
      edit((c) => deleteActivity(c, id));
    };
    if (slideCount > 1 || name.trim())
      setConfirm({
        message: `Xóa hoạt động "${name || "không tên"}" cùng ${slideCount} slide? Có thể bấm Hoàn tác ngay sau đó.`,
        onOk: run,
      });
    else run();
  }

  const statusText = {
    idle: "",
    saving: "Đang lưu…",
    saved: "Đã lưu",
    error: "Chưa lưu được – bấm để thử lại",
  }[status];

  if (!loaded) return <p role="status">Đang tải bài học…</p>;
  if (loadError)
    return (
      <p className="error-note" role="alert">
        {loadError}
      </p>
    );

  const textual =
    selectedEl &&
    (selectedEl.type === "title" || selectedEl.type === "text" || selectedEl.type === "shape");
  const bump = (by: number) =>
    selectedEl &&
    patchSelected({
      fontSize: Math.max(
        8,
        Math.min(200, (selectedEl.fontSize ?? (selectedEl.type === "title" ? 40 : 24)) + by),
      ),
    });
  const tool = (
    label: string,
    icon: ReactNode,
    onClick: () => void,
    opts: { disabled?: boolean; pressed?: boolean; title?: string; small?: boolean } = {},
  ) => (
    <Button
      variant={opts.pressed ? "secondary" : "ghost"}
      size="sm"
      className={opts.small ? "ppt-tool-small" : "ppt-tool"}
      aria-label={opts.small ? label : undefined}
      disabled={opts.disabled}
      aria-pressed={opts.pressed}
      title={opts.title ?? label}
      onClick={onClick}
    >
      {icon}
      {opts.small ? null : <span>{label}</span>}
    </Button>
  );
  const group = (name: string, children: ReactNode) => (
    <div className="ppt-group" role="group" aria-label={name}>
      <div className="ppt-group-tools">{children}</div>
      <div className="ppt-group-name">{name}</div>
    </div>
  );
  const slideGroup = slide
    ? group(
        "Slide",
        <>
          {found &&
            tool("Slide mới", <Plus />, () => setLayoutFor({ activityId: found.activity.id }), {
              title: "Thêm slide (chọn bố cục)",
            })}
          {tool(
            `Layout: ${getLayout(slide.layout).name}`,
            <LayoutTemplate />,
            () => setLayoutFor({ activityId: null }),
            { title: "Đổi bố cục của slide" },
          )}
          {tool("Khôi phục layout mặc định", <RotateCcw />, restoreLayout, {
            disabled: !canRestore,
          })}
          {tool("Nhân đôi slide", <Copy />, onDuplicate)}
          {tool("Xóa slide", <Trash2 />, onDeleteSlide, {
            disabled: !found || found.activity.slides.length <= 1,
          })}
        </>,
      )
    : null;
  const insertTools = (
    <>
      {tool("Văn bản", <Type />, () => onAddElement("text"))}
      {tool("Hình ảnh", <ImagePlus />, () => onAddElement("image"))}
      {tool("Mô hình 3D", <BoxIcon />, () => onAddElement("model3d"))}
      <ShapeMenu onInsert={insertKind} />
      <TableMenu onInsert={insertKind} />
    </>
  );
  const ribbon: Record<RibbonTab, ReactNode> = {
    home: (
      <>
        {slideGroup}
        {group("Chèn nhanh", insertTools)}
        {group(
          "Chữ",
          <>
            {tool("Phóng to chữ", <AArrowUp />, () => bump(2), { small: true, disabled: !textual })}
            {tool("Thu nhỏ chữ", <AArrowDown />, () => bump(-2), {
              small: true,
              disabled: !textual,
            })}
            {tool(
              "In đậm",
              <Bold />,
              () =>
                selectedEl &&
                patchSelected({ bold: !(selectedEl.bold ?? selectedEl.type === "title") }),
              {
                small: true,
                disabled: !textual,
                pressed: !!textual && !!(selectedEl.bold ?? selectedEl.type === "title"),
              },
            )}
            {tool(
              "In nghiêng",
              <Italic />,
              () => selectedEl && patchSelected({ italic: !selectedEl.italic }),
              { small: true, disabled: !textual, pressed: !!textual && !!selectedEl.italic },
            )}
            {tool("Căn trái chữ", <AlignLeft />, () => patchSelected({ align: "left" }), {
              small: true,
              disabled: !textual,
            })}
            {tool("Căn giữa chữ", <AlignCenter />, () => patchSelected({ align: "center" }), {
              small: true,
              disabled: !textual,
            })}
            {tool("Căn phải chữ", <AlignRight />, () => patchSelected({ align: "right" }), {
              small: true,
              disabled: !textual,
            })}
            {tool(
              "Định dạng chữ…",
              <PenLine />,
              () => {
                setTab("format");
                setRichFor(selectedEl?.id ?? null);
              },
              { disabled: !textual },
            )}
          </>,
        )}
        {group(
          "Sắp xếp",
          <>
            {tool(
              "Lên trên cùng",
              <ChevronsUp />,
              () =>
                selectedEl &&
                slide &&
                edit((c) => reorderElement(c, slide.id, selectedEl.id, "front")),
              { small: true, disabled: !selectedEl },
            )}
            {tool(
              "Xuống dưới cùng",
              <ChevronsDown />,
              () =>
                selectedEl &&
                slide &&
                edit((c) => reorderElement(c, slide.id, selectedEl.id, "back")),
              { small: true, disabled: !selectedEl },
            )}
            {tool("Vùng chọn", <Layers />, () => setTab("select"), { pressed: tab === "select" })}
            {tool("Nhân bản", <CopyPlus />, () => selectedEl && copyElement(selectedEl.id), {
              small: true,
              disabled: !selectedEl,
            })}
            {tool("Xóa đã chọn", <Eraser />, () => selectedEl && removeElement(selectedEl.id), {
              small: true,
              disabled: !selectedEl,
            })}
          </>,
        )}
      </>
    ),
    insert: (
      <>
        {slide &&
          found &&
          group(
            "Slide",
            <>
              {tool("Slide mới", <Plus />, () => setLayoutFor({ activityId: found.activity.id }))}
              {tool("Từ bài khác", <Files />, () => setTakeOpen(true), {
                title: "Chép slide từ một bài học khác",
              })}
            </>,
          )}
        {group("Chèn", insertTools)}
        {group(
          "Toán",
          <>
            {tool("Đồ thị", <ChartSpline />, () => setGraphFor({ elementId: null }), {
              title: "Vẽ đồ thị hàm số từ công thức",
            })}
            {tool(
              "Lời giải",
              <ListChecks />,
              () => setSpecial({ kind: "steps", elementId: null }),
              {
                title: "Lời giải hiện từng dòng, dấu bằng thẳng hàng",
              },
            )}
            {tool("Bảng biến thiên", <TrendingUp />, () =>
              setSpecial({ kind: "vartable", elementId: null }),
            )}
            {tool("Bảng xét dấu", <Diff />, () =>
              setSpecial({ kind: "signtable", elementId: null }),
            )}
            {tool("Đường tròn lượng giác", <CircleDot />, () =>
              setSpecial({ kind: "trig", elementId: null }),
            )}
          </>,
        )}
        {group(
          "Từ mạng",
          <>
            {tool("Video YouTube", <Video />, () => setSpecial({ kind: "video", elementId: null }))}
            {tool("GeoGebra", <Shapes />, () => setSpecial({ kind: "geogebra", elementId: null }))}
          </>,
        )}
        {slide &&
          group(
            "Câu hỏi",
            tool("Từ ngân hàng đề", <Library />, () => setBankOpen(true), {
              title: "Đưa câu của Ngân hàng đề vào thành slide",
            }),
          )}
        {slide &&
          group(
            "Bài tập",
            tool(
              slide.game ? "Chế độ bài tập: Bật" : "Chế độ bài tập",
              <ClipboardList />,
              () => setGameOpen(true),
              { pressed: !!slide.game },
            ),
          )}
      </>
    ),
    design: (
      <>
        {slide &&
          group(
            "Bố cục",
            tool(`Layout: ${getLayout(slide.layout).name}`, <LayoutTemplate />, () =>
              setLayoutFor({ activityId: null }),
            ),
          )}
        {slide &&
          group(
            "Nền",
            <>
              {tool("Nền slide", <Paintbrush />, () => {
                setElementId(null);
                setTab("format");
              })}
              {tool("Bộ màu, phông chữ", <Palette />, () => setDialog("theme"), {
                title: "Đổi màu và phông chữ của cả bài một lần",
              })}
              {tool("Nền này cho cả bài", <PaintBucket />, () =>
                edit((c) => setBackgroundEverywhere(c, slide.bg)),
              )}
            </>,
          )}
      </>
    ),
    anim: (
      <>
        {group(
          "Hiệu ứng",
          <>
            {tool(
              previewStep !== null ? "Dừng xem thử" : "Xem thử",
              <Play />,
              () => setPreviewStep((p) => (p === null ? 0 : null)),
              { pressed: previewStep !== null },
            )}
            {tool("Thứ tự xuất hiện", <ListOrdered />, () => setTab("anim"), {
              pressed: tab === "anim",
            })}
            {slide &&
              tool("Đặt lại tự động", <RotateCcw />, () =>
                edit((c) => resetSlideAnimation(c, slide.id)),
              )}
          </>,
        )}
      </>
    ),
    show: (
      <>
        {group(
          "Trình chiếu",
          <>
            {tool("Từ đầu", <Presentation />, () => present(null), {
              title: "Trình chiếu từ slide đầu (F5)",
            })}
            {tool("Từ slide hiện tại", <MonitorPlay />, () => present(slideId), {
              title: "Trình chiếu từ slide đang chọn (Shift+F5)",
            })}
            {tool("Hai màn hình", <MonitorSmartphone />, presentOnTwo, {
              title: "Máy chiếu hiện bài, máy tính của bạn hiện ghi chú, slide kế tiếp và đồng hồ",
            })}
            {tool("Xem bài giảng", <BookOpen />, () => openViewer("lecture"))}
            {tool("Cài đặt gọi tên", <Dices />, () => setNamesOpen(true), {
              title: "Chọn cách gọi tên học sinh trước khi trình chiếu",
            })}
            {tool("Thẻ trả lời", <QrCode />, () => setDialog("cards"), {
              title: "In thẻ giấy A B C D để cả lớp trả lời, quét bằng điện thoại",
            })}
          </>,
        )}
        {group(
          "Mang ra ngoài",
          tool("PDF, PowerPoint", <FileDown />, () => setDialog("export"), {
            title: "In, lưu PDF hoặc tải file PowerPoint",
          }),
        )}
      </>
    ),
  };

  return (
    <div className="ppt-editor" data-testid="slide-editor">
      <div className="ppt-titlebar">
        {lessons.length > 0 && (
          <select
            aria-label="Chọn bài học"
            className="entry-select"
            style={{ width: "auto", maxWidth: "18rem" }}
            value={activeKey ?? ""}
            onChange={(e) => {
              e.target.blur();
              selectLesson(e.target.value);
            }}
          >
            {lessons.map((l) => (
              <option key={l.lesson_key} value={l.lesson_key}>
                {l.title}
              </option>
            ))}
          </select>
        )}
        {lessons.length > 0 && (
          <Button variant="outline" size="sm" onClick={() => setDialog("lessons")}>
            <FolderOpen />
            Bài của tôi
          </Button>
        )}
        {activeKey && (
          <Input
            aria-label="Tên bài học"
            className="h-8 w-56"
            value={title}
            maxLength={150}
            onChange={(e) => changeTitle(e.target.value)}
          />
        )}
        {hist && (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Hoàn tác"
              title="Hoàn tác (Ctrl+Z)"
              disabled={!canUndo(hist)}
              onClick={() => stepHistory(undo)}
            >
              <Undo2 />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Làm lại"
              title="Làm lại (Ctrl+Y)"
              disabled={!canRedo(hist)}
              onClick={() => stepHistory(redo)}
            >
              <Redo2 />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Lịch sử của bài"
              title="Lịch sử: xem và lấy lại bản cũ"
              onClick={() => setDialog("versions")}
            >
              <HistoryIcon />
            </Button>
          </>
        )}
        {status === "error" ? (
          <Button variant="link" size="sm" onClick={() => void flush()}>
            {statusText}
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground" role="status" aria-live="polite">
            {statusText}
          </span>
        )}
        <span className="ml-auto" />
        <Button size="sm" onClick={() => setDialog("samples")}>
          <LibraryBig />
          Kho bài giảng mẫu
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDialog("new")}>
          <Plus />
          Thêm bài học
        </Button>
        <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
          <FileUp />
          Nhập PowerPoint, Word
        </Button>
        {activeKey && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Xóa bài học"
            title="Xóa bài học"
            onClick={() =>
              setConfirm({
                message: `Xóa bài học "${title}" và toàn bộ slide? Không hoàn tác được.`,
                onOk: () => {
                  void removeLesson();
                },
              })
            }
          >
            <Trash2 />
          </Button>
        )}
        {activeKey && (
          <Button
            size="sm"
            onClick={() => present(slideId)}
            title="Trình chiếu từ slide đang chọn (Shift+F5)"
          >
            <MonitorPlay />
            Trình chiếu
          </Button>
        )}
      </div>
      {pasteError && (
        <p className="error-note" role="alert">
          {pasteError}
        </p>
      )}
      {unreadable > 0 && (
        <p className="text-sm text-muted-foreground" role="note">
          {unreadable} bài học có dữ liệu không đọc được nên chưa hiện trong danh sách; dữ liệu đó
          không bị sửa hay xóa.
        </p>
      )}

      {!hist || !content ? (
        <p>
          Chưa có bài học dạng slide. Bấm "Kho bài giảng mẫu", "Thêm bài học" hoặc "Nhập PowerPoint,
          Word" để bắt đầu.
        </p>
      ) : (
        <>
          <div className="ppt-tabs" role="tablist" aria-label="Thanh công cụ">
            {RIBBON_TABS.map(([id, name]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={ribbonTab === id}
                className="ppt-tab"
                onClick={() => {
                  setRibbonTab(id);
                  if (id === "anim") setTab("anim");
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div
            className="ppt-ribbon"
            role="toolbar"
            aria-label={RIBBON_TABS.find(([id]) => id === ribbonTab)?.[1]}
          >
            {ribbon[ribbonTab]}
          </div>
          <div className="ppt-body">
            <SlideThumbs
              activities={content.activities}
              currentId={slideId}
              onOpen={(id) => {
                setSelectedId(id);
                setElementId(null);
              }}
              onRename={(id, t) => edit((c) => renameActivity(c, id, t))}
              onMoveActivity={(from, to) => edit((c) => moveActivity(c, from, to))}
              onDeleteActivity={(a) => askDeleteActivity(a.id, a.title, a.slides.length)}
              onMoveSlide={(aid, from, to) => edit((c) => moveSlide(c, aid, from, to))}
              onAddSlide={(aid) => setLayoutFor({ activityId: aid })}
              onAddActivity={onAddActivity}
            />

            <main aria-label="Slide đang chọn" className="ppt-main">
              {slide && (
                <>
                  {slide.game ? (
                    <button
                      type="button"
                      className="rounded-lg border border-primary/40 bg-primary/5 px-3 py-1.5 text-left text-sm"
                      onClick={() => setGameOpen(true)}
                    >
                      <b>Bài tập trên slide:</b> {gameSummary(slide.game)}
                    </button>
                  ) : null}
                  <div className="ppt-canvas-wrap">
                    {previewStep !== null ? (
                      <div
                        className="slide-preview"
                        title="Bấm để dừng xem thử"
                        onClick={() => setPreviewStep(null)}
                      >
                        <SlideCanvas key={`p-${slide.id}`} slide={slide} step={previewStep} />
                      </div>
                    ) : (
                      <SlideStage
                        slide={slide}
                        selectedId={elementId}
                        numbers={tab === "anim" ? numbers : NO_NUMBERS}
                        onSelect={chooseOne}
                        group={chosenIds}
                        onGroup={chooseGroup}
                        onMoveGroup={(dx, dy) =>
                          edit((c) => moveMany(c, slide.id, chosenIds, dx, dy))
                        }
                        onDeleteGroup={() => removeMany(chosenIds)}
                        onCommitBox={commitBox}
                        onCommitText={commitText}
                        onModel={(id, patch) =>
                          latestEdit.current((c) => updateElement(c, slide.id, id, patch))
                        }
                        onDelete={removeElement}
                        onDuplicate={copyElement}
                        onActivate={openMediaFor}
                        editRequest={editRequest}
                      />
                    )}
                  </div>
                  {(content.taught ?? []).length > 0 && (
                    <p className="ppt-taught">
                      Đã dạy:
                      {(content.taught ?? []).map((t) => (
                        <button
                          key={t.classId}
                          type="button"
                          title={`Mở slide ${t.name} đã dừng (${t.day.split("-").reverse().join("/")})`}
                          onClick={() => {
                            const there = findSlide(content, t.slideId)
                              ? t.slideId
                              : allSlides(content)[t.n - 1]?.id;
                            if (there) setSelectedId(there);
                          }}
                        >
                          {t.name} tới slide {t.n}
                        </button>
                      ))}
                    </p>
                  )}
                  <NotesBox
                    key={slide.id}
                    notes={slide.notes ?? ""}
                    onSave={(text) =>
                      edit((c) =>
                        updateSlide(c, slide.id, (s) => {
                          const { notes: _old, ...rest } = s;
                          void _old;
                          return text ? { ...rest, notes: text } : rest;
                        }),
                      )
                    }
                  />
                  <p className="ppt-hint">
                    Bấm đúp vào chữ để sửa · Shift + bấm để chọn nhiều phần tử · Ctrl + V để dán ảnh
                    · Tab chọn lần lượt từng phần tử (kể cả phần tử bị che) · kéo ô vuông để đổi
                    kích thước (Shift giữ tỉ lệ) · mũi tên để dịch · Delete để xóa · Alt để đặt tự
                    do · F5 / Shift+F5 để trình chiếu
                  </p>
                </>
              )}
            </main>

            <section className="ppt-pane" aria-label="Nội dung slide">
              {found && slide && (
                <>
                  <div className="flex flex-wrap items-center gap-1">
                    <strong className="mr-auto text-sm">
                      {found.activity.title || "Hoạt động"} · Slide {found.index + 1}/
                      {found.activity.slides.length}
                    </strong>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Đưa slide lên"
                      disabled={found.index === 0}
                      onClick={() =>
                        edit((c) => moveSlide(c, found.activity.id, found.index, found.index - 1))
                      }
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Đưa slide xuống"
                      disabled={found.index === found.activity.slides.length - 1}
                      onClick={() =>
                        edit((c) => moveSlide(c, found.activity.id, found.index, found.index + 1))
                      }
                    >
                      <ArrowDown />
                    </Button>
                  </div>
                  <Tabs value={tab} onValueChange={setTab}>
                    <TabsList className="w-full">
                      <TabsTrigger value="format" className="flex-1">
                        Định dạng
                      </TabsTrigger>
                      <TabsTrigger value="anim" className="flex-1">
                        Hiệu ứng
                      </TabsTrigger>
                      <TabsTrigger value="select" className="flex-1">
                        Vùng chọn
                      </TabsTrigger>
                    </TabsList>
                    <TabsContent value="format" className="mt-3">
                      {chosenIds.length > 1 ? (
                        <GroupPanel
                          slideId={slide.id}
                          elements={groupEls}
                          onEdit={edit}
                          onDuplicate={duplicateGroup}
                          onDelete={() => removeMany(chosenIds)}
                        />
                      ) : (
                        <ElementInspector
                          slide={slide}
                          el={selectedEl}
                          onPatch={patchSelected}
                          onBox={(box) => selectedEl && commitBox(selectedEl.id, box)}
                          onLayer={(to) =>
                            selectedEl &&
                            edit((c) => reorderElement(c, slide.id, selectedEl.id, to))
                          }
                          onDuplicate={() => selectedEl && copyElement(selectedEl.id)}
                          onDelete={() => selectedEl && removeElement(selectedEl.id)}
                          onMedia={() => selectedEl && openMediaFor(selectedEl)}
                          onSolid={() => selectedEl && setSolidFor(selectedEl.id)}
                          onBackground={(bg) => edit((c) => setSlideBackground(c, slide.id, bg))}
                          onBackgroundAll={() => edit((c) => setBackgroundEverywhere(c, slide.bg))}
                          richRequest={richFor}
                          onRichDone={() => setRichFor(null)}
                        />
                      )}
                    </TabsContent>
                    <TabsContent value="anim" className="mt-3">
                      <AnimationPanel
                        slide={slide}
                        selectedId={elementId}
                        previewing={previewStep !== null}
                        onSelect={setElementId}
                        onMode={(id, mode) => edit((c) => setElementAnim(c, slide.id, id, mode))}
                        onMove={(from, to) =>
                          edit((c) => moveElementInOrder(c, slide.id, from, to))
                        }
                        onReset={() => edit((c) => resetSlideAnimation(c, slide.id))}
                        onPreview={() => setPreviewStep((p) => (p === null ? 0 : null))}
                        onByParagraph={(id, on) =>
                          edit((c) =>
                            updateElement(c, slide.id, id, { byParagraph: on || undefined }),
                          )
                        }
                      />
                    </TabsContent>
                    <TabsContent value="select" className="mt-3">
                      <SelectionPane
                        slide={slide}
                        selectedId={elementId}
                        onSelect={setElementId}
                        onLayer={(id, to) => edit((c) => reorderElement(c, slide.id, id, to))}
                      />
                    </TabsContent>
                  </Tabs>
                </>
              )}
            </section>
          </div>
        </>
      )}

      {show && content ? (
        <Presenter content={content} startSlideId={show.from ?? undefined} onClose={endShow} />
      ) : null}
      {twoScreens && content && (
        <PresenterConsole content={content} {...twoScreens} onClose={endShow} />
      )}
      {ended && content && (
        <EndShowDialog
          result={ended}
          onDone={({ ink, taught }) => {
            const r = ended;
            setEnded(null);
            edit((c) => {
              const kept = ink ? keepInk(c, r.ink, r.slideId).content : c;
              return taught
                ? {
                    ...kept,
                    taught: [
                      ...(kept.taught ?? []).filter((t) => t.classId !== taught.classId),
                      // slides with writing were put in before it
                      {
                        ...taught,
                        n:
                          allSlides(kept).findIndex((s) => s.id === taught.slideId) + 1 || taught.n,
                      },
                    ].sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true })),
                  }
                : kept;
            });
          }}
        />
      )}
      {dialog === "new" && (
        <NewLessonDialog
          onClose={() => setDialog(null)}
          onCreate={(t, c) => {
            setDialog(null);
            createLesson({ title: t, content: c });
          }}
        />
      )}
      {dialog === "samples" && (
        <Suspense fallback={null}>
          <SampleDialog
            canInsert={!!activeKey && !!slide}
            onClose={() => setDialog(null)}
            onUse={(t, c) => {
              setDialog(null);
              createLesson({ title: t, content: c });
            }}
            onInsert={(slides) => {
              setDialog(null);
              putSlides(slides);
            }}
          />
        </Suspense>
      )}
      {dialog === "lessons" && (
        <LessonsDialog
          lessons={lessons}
          activeKey={activeKey}
          onClose={() => setDialog(null)}
          onNew={() => setDialog("new")}
          onOpen={(key) => {
            setDialog(null);
            selectLesson(key);
          }}
          onCopy={(row) => {
            setDialog(null);
            const { taught: _log, ...copy } = row.content;
            void _log;
            createLesson({ title: `${row.title} (bản sao)`.slice(0, 150), content: copy });
          }}
          onDelete={(row) =>
            setConfirm({
              message: `Xóa bài học "${row.title}" và toàn bộ slide? Không hoàn tác được.`,
              onOk: () => void removeLesson(row.lesson_key),
            })
          }
          onMove={moveToFolder}
        />
      )}
      {dialog === "theme" && content && (
        <ThemePicker
          current={content.theme}
          onApply={(t) => edit((c) => applyTheme(c, t))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "versions" && activeKey && (
        <VersionsDialog
          lessonKey={activeKey}
          onClose={() => setDialog(null)}
          onRestore={(old) => {
            setDialog(null);
            copies.current.delete(activeKey);
            edit(() => old);
          }}
          onCopy={(t, old) => {
            setDialog(null);
            createLesson({ title: t.slice(0, 150), content: old });
          }}
        />
      )}
      {dialog === "export" && content && (
        <ExportDialog
          title={title}
          content={content}
          currentId={slideId}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "cards" && <PrintCards onClose={() => setDialog(null)} />}

      {solidFor && slide && solidBase(elementById(solidFor)) ? (
        <SolidExtrasDialog
          base={solidBase(elementById(solidFor))!}
          initial={elementById(solidFor)?.solid}
          onClose={() => setSolidFor(null)}
          onSave={(extra) => {
            const el = elementById(solidFor);
            const sid = slide.id;
            if (el) {
              const { solid: _old, ...rest } = el;
              edit((c) => replaceElement(c, sid, extra ? { ...rest, solid: extra } : rest));
            }
            setSolidFor(null);
          }}
          onCapture={(src, alt) => {
            const el = elementById(solidFor);
            const sid = slide.id;
            const newId = randomId();
            edit((c) => {
              const added = addElement(c, sid, "image", () => newId);
              const img = findSlide(added, sid)?.slide.elements.find((e) => e.id === newId);
              if (!img) return added;
              // the picture takes the model's place beside it when there is room, else its box
              const box = el
                ? clampBox({
                    x: el.x + el.w <= 60 ? el.x + el.w + 2 : el.x,
                    y: el.y,
                    w: el.w,
                    h: el.h,
                  })
                : { x: img.x, y: img.y, w: img.w, h: img.h };
              return replaceElement(added, sid, { ...img, ...box, src, alt });
            });
            setSolidFor(null);
            setElementId(newId);
          }}
        />
      ) : null}
      {graphFor && slide ? (
        <GraphDialog
          initial={graphFor.elementId ? elementById(graphFor.elementId)?.graph : undefined}
          box={(graphFor.elementId && elementById(graphFor.elementId)) || { w: 45, h: 64 }}
          onClose={() => setGraphFor(null)}
          onSave={saveGraph}
        />
      ) : null}
      {special && slide && (
        <SpecialDialog
          key={`${special.kind}-${special.elementId ?? ""}`}
          kind={special.kind}
          el={special.elementId ? elementById(special.elementId) : null}
          onSave={saveSpecial}
          onClose={() => setSpecial(null)}
        />
      )}
      {takeOpen && (
        <TakeSlidesDialog
          lessons={lessons.filter((l) => l.lesson_key !== activeKey)}
          onClose={() => setTakeOpen(false)}
          onTake={(slides) => {
            setTakeOpen(false);
            putSlides(slides);
          }}
        />
      )}
      {namesOpen && <NameSettings onClose={() => setNamesOpen(false)} />}
      {bankOpen && slide ? (
        <BankSlidesDialog onClose={() => setBankOpen(false)} onInsert={insertQuestions} />
      ) : null}
      {gameOpen && slide && slideId ? (
        <GameDialog
          key={slideId}
          userId={userId}
          slideTitle={`${found?.activity.title || "Hoạt động"} · Slide ${(found?.index ?? 0) + 1}`}
          initial={slide.game}
          onClose={() => setGameOpen(false)}
          onSave={(game) => {
            const sid = slideId;
            edit((c) =>
              updateSlide(c, sid, (s) => {
                const { game: _old, ...rest } = s;
                return game ? { ...rest, game } : rest;
              }),
            );
            setGameOpen(false);
          }}
        />
      ) : null}
      {importOpen && (
        <ImportPptxDialog
          onClose={() => setImportOpen(false)}
          onImported={(t, content) => createLesson({ title: t, content })}
        />
      )}
      <LayoutPicker
        open={layoutFor !== null}
        title={layoutFor?.activityId ? "Chọn layout cho slide mới" : "Đổi layout của slide"}
        current={layoutFor?.activityId ? undefined : slide?.layout}
        onPick={chooseLayout}
        onClose={() => setLayoutFor(null)}
      />
      <MediaDialog
        kind={media?.kind ?? null}
        switchable={media?.switchable ?? false}
        library={library}
        initial={
          media?.elementId
            ? (() => {
                const el = elementById(media.elementId);
                return el
                  ? {
                      ...(el.src ? { src: el.src } : {}),
                      ...(el.modelId ? { modelId: el.modelId } : {}),
                      ...(el.alt ? { alt: el.alt } : {}),
                    }
                  : undefined;
              })()
            : undefined
        }
        onPick={pickMedia}
        onClose={() => setMedia(null)}
      />
      <AlertDialog
        open={overflow !== null}
        onOpenChange={(open) => {
          if (!open) setOverflow(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Nội dung vượt khung</AlertDialogTitle>
            <AlertDialogDescription>{OVERFLOW_MESSAGE}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                overflow?.apply();
                setOverflow(null);
              }}
            >
              Đồng ý
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                confirm?.onOk();
                setConfirm(null);
              }}
            >
              Đồng ý
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
