// "Định dạng chữ": format words and paragraphs of a title, text box or shape, PowerPoint style.
// The area is contentEditable; character formats use the browser's own editing commands, sizes,
// bullets, numbering, indents and alignment are set here (rich-dom.ts reads it all back).
import { useEffect, useRef, useState } from "react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
} from "lucide-react";
import { richToText } from "@/lib/slides/rich-text";
import {
  BULLET_NUMBERS,
  MAX_TEXT_LENGTH,
  type Paragraph,
  type SlideElement,
} from "@/lib/slides/types";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { plainParagraphs } from "./rich";
import {
  EDIT_SCALE,
  applySize,
  editableHtml,
  isPlain,
  readEditable,
  refreshLabels,
  selectedBlocks,
} from "./rich-dom";

const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 88];
const NUM_NAMES: Record<(typeof BULLET_NUMBERS)[number], string> = {
  "1.": "1. 2. 3.",
  "1)": "1) 2) 3)",
  "a.": "a. b. c.",
  "a)": "a) b) c)",
  "A.": "A. B. C.",
  "I.": "I. II. III.",
  "i.": "i. ii. iii.",
};

export function RichTextDialog({
  el,
  onSave,
  onClose,
}: {
  el: SlideElement;
  /** rich = undefined: the text has no formats left (plain text is kept) */
  onSave: (text: string, rich: Paragraph[] | undefined) => void;
  onClose: () => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const [color, setColor] = useState("#dc2626");
  const [mark, setMark] = useState("#fef08a");

  useEffect(() => {
    const root = area.current;
    if (!root) return;
    root.innerHTML = editableHtml(el.rich ?? plainParagraphs(el.text));
    root.focus();
    // the element on purpose only once, when the box opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function keepSelection() {
    const sel = window.getSelection();
    if (sel?.rangeCount && area.current?.contains(sel.getRangeAt(0).commonAncestorContainer))
      saved.current = sel.getRangeAt(0).cloneRange();
  }
  function restore() {
    const root = area.current;
    if (!root) return;
    root.focus();
    const sel = window.getSelection();
    if (saved.current && sel) {
      sel.removeAllRanges();
      sel.addRange(saved.current);
    }
  }
  /** A character format by the browser's own command. */
  function command(name: string, value?: string) {
    restore();
    document.execCommand("styleWithCSS", false, name === "hiliteColor" ? "true" : "false");
    document.execCommand(name, false, value);
    keepSelection();
  }
  function size(px: number) {
    restore();
    if (area.current) applySize(area.current, px);
    keepSelection();
  }
  /** A paragraph setting on every paragraph the selection touches. */
  function paragraphs(fn: (b: HTMLElement) => void) {
    restore();
    const root = area.current;
    if (!root) return;
    // loose text the browser left outside a paragraph becomes one first
    for (const n of [...root.childNodes])
      if (n.nodeType === 3 && n.textContent) {
        const d = document.createElement("div");
        n.replaceWith(d);
        d.appendChild(n);
      }
    const blocks = selectedBlocks(root);
    (blocks.length ? blocks : [...root.children].slice(0, 1)).forEach((b) => fn(b as HTMLElement));
    refreshLabels(root);
    keepSelection();
  }
  const setBullet = (kind: "char" | (typeof BULLET_NUMBERS)[number] | null) =>
    paragraphs((b) => {
      delete b.dataset["bullet"];
      delete b.dataset["bulletColor"];
      delete b.dataset["num"];
      delete b.dataset["start"];
      if (kind === "char") b.dataset["bullet"] = "•";
      else if (kind) b.dataset["num"] = kind;
    });
  const toggleBullet = (kind: "char" | (typeof BULLET_NUMBERS)[number]) => {
    const root = area.current;
    restore();
    const blocks = root ? selectedBlocks(root) : [];
    const on =
      blocks.length > 0 &&
      blocks.every((b) => (kind === "char" ? !!b.dataset["bullet"] : b.dataset["num"] === kind));
    setBullet(on ? null : kind);
  };
  const indent = (by: number) =>
    paragraphs((b) => {
      const v = Math.max(0, Math.min(8, Number(b.dataset["level"] ?? 0) + by));
      if (v) b.dataset["level"] = String(v);
      else delete b.dataset["level"];
    });
  const align = (a: "left" | "center" | "right" | "justify") =>
    paragraphs((b) => {
      b.dataset["align"] = a;
    });
  const clear = () =>
    paragraphs((b) => {
      const text = b.textContent ?? "";
      b.textContent = text;
      if (!text) b.innerHTML = "<br>";
    });

  function save() {
    const root = area.current;
    if (!root) return;
    const paras = readEditable(root);
    const text = richToText(paras).slice(0, MAX_TEXT_LENGTH);
    onSave(text, isPlain(paras) ? undefined : paras);
    onClose();
  }

  const tool = (label: string, icon: React.ReactNode, onClick: () => void) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-8 w-8"
      aria-label={label}
      title={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {icon}
    </Button>
  );
  const base = el.fontSize ?? (el.type === "title" ? 40 : 24);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-3xl flex-col gap-3">
        <DialogTitle>Định dạng chữ</DialogTitle>
        <DialogDescription>
          Bôi đen chữ rồi bấm nút để định dạng. Công thức vẫn viết trong $…$ (hiện đúng trên slide).
          Enter xuống đoạn mới; gạch đầu dòng, đánh số, thụt lề và căn lề áp dụng cho các đoạn đang
          chọn.
        </DialogDescription>
        <div
          className="flex flex-wrap items-center gap-0.5 rounded-md border bg-muted/40 p-1"
          role="toolbar"
          aria-label="Định dạng"
        >
          {tool("Đậm", <Bold />, () => command("bold"))}
          {tool("Nghiêng", <Italic />, () => command("italic"))}
          {tool("Gạch chân", <Underline />, () => command("underline"))}
          {tool("Gạch ngang", <Strikethrough />, () => command("strikeThrough"))}
          {tool("Chỉ số trên", <Superscript />, () => command("superscript"))}
          {tool("Chỉ số dưới", <Subscript />, () => command("subscript"))}
          <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
          <label className="flex items-center gap-1 text-xs" title="Màu chữ">
            <button
              type="button"
              className="h-8 rounded px-1.5 text-sm font-bold"
              style={{ color }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => command("foreColor", color)}
              aria-label="Tô màu chữ"
            >
              A
            </button>
            <input
              type="color"
              aria-label="Chọn màu chữ"
              className="h-7 w-7 cursor-pointer rounded border p-0.5"
              value={color}
              onChange={(e) => {
                setColor(e.target.value);
                command("foreColor", e.target.value);
              }}
            />
          </label>
          <label className="flex items-center gap-1 text-xs" title="Tô nền chữ">
            {tool("Tô nền chữ", <Highlighter />, () => command("hiliteColor", mark))}
            <input
              type="color"
              aria-label="Chọn màu tô nền chữ"
              className="h-7 w-7 cursor-pointer rounded border p-0.5"
              value={mark}
              onChange={(e) => {
                setMark(e.target.value);
                command("hiliteColor", e.target.value);
              }}
            />
          </label>
          <select
            aria-label="Cỡ chữ của phần đang chọn"
            className="h-8 rounded border bg-background px-1 text-xs"
            value=""
            onChange={(e) => e.target.value && size(Number(e.target.value))}
          >
            <option value="">Cỡ chữ…</option>
            {SIZES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
          {tool("Gạch đầu dòng", <List />, () => toggleBullet("char"))}
          {tool("Đánh số 1. 2. 3.", <ListOrdered />, () => toggleBullet("1."))}
          <select
            aria-label="Kiểu đánh số"
            className="h-8 rounded border bg-background px-1 text-xs"
            value=""
            onChange={(e) =>
              e.target.value && setBullet(e.target.value as (typeof BULLET_NUMBERS)[number])
            }
          >
            <option value="">Kiểu số…</option>
            {BULLET_NUMBERS.map((n) => (
              <option key={n} value={n}>
                {NUM_NAMES[n]}
              </option>
            ))}
          </select>
          {tool("Giảm thụt lề", <IndentDecrease />, () => indent(-1))}
          {tool("Tăng thụt lề", <IndentIncrease />, () => indent(1))}
          <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
          {tool("Căn trái", <AlignLeft />, () => align("left"))}
          {tool("Căn giữa", <AlignCenter />, () => align("center"))}
          {tool("Căn phải", <AlignRight />, () => align("right"))}
          {tool("Căn đều hai bên", <AlignJustify />, () => align("justify"))}
          {tool("Xóa định dạng các đoạn đang chọn", <Eraser />, clear)}
        </div>
        <div
          ref={area}
          className="rich-edit min-h-48 flex-1 overflow-auto rounded-md border bg-white p-3 text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-primary"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Chữ có định dạng"
          style={{
            fontSize: `${base * EDIT_SCALE}px`,
            fontWeight: (el.bold ?? el.type === "title") ? 700 : 400,
            fontStyle: el.italic ? "italic" : "normal",
            textAlign: el.align ?? (el.type === "shape" ? "center" : "left"),
            ...(el.color ? { color: el.color } : {}),
          }}
          onKeyUp={keepSelection}
          onMouseUp={keepSelection}
          onInput={() => area.current && refreshLabels(area.current)}
          onBlur={keepSelection}
          onPaste={(e) => {
            // pasted text comes in plain, so outside formats never reach the lesson
            e.preventDefault();
            document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
          }}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button type="button" onClick={save}>
            Lưu
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
