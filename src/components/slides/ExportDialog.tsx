// "Xuất PDF / PowerPoint". PDF goes through the browser's own print window ("Lưu thành PDF"),
// so the letters stay sharp and nothing is sent anywhere.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileDown, Printer } from "lucide-react";
import type { SlideContent } from "@/lib/slides/types";
import { THEMES, applyTheme } from "@/lib/slides/theme";
import { MathText } from "../MathText";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { SlideCanvas } from "./SlideCanvas";
import { modelStills } from "./stills";

const PER_PAGE = [1, 2, 4, 6] as const;
type PerPage = (typeof PER_PAGE)[number];
const SHAPE: Record<PerPage, { cols: number; rows: number; landscape: boolean }> = {
  1: { cols: 1, rows: 1, landscape: true },
  2: { cols: 1, rows: 2, landscape: false },
  4: { cols: 2, rows: 2, landscape: true },
  6: { cols: 2, rows: 3, landscape: false },
};
const fileName = (t: string) =>
  t
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim() || "Bai giang";

export function ExportDialog({
  title,
  content,
  currentId,
  onClose,
}: {
  title: string;
  content: SlideContent;
  currentId: string | null;
  onClose: () => void;
}) {
  const [part, setPart] = useState("all");
  const [per, setPer] = useState<PerPage>(4);
  const [notes, setNotes] = useState(false);
  const [white, setWhite] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [stills, setStills] = useState<Map<string, string> | null>(null);
  const sheets = useRef<HTMLDivElement>(null);
  const slides = useMemo(
    () =>
      content.activities.flatMap((a) =>
        a.slides.filter(
          (s) => part === "all" || part === a.id || (part === "one" && s.id === currentId),
        ),
      ),
    [content, part, currentId],
  );
  const order = useMemo(
    () => new Map(content.activities.flatMap((a) => a.slides).map((s, i) => [s.id, i + 1])),
    [content],
  );
  // the lesson's colours taken off, to save ink; colours the teacher chose alone stay
  const themed = !!content.theme && content.theme.id !== THEMES[0]!.id;
  const paper = useMemo(() => {
    if (!themed || !white) return slides;
    const plain = new Map(
      applyTheme(content, {
        ...THEMES[0]!,
        ...(content.theme?.font ? { font: content.theme.font } : {}),
      })
        .activities.flatMap((a) => a.slides)
        .map((s) => [s.id, s]),
    );
    return slides.map((s) => plain.get(s.id) ?? s);
  }, [content, slides, themed, white]);
  const anyNotes = slides.some((s) => s.notes?.trim());
  const shape = SHAPE[per];
  const pages = useMemo(() => {
    const out = [];
    for (let i = 0; i < paper.length; i += per) out.push(paper.slice(i, i + per));
    return out;
  }, [paper, per]);

  // the sheets are on the page (out of sight) once the models have their pictures
  useEffect(() => {
    if (!stills) return;
    let stop = false;
    void (async () => {
      const images = Array.from(sheets.current?.querySelectorAll("img") ?? []);
      await Promise.race([
        Promise.all([
          document.fonts?.ready,
          ...images.map((i) => i.decode().catch(() => undefined)),
        ]),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
      await new Promise((r) => setTimeout(r, 200));
      if (stop) return;
      setBusy("");
      const was = document.title;
      document.title = fileName(title);
      window.print();
      document.title = was;
      setStills(null);
    })();
    return () => {
      stop = true;
    };
  }, [stills, title]);

  const print = async () => {
    setError("");
    setBusy("Đang chuẩn bị trang in…");
    try {
      setStills(await modelStills(slides, setBusy));
    } catch {
      setBusy("");
      setError("Không chuẩn bị được trang in, hãy thử lại");
    }
  };
  const powerpoint = async () => {
    setError("");
    setBusy("Đang tạo file PowerPoint…");
    try {
      const { exportPptx } = await import("./export-pptx");
      await exportPptx(fileName(title), slides, setBusy);
    } catch {
      setError("Không tạo được file PowerPoint, hãy thử lại");
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
        <DialogContent className="max-w-xl">
          <DialogTitle>Xuất bài giảng</DialogTitle>
          <DialogDescription>
            Mọi phần tử của slide đều hiện sẵn. Mô hình 3D, video, GeoGebra thành hình đứng yên.
          </DialogDescription>
          <label className="flex items-center gap-2 text-sm">
            Phần xuất
            <select
              className="entry-select !w-auto max-w-72"
              value={part}
              disabled={!!busy}
              onChange={(e) => setPart(e.target.value)}
            >
              <option value="all">Cả bài</option>
              <option value="one">Slide đang chọn</option>
              {content.activities.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title || "Hoạt động"}
                </option>
              ))}
            </select>
            <span className="text-muted-foreground">{slides.length} slide</span>
          </label>
          <section className="grid gap-3 rounded-md border p-3 text-sm">
            <b>PDF hoặc in ra giấy</b>
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Số slide một trang"
            >
              Số slide một trang
              {PER_PAGE.map((n) => (
                <Button
                  key={n}
                  size="sm"
                  variant={per === n ? "default" : "outline"}
                  aria-pressed={per === n}
                  onClick={() => setPer(n)}
                >
                  {n}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={numbers}
                  onChange={(e) => setNumbers(e.target.checked)}
                />
                Số slide
              </label>
              {themed && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={white}
                    onChange={(e) => setWhite(e.target.checked)}
                  />
                  Nền trắng cho đỡ tốn mực
                </label>
              )}
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={notes && anyNotes}
                  disabled={!anyNotes}
                  onChange={(e) => setNotes(e.target.checked)}
                />
                Kèm ghi chú của giáo viên
              </label>
            </div>
            <Button disabled={!!busy || !slides.length} onClick={() => void print()}>
              <Printer />
              Tạo {pages.length} trang A4
            </Button>
            <p className="text-xs text-muted-foreground">
              Trong cửa sổ in, chọn “Lưu dưới dạng PDF” để có file, hoặc chọn máy in.
            </p>
          </section>
          <section className="grid gap-3 rounded-md border p-3 text-sm">
            <b>PowerPoint (.pptx)</b>
            <p className="text-xs text-muted-foreground">
              Chữ, hình khối, bảng, ảnh sửa được trong PowerPoint. Ô chữ có công thức, đồ thị, bảng
              biến thiên thành ảnh. Hiệu ứng xuất hiện không mang theo.
            </p>
            <Button
              variant="outline"
              disabled={!!busy || !slides.length}
              onClick={() => void powerpoint()}
            >
              <FileDown />
              Tải file PowerPoint
            </Button>
          </section>
          {busy && (
            <p role="status" className="text-sm text-muted-foreground">
              {busy}
            </p>
          )}
          {error && <p className="error-note">{error}</p>}
        </DialogContent>
      </Dialog>
      {stills &&
        createPortal(
          <div ref={sheets} className="print-only slide-sheets" aria-hidden="true">
            <style>{`@page { size: A4 ${shape.landscape ? "landscape" : "portrait"}; margin: 8mm; }`}</style>
            {pages.map((page, i) => (
              <div
                key={i}
                className="slide-sheet"
                data-per={per}
                data-notes={(notes && anyNotes) || undefined}
                style={{ gridTemplateColumns: `repeat(${shape.cols}, minmax(0, 1fr))` }}
              >
                {page.map((s) => (
                  <div key={s.id} className="cell">
                    <SlideCanvas slide={s} step={999} lite stills={stills} />
                    {numbers && <span className="n">{order.get(s.id)}</span>}
                    {notes && s.notes && (
                      <div className="notes">
                        <MathText text={s.notes} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
