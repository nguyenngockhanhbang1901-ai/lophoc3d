import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { GRADES, loadBook, type Book, type Grade } from "@/lib/mindmap/book";
import {
  copyOf,
  countNodes,
  newDoc,
  newNode,
  parseOutline,
  type MapDoc,
  type MapNode,
} from "@/lib/mindmap/map";
import { newMapKey, type MapRow, type Place } from "@/lib/mindmap/store";

const say = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

export function AskDialog({
  title,
  text,
  action,
  onClose,
  onYes,
}: {
  title: string;
  text: string;
  action: string;
  onClose: () => void;
  onYes: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
        {error && <p className="error-note">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              onYes().catch((e) => {
                setError(say(e));
                setBusy(false);
              });
            }}
          >
            {busy ? "Đang xử lý…" : action}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const OUTLINE_HINT = `- Định nghĩa
  - Ý thứ nhất, công thức đặt giữa hai dấu $: $a^2+b^2=c^2$
  - Ý thứ hai
- Dạng bài
  - Dạng 1`;

function OutlineBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Textarea
      aria-label="Dàn ý"
      rows={14}
      className="font-mono text-sm"
      placeholder={OUTLINE_HINT}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Tab" || e.shiftKey) return;
        // Tab moves the line one level deeper
        e.preventDefault();
        const el = e.currentTarget;
        const at = el.selectionStart;
        const line = value.lastIndexOf("\n", at - 1) + 1;
        onChange(`${value.slice(0, line)}  ${value.slice(line)}`);
        requestAnimationFrame(() => el.setSelectionRange(at + 2, at + 2));
      }}
    />
  );
}
const outlineNote =
  "Mỗi dòng là một ô. Dòng thụt vào (phím Tab hoặc 2 dấu cách) là nhánh con của dòng phía trên.";

