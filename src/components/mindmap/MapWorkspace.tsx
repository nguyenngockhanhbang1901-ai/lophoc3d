// One mind map: looked at, shown to the class, changed. Changes save by themselves; a map of the
// book is never touched, the changed copy is the teacher's own and can be thrown away again.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  CornerDownRight,
  Download,
  ListTree,
  Maximize,
  Minus,
  MonitorPlay,
  MoreHorizontal,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  copyOf,
  countNodes,
  findNode,
  foldFrom,
  insert,
  insertAfter,
  keepExtras,
  move,
  neighbour,
  newNode,
  parseMapDoc,
  patch,
  redo,
  remove,
  shift,
  startPast,
  step,
  toOutline,
  undo,
  type MapDoc,
  type MapNode,
} from "@/lib/mindmap/map";
import { stepTo } from "@/lib/mindmap/layout";
import { saveMap, type MapRow } from "@/lib/mindmap/store";
import { imageFileToDataUrl } from "@/components/slides/media-files";
import { saveMedia } from "@/lib/slides/media-library";
import { MapCanvas, type CanvasHandle } from "./MapCanvas";
import { MapShow } from "./MapShow";
import { NodePanel } from "./NodePanel";
import { NoteDialog } from "./NoteDialog";
import { AskDialog, DetailsDialog, OutlineDialog } from "./MapDialogs";
import { blobOf, download, fileName, mapPdf, mapPicture } from "./export-map";

const CLIP = "mindmap.clip";
const say = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

