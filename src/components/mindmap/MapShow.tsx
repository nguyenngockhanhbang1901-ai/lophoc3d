// A mind map on the big screen: idea by idea with Enter, the camera goes to the branch being
// taught; a click on a main branch opens all of it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Maximize, Minus, Plus, X } from "lucide-react";
import type { MapLayout, MapNode } from "@/lib/mindmap/map";
import { countNodes, findNode, foldFrom, patch } from "@/lib/mindmap/map";
import { branchIds, branchOf, showSteps, unseenAfter } from "@/lib/mindmap/show";
import { Button } from "@/components/ui/button";
import { MapCanvas, type CanvasHandle } from "./MapCanvas";
import { NoteDialog } from "./NoteDialog";

/** Bigger maps (a chapter, a grade) keep their folds: they are opened by clicking. */
const OPEN_ALL_UP_TO = 160;

export function MapShow({
  root: given,
  layout,
  onClose,
}: {
  root: MapNode;
  layout: MapLayout;
  onClose: () => void;
}) {
  const canvas = useRef<CanvasHandle>(null);
  const box = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState(() =>
    countNodes(given) <= OPEN_ALL_UP_TO ? foldFrom(given, null) : given,
  );
  const [by, setBy] = useState<"idea" | "branch">("idea");
  const steps = useMemo(() => showSteps(root, by), [root, by]);
  const [done, setDone] = useState(0);
  const [follow, setFollow] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const unseen = useMemo(() => unseenAfter(steps, done), [steps, done]);
  const at = useRef<string | null>(null);

  const look = useCallback(
    (branch: string | null) => {
      at.current = branch;
      if (branch) canvas.current?.look(branchIds(root, branch), 1.9);
      else canvas.current?.look();
    },
    [root],
  );
  const go = useCallback(
    (to: number) => {
      const n = Math.max(0, Math.min(steps.length, to));
      if (n === done) {
        if (to > done) look(null);
        return;
      }
      setDone(n);
      if (!follow) return;
      const branch = n ? steps[n - 1]!.branch : null;
      if (branch !== at.current) look(branch);
    },
    [steps, done, follow, look],
  );

  useEffect(() => {
    const el = box.current;
    void el?.requestFullscreen?.().catch(() => undefined);
    el?.querySelector<HTMLElement>(".mm-view")?.focus();
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  // Esc in full screen only tells the page that full screen ended
  useEffect(() => {
    let was = false;
    const left = () => {
      if (document.fullscreenElement) was = true;
      else if (was) onClose();
    };
    document.addEventListener("fullscreenchange", left);
    return () => document.removeEventListener("fullscreenchange", left);
  }, [onClose]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (note !== null || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (["Enter", " ", "ArrowRight", "ArrowDown", "PageDown"].includes(k)) go(done + 1);
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) go(done - 1);
      else if (k === "0" || k === "Home") look(null);
      else if (k === "a" || k === "A") {
        setDone(steps.length);
        look(null);
      } else if (k === "+" || k === "=") canvas.current?.zoom(1.25);
      else if (k === "-") canvas.current?.zoom(0.8);
      else if (k === "Escape") onClose();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [go, done, look, steps.length, onClose, note]);

  const tap = (id: string | null, act: string | null) => {
    const node = id && findNode(root, id);
    if (!node) return;
    if (act === "note") return setNote(node.note ?? "");
    if (act === "link") {
      window.open(node.link, "_blank", "noopener,noreferrer");
      return;
    }
    if (node.id === root.id) return look(null);
    if (node.folded) {
      const left = steps.length - done;
      const next = patch(root, node.id, { folded: undefined });
      setRoot(next);
      // what was already on the screen stays there
      setDone(showSteps(next, by).length - left);
      return;
    }
    const branch = branchOf(root, node.id);
    if (!branch) return;
    if (at.current === branch) return look(null);
    let last = 0;
    steps.forEach((s, i) => {
      if (s.branch === branch) last = i + 1;
    });
    if (node.id === branch && last > done) setDone(last);
    look(branch);
  };

  return (
    <div ref={box} className="mm-show" role="dialog" aria-label="Trình chiếu sơ đồ tư duy">
      <MapCanvas ref={canvas} root={root} layout={layout} unseen={unseen} onTap={tap} />
      <div className="flex flex-wrap items-center justify-center gap-2 border-t bg-card px-3 py-2 text-sm">
        <Button size="sm" variant="outline" disabled={!done} onClick={() => go(done - 1)}>
          <ChevronLeft />
          Lùi
        </Button>
        <Button size="sm" onClick={() => go(done + 1)}>
          Tiếp
          <ChevronRight />
        </Button>
        <span className="min-w-16 text-center tabular-nums text-muted-foreground">
          {done}/{steps.length}
        </span>
        <select
          aria-label="Mỗi lần bấm hiện"
          className="entry-select !w-auto"
          value={by}
          onChange={(e) => {
            setBy(e.target.value as "idea" | "branch");
            setDone(0);
            look(null);
            e.target.blur();
          }}
        >
          <option value="idea">Hiện từng ý</option>
          <option value="branch">Hiện từng nhánh</option>
        </select>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          Tự phóng to nhánh đang dạy
        </label>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setDone(steps.length);
            look(null);
          }}
        >
          <Eye />
          Hiện hết
        </Button>
        <Button size="sm" variant="outline" onClick={() => look(null)}>
          <Maximize />
          Toàn cảnh
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Thu nhỏ"
          onClick={() => canvas.current?.zoom(0.8)}
        >
          <Minus />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Phóng to"
          onClick={() => canvas.current?.zoom(1.25)}
        >
          <Plus />
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          <X />
          Thoát
        </Button>
      </div>
      {note !== null && (
        <NoteDialog text={note} container={box.current} onClose={() => setNote(null)} />
      )}
    </div>
  );
}