export function OutlineDialog({
  text,
  onClose,
  onApply,
}: {
  text: string;
  onClose: () => void;
  onApply: (branches: MapNode[]) => void;
}) {
  const [value, setValue] = useState(text);
  const [error, setError] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>Sửa dạng dàn ý</DialogTitle>
        <DialogDescription>
          {outlineNote} Ảnh, ghi chú, màu của những dòng giữ nguyên chữ vẫn còn.
        </DialogDescription>
        <OutlineBox value={value} onChange={setValue} />
        {error && <p className="error-note">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button
            onClick={() => {
              try {
                onApply(parseOutline(value));
              } catch (e) {
                setError(say(e));
              }
            }}
          >
            Cập nhật sơ đồ
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function useBook(grade: number): Book | null {
  const [book, setBook] = useState<Book | null>(null);
  useEffect(() => {
    let on = true;
    setBook(null);
    loadBook(grade as Grade)
      .then((b) => on && setBook(b))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [grade]);
  return book;
}
function PlaceFields({ place, onChange }: { place: Place; onChange: (p: Place) => void }) {
  const book = useBook(place.grade);
  return (
    <div className="grid gap-3 sm:grid-cols-[110px_1fr]">
      <label className="grid gap-1 text-sm">
        Khối
        <select
          className="entry-select"
          value={place.grade}
          onChange={(e) => onChange({ grade: Number(e.target.value), chapter: 0 })}
        >
          {GRADES.map((g) => (
            <option key={g} value={g}>
              Khối {g}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm">
        Chương
        <select
          className="entry-select min-w-0"
          value={place.chapter}
          onChange={(e) => onChange({ ...place, chapter: Number(e.target.value) })}
        >
          <option value={0}>Ngoài chương (chuyên đề, ôn tập…)</option>
          {book?.chapters.map((c) => (
            <option key={c.id} value={c.number}>
              {c.title}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function DetailsDialog({
  row,
  fixedPlace,
  onClose,
  onSave,
}: {
  row: MapRow;
  fixedPlace: boolean;
  onClose: () => void;
  onSave: (row: MapRow) => void;
}) {
  const [title, setTitle] = useState(row.title);
  const [place, setPlace] = useState(row.place);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>{fixedPlace ? "Đổi tên sơ đồ" : "Tên và vị trí sơ đồ"}</DialogTitle>
        <DialogDescription className="sr-only">Tên hiện trong danh sách sơ đồ</DialogDescription>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) onSave({ ...row, title: title.trim(), place });
          }}
        >
          <label className="grid gap-1 text-sm">
            Tên sơ đồ
            <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </label>
          {!fixedPlace && <PlaceFields place={place} onChange={setPlace} />}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button disabled={!title.trim()}>Lưu</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Start = "blank" | "outline" | "copy";
export function NewMapDialog({
  place: first,
  onClose,
  onMake,
}: {
  place: Place;
  onClose: () => void;
  onMake: (row: MapRow, doc: MapDoc) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [place, setPlace] = useState(first);
  const [start, setStart] = useState<Start>("blank");
  const [outline, setOutline] = useState("");
  const [from, setFrom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const book = useBook(place.grade);
  const lessons = useMemo(() => book?.chapters.flatMap((c) => c.lessons) ?? [], [book]);
  const make = async () => {
    const name = title.trim();
    const root = newNode(name);
    if (start === "outline") root.children = parseOutline(outline);
    else if (start === "copy") {
      const l = lessons.find((x) => x.id === from);
      if (!l) throw new Error("Hãy chọn bài để chép");
      root.children = copyOf(l.root).children;
    } else root.children = ["Nhánh 1", "Nhánh 2", "Nhánh 3"].map((t) => newNode(t));
    if (countNodes(root) < 2) throw new Error("Dàn ý chưa có dòng nào");
    await onMake({ key: newMapKey(), title: name, place }, newDoc(root));
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogTitle>Tạo sơ đồ tư duy mới</DialogTitle>
        <DialogDescription>Sơ đồ nằm trong chương đã chọn, sau các bài có sẵn.</DialogDescription>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            make().catch((x) => {
              setError(say(x));
              setBusy(false);
            });
          }}
        >
          <label className="grid gap-1 text-sm">
            Tên bài hoặc chủ đề
            <Input
              autoFocus
              value={title}
              maxLength={200}
              placeholder="Ví dụ: Ôn tập chương IV"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <PlaceFields
            place={place}
            onChange={(p) => {
              setPlace(p);
              setFrom("");
            }}
          />
          <div className="grid gap-1.5 text-sm" role="radiogroup" aria-label="Bắt đầu từ">
            {(
              [
                ["blank", "Bắt đầu từ sơ đồ trống"],
                ["outline", "Gõ hoặc dán dàn ý, web tự vẽ thành sơ đồ"],
                ["copy", "Chép từ một bài có sẵn rồi sửa"],
              ] as const
            ).map(([v, label]) => (
              <label key={v} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="mm-start"
                  checked={start === v}
                  onChange={() => setStart(v)}
                />
                {label}
              </label>
            ))}
          </div>
          {start === "outline" && (
            <div className="grid gap-1">
              <span className="text-xs text-muted-foreground">{outlineNote}</span>
              <OutlineBox value={outline} onChange={setOutline} />
            </div>
          )}
          {start === "copy" && (
            <select
              aria-label="Bài để chép"
              className="entry-select min-w-0"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            >
              <option value="">Chọn bài…</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {plainTitle(l.title)}
                </option>
              ))}
            </select>
          )}
          {error && <p className="error-note">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Hủy
            </Button>
            <Button
              disabled={
                busy ||
                !title.trim() ||
                (start === "outline" && !outline.trim()) ||
                (start === "copy" && !from)
              }
            >
              {busy ? "Đang tạo…" : "Tạo sơ đồ"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
/** Titles where TeX cannot be typeset (options, the bar): only the degree signs matter. */
export const plainTitle = (t: string) =>
  t.replace(/\$([^$]*)\$/g, (_, x: string) => x.replace(/\^\\circ/g, "°"));