export function MapWorkspace({
  userId,
  row: given,
  doc,
  original,
  saved,
  startEditing = false,
  onBack,
  onSaved,
  onRemove,
  onDuplicate,
}: {
  userId: string;
  row: MapRow;
  doc: MapDoc;
  /** the book's own map, when this is one of the book */
  original: MapDoc | null;
  /** the teacher already has a copy in the database */
  saved: boolean;
  startEditing?: boolean;
  onBack: () => void;
  onSaved: (row: MapRow) => void;
  /** delete an own map, or go back to the book's */
  onRemove: (row: MapRow) => Promise<void>;
  onDuplicate: (row: MapRow, doc: MapDoc) => Promise<void>;
}) {
  const canvas = useRef<CanvasHandle>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [row, setRow] = useState(given);
  const [past, setPast] = useState(() => startPast(doc));
  const now = past.now;
  const [editing, setEditing] = useState(startEditing);
  const [selected, setSelected] = useState<string | null>(startEditing ? doc.root.id : null);
  /** folds while only looking are not a change to the map */
  const [looking, setLooking] = useState<MapNode>(doc.root);
  const [show, setShow] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"outline" | "details" | "remove" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // ---- saving
  const [state, setState] = useState<"none" | "waiting" | "saving" | "saved" | "failed">(
    saved ? "saved" : "none",
  );
  const kept = useRef({ row: given, doc });
  const last = useRef({ row, doc: now });
  last.current = { row, doc: now };
  const running = useRef<Promise<void>>(Promise.resolve());
  const gone = useRef(false);
  const tell = useRef(onSaved);
  tell.current = onSaved;
  const save = useCallback(() => {
    running.current = running.current.then(async () => {
      const want = last.current;
      if (gone.current || (want.doc === kept.current.doc && want.row === kept.current.row)) return;
      setState("saving");
      try {
        await saveMap(supabase, userId, want.row, want.doc);
        kept.current = want;
        setError("");
        setState(
          last.current.doc === want.doc && last.current.row === want.row ? "saved" : "waiting",
        );
        tell.current(want.row);
      } catch (e) {
        setState("failed");
        setError(say(e));
      }
    });
    return running.current;
  }, [userId]);
  useEffect(() => {
    if (now === kept.current.doc && row === kept.current.row) return;
    setState("waiting");
    const t = setTimeout(() => void save(), 1000);
    return () => clearTimeout(t);
  }, [now, row, save]);
  useEffect(() => {
    const hide = () => document.visibilityState === "hidden" && void save();
    const leave = (e: BeforeUnloadEvent) => {
      if (last.current.doc !== kept.current.doc && !gone.current) {
        void save();
        e.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", leave);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", leave);
      void save();
    };
  }, [save]);

  // ---- changing
  const change = useCallback((fn: (root: MapNode) => MapNode, tag: string | null = null) => {
    try {
      const next = fn(last.current.doc.root);
      if (next === last.current.doc.root) return false;
      const d = { ...last.current.doc, root: next };
      last.current = { ...last.current, doc: d };
      setPast((p) => step(p, d, tag));
      setError("");
      return true;
    } catch (e) {
      setError(say(e));
      return false;
    }
  }, []);
  const root = editing ? now.root : looking;
  const node = selected ? findNode(root, selected) : null;
  const isRoot = node?.id === root.id;
  useEffect(() => {
    if (editing && selected && !findNode(now.root, selected)) setSelected(now.root.id);
  }, [now, selected, editing]);
  useEffect(() => {
    if (!editing || !selected) return;
    const t = requestAnimationFrame(() => canvas.current?.reveal(selected));
    return () => cancelAnimationFrame(t);
  }, [selected, editing]);
  // the window for the map changes size when the panel comes and goes
  useEffect(() => {
    const t = setTimeout(() => canvas.current?.look(), 60);
    return () => clearTimeout(t);
  }, [editing]);
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, []);
  const typeIn = () =>
    setTimeout(() => {
      const el = panel.current?.querySelector<HTMLTextAreaElement>("[data-panel=text] textarea");
      el?.focus();
      el?.select();
    }, 30);
  const addChild = () => {
    if (!node) return;
    const n = newNode();
    if (change((r) => insert(r, node.id, n))) {
      setSelected(n.id);
      typeIn();
    }
  };
  const addBrother = () => {
    if (!node || isRoot) return addChild();
    const n = newNode();
    if (change((r) => insertAfter(r, node.id, n))) {
      setSelected(n.id);
      typeIn();
    }
  };
  const cut = () => {
    if (!node || isRoot) return;
    const to = neighbour(now.root, node.id);
    if (change((r) => remove(r, node.id))) setSelected(to);
  };
  const copy = () => {
    if (!node) return;
    try {
      localStorage.setItem(CLIP, JSON.stringify(node));
      setMessage("Đã chép nhánh. Mở sơ đồ nào cũng dán được (Ctrl+V).");
    } catch {
      setError("Nhánh này quá nặng, không chép được");
    }
  };
  const paste = () => {
    if (!node) return;
    let raw: unknown = null;
    try {
      raw = JSON.parse(localStorage.getItem(CLIP) ?? "null");
    } catch {
      raw = null;
    }
    const ok = parseMapDoc({ kind: "mindmap", version: 1, layout: "two", root: raw });
    if (!ok) return setError("Chưa chép nhánh nào");
    const n = copyOf(ok.root);
    if (change((r) => insert(r, node.id, n))) setSelected(n.id);
  };
  const back = () => setPast(undo);
  const forth = () => setPast(redo);

  const keys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!editing) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    const lower = k.toLowerCase();
    if (ctrl && lower === "z") (e.shiftKey ? forth : back)();
    else if (ctrl && lower === "y") forth();
    else if (ctrl && lower === "c") copy();
    else if (ctrl && lower === "x") {
      if (!isRoot) {
        copy();
        cut();
      }
    } else if (ctrl) return;
    else if (!node) return;
    else if (e.altKey && (k === "ArrowUp" || k === "ArrowDown"))
      change((r) => shift(r, node.id, k === "ArrowUp" ? -1 : 1));
    else if (k === "Tab" && !e.shiftKey) addChild();
    else if (k === "Enter") addBrother();
    else if (k === "Delete" || k === "Backspace") cut();
    else if (k === "F2") typeIn();
    else if (k === "Escape") setSelected(null);
    else if (k === "ArrowUp" || k === "ArrowDown" || k === "ArrowLeft" || k === "ArrowRight")
      setSelected(stepTo(root, canvas.current!.laid().boxes, node.id, k));
    else return;
    e.preventDefault();
  };
  // Ctrl+V: a picture goes into the box, else the copied branch goes under it
  useEffect(() => {
    if (!editing) return;
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (dialog || !selected) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        imageFileToDataUrl(file)
          .then((image) => change((r) => patch(r, selected, { image })))
          .catch((x) => setError(say(x)));
      } else if (!t?.closest("input, textarea")) {
        e.preventDefault();
        pasteRef.current();
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [editing, selected, dialog, change]);
  const pasteRef = useRef(paste);
  pasteRef.current = paste;

  const fold = (id: string) => {
    const n = findNode(root, id);
    if (!n?.children.length || id === root.id) return;
    const f = (r: MapNode) => patch(r, id, { folded: !n.folded });
    if (editing) change(f);
    else setLooking(f);
  };
  const foldAll = (depth: number | null) => {
    if (editing) change((r) => foldFrom(r, depth));
    else setLooking((r) => foldFrom(r, depth));
    requestAnimationFrame(() => requestAnimationFrame(() => canvas.current?.look()));
  };
  const tap = (id: string | null, act: string | null) => {
    if (act === "note" && id) return setNote(findNode(root, id)?.note ?? "");
    if (act === "link" && id) {
      window.open(findNode(root, id)?.link, "_blank", "noopener,noreferrer");
      return;
    }
    if (act === "fold" && id) return fold(id);
    if (editing) setSelected(id);
    else if (id) fold(id);
  };
  const edit = (on: boolean) => {
    setMessage("");
    if (on) {
      setEditing(true);
      setSelected(now.root.id);
    } else {
      setEditing(false);
      setSelected(null);
      setLooking(now.root);
      void save();
    }
  };
  const make = async (what: "png" | "pdf" | "media") => {
    if (!canvas.current || busy) return;
    setBusy(true);
    setError("");
    setMessage("Đang tạo ảnh sơ đồ…");
    try {
      const c = await mapPicture(canvas.current);
      if (what === "png") download(await blobOf(c), `${fileName(row.title)}.png`);
      else if (what === "pdf") download(await mapPdf(c, row.title), `${fileName(row.title)}.pdf`);
      else {
        const file = new File([await blobOf(c)], "so-do.png", { type: "image/png" });
        await saveMedia(
          supabase,
          userId,
          "image",
          `Sơ đồ: ${row.title}`,
          await imageFileToDataUrl(file),
        );
      }
      setMessage(
        what === "media"
          ? "Đã lưu ảnh sơ đồ vào kho ảnh của Soạn bài giảng. Khi soạn slide, bấm Hình ảnh rồi chọn trong thư viện."
          : "Đã tải xuống. Các nhánh đang gộp không có trong file.",
      );
    } catch (e) {
      setMessage("");
      setError(say(e));
    } finally {
      setBusy(false);
    }
  };

  const total = useMemo(() => countNodes(root) - 1, [root]);
  const canRestore = !!original && state !== "none";
  const T = ({
    icon: Icon,
    label,
    hint,
    onClick,
    disabled = false,
  }: {
    icon: typeof Plus;
    label: string;
    hint?: string;
    onClick: () => void;
    disabled?: boolean;
  }) => (
    <Button
      size="sm"
      variant="outline"
      title={hint ?? label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon />
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
  return (
    <div className="flex h-[calc(100dvh-6.5rem)] min-h-[460px] flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            void save().then(() => {
              if (last.current.doc === kept.current.doc && last.current.row === kept.current.row)
                onBack();
            });
          }}
        >
          <ArrowLeft />
          Danh sách
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-base font-bold text-[color:var(--site-navy)] md:text-lg">
          {row.title.replace(/\$([^$]*)\$/g, (_, t: string) => t.replace(/\^\\circ/g, "°"))}
        </h1>
        <span className="text-xs text-muted-foreground" role="status">
          {state === "saving" || state === "waiting" ? (
            "Đang lưu…"
          ) : state === "saved" ? (
            original ? (
              "Bản đã sửa của thầy cô · đã lưu"
            ) : (
              "Đã lưu"
            )
          ) : state === "failed" ? (
            <button type="button" className="text-red-700 underline" onClick={() => void save()}>
              Chưa lưu được, bấm để thử lại
            </button>
          ) : (
            "Bản có sẵn"
          )}
        </span>
        <Button size="sm" onClick={() => setShow(true)}>
          <MonitorPlay />
          Trình chiếu
        </Button>
        <Button size="sm" variant={editing ? "default" : "outline"} onClick={() => edit(!editing)}>
          {editing ? <Check /> : <Pencil />}
          {editing ? "Xong" : "Chỉnh sửa"}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline" disabled={busy}>
              <Download />
              Tải về
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => void make("pdf")}>File PDF (A4)</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void make("png")}>Ảnh PNG</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void make("media")}>
              Lưu vào kho ảnh để chèn slide
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline" aria-label="Thêm lựa chọn">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => {
                if (!editing) edit(true);
                setDialog("outline");
              }}
            >
              <ListTree />
              Sửa dạng dàn ý (gõ, dán từ Word)
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                const d: MapDoc = { ...now, layout: now.layout === "two" ? "right" : "two" };
                last.current = { ...last.current, doc: d };
                setPast((p) => step(p, d));
                setTimeout(() => canvas.current?.look(), 60);
              }}
            >
              {now.layout === "two" ? "Xếp nhánh về một bên" : "Xếp nhánh sang hai bên"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setDialog("details")}>
              Đổi tên{original ? "" : ", chuyển chương"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                void save().then(() =>
                  onDuplicate({ ...row, title: `${row.title} (bản sao)` }, now).catch((e) =>
                    setError(say(e)),
                  ),
                )
              }
            >
              Nhân bản thành sơ đồ mới
            </DropdownMenuItem>
            {(canRestore || !original) && (
              <DropdownMenuItem className="text-red-700" onClick={() => setDialog("remove")}>
                {original ? <RotateCcw /> : <Trash2 />}
                {original ? "Khôi phục bản có sẵn" : "Xóa sơ đồ này"}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {editing && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="toolbar"
          aria-label="Chỉnh sửa sơ đồ"
          onMouseDown={(e) => e.preventDefault()}
        >
          <T
            icon={CornerDownRight}
            label="Nhánh con"
            hint="Thêm nhánh con (Tab)"
            disabled={!node}
            onClick={addChild}
          />
          <T
            icon={Plus}
            label="Nhánh cùng cấp"
            hint="Thêm nhánh cùng cấp (Enter)"
            disabled={!node || isRoot}
            onClick={addBrother}
          />
          <T
            icon={ArrowUp}
            label="Lên"
            hint="Đưa lên (Alt + ↑)"
            disabled={!node || isRoot}
            onClick={() => change((r) => shift(r, node!.id, -1))}
          />
          <T
            icon={ArrowDown}
            label="Xuống"
            hint="Đưa xuống (Alt + ↓)"
            disabled={!node || isRoot}
            onClick={() => change((r) => shift(r, node!.id, 1))}
          />
          <T
            icon={Copy}
            label="Chép"
            hint="Chép nhánh, dán được sang sơ đồ khác (Ctrl+C)"
            disabled={!node}
            onClick={copy}
          />
          <T
            icon={ListTree}
            label="Dán"
            hint="Dán nhánh vào ô đang chọn (Ctrl+V)"
            disabled={!node}
            onClick={paste}
          />
          <T
            icon={Trash2}
            label="Xóa"
            hint="Xóa nhánh (Delete)"
            disabled={!node || isRoot}
            onClick={cut}
          />
          <T
            icon={Undo2}
            label="Hoàn tác"
            hint="Ctrl+Z"
            disabled={!past.past.length}
            onClick={back}
          />
          <T
            icon={Redo2}
            label="Làm lại"
            hint="Ctrl+Y"
            disabled={!past.future.length}
            onClick={forth}
          />
        </div>
      )}
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-md bg-blue-50 px-3 py-1.5 text-sm text-blue-900" role="status">
          {message}
        </p>
      )}

      <div className={`flex min-h-0 flex-1 gap-3 ${editing ? "flex-col lg:flex-row" : ""}`}>
        <div className="relative min-h-[240px] min-w-0 flex-1 overflow-hidden rounded-xl border">
          <MapCanvas
            ref={canvas}
            className="h-full w-full"
            root={root}
            layout={now.layout}
            selected={selected}
            canDrag={editing}
            onTap={tap}
            {...(editing
              ? {
                  onDouble: (id: string) => {
                    setSelected(id);
                    typeIn();
                  },
                }
              : {})}
            onDrop={(id, target, where) => {
              if (change((r) => move(r, id, target, where))) setSelected(id);
            }}
            onKeyDown={keys}
          />
          <div className="absolute bottom-2 left-2 flex flex-wrap items-center gap-1 rounded-lg border bg-card/90 p-1 shadow-sm">
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label="Thu nhỏ"
              onClick={() => canvas.current?.zoom(0.8)}
            >
              <Minus />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label="Phóng to"
              onClick={() => canvas.current?.zoom(1.25)}
            >
              <Plus />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label="Xem toàn bộ sơ đồ"
              title="Xem toàn bộ"
              onClick={() => canvas.current?.look()}
            >
              <Maximize />
            </Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => foldAll(1)}>
              Gộp hết
            </Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => foldAll(null)}>
              Mở hết
            </Button>
          </div>
        </div>
        {editing && (
          <aside
            ref={panel}
            aria-label="Nội dung ô đang chọn"
            className="max-h-[45%] w-full shrink-0 overflow-y-auto rounded-xl border bg-card p-3 lg:max-h-none lg:w-[330px]"
            onKeyDown={(e) => {
              if (e.key === "Escape")
                document.querySelector<HTMLElement>(".mm-view")?.focus({ preventScroll: true });
              if (
                (e.ctrlKey || e.metaKey) &&
                e.key === "Enter" &&
                (e.target as HTMLElement).tagName === "TEXTAREA"
              ) {
                e.preventDefault();
                addBrother();
              }
            }}
          >
            {node ? (
              <NodePanel
                key={node.id}
                node={node}
                isRoot={isRoot}
                onPatch={(p, tag) => change((r) => patch(r, node.id, p), tag)}
                onError={setError}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Bấm vào một ô để sửa nội dung.</p>
            )}
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Kéo một ô thả lên ô khác để chuyển nhánh; thả ở mép trên hoặc mép dưới để xếp trước,
              sau. Đang gõ nội dung, bấm Ctrl+Enter để thêm ô tiếp theo.
            </p>
          </aside>
        )}
      </div>
      {!editing && (
        <p className="text-xs text-muted-foreground">
          {total} ý · Bấm vào ô để gộp hoặc mở nhánh. Kéo để di chuyển, lăn chuột hoặc chụm hai ngón
          để phóng to.
        </p>
      )}

      {show && <MapShow root={root} layout={now.layout} onClose={() => setShow(false)} />}
      {note !== null && <NoteDialog text={note} onClose={() => setNote(null)} />}
      {dialog === "outline" && (
        <OutlineDialog
          text={toOutline(now.root)}
          onClose={() => setDialog(null)}
          onApply={(branches) => {
            if (change((r) => ({ ...r, children: keepExtras(r.children, branches) })))
              setSelected(now.root.id);
            setDialog(null);
            setTimeout(() => canvas.current?.look(), 80);
          }}
        />
      )}
      {dialog === "details" && (
        <DetailsDialog
          row={row}
          fixedPlace={!!original}
          onClose={() => setDialog(null)}
          onSave={(next) => {
            if (now.root.text === row.title) change((r) => patch(r, r.id, { text: next.title }));
            setRow(next);
            setDialog(null);
          }}
        />
      )}
      {dialog === "remove" && (
        <AskDialog
          title={original ? "Khôi phục bản có sẵn?" : "Xóa sơ đồ này?"}
          text={
            original
              ? "Mọi thay đổi của thầy cô trên sơ đồ này sẽ mất, sơ đồ trở lại như ban đầu."
              : `Sơ đồ “${row.title}” sẽ bị xóa hẳn, không lấy lại được.`
          }
          action={original ? "Khôi phục" : "Xóa"}
          onClose={() => setDialog(null)}
          onYes={async () => {
            gone.current = true;
            try {
              await running.current;
              await onRemove(row);
            } catch (e) {
              gone.current = false;
              throw e;
            }
          }}
        />
      )}
    </div>
  );
}
