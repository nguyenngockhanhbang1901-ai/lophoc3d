// Checking what Gemini read on one photo, line by line: the line cut from the photo, the text to
// correct, the formula as it will look. Every change is kept at once.
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Bot, Check, ChevronRight, Cpu, Loader2, RotateCcw, X } from "lucide-react";
import { MathText } from "@/components/MathText";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  approveRest,
  cropOf,
  editLine,
  type InkItem,
  type InkLine,
  type InkPhoto,
  type InkSum,
} from "@/lib/ink/ink";
import { readInk, saveInk } from "@/lib/ink/ink.functions";
import { letterScore, type Box, type InkModel } from "@/lib/ink/model";
import { linesOf, loadReader, readBoxes } from "./local-reader";
import { photoBlob } from "./export";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function InkReview({
  item,
  urlOf,
  readOne,
  canRead,
  model,
  plain = false,
  onSaved,
  onNext,
  onClose,
}: {
  item: InkItem;
  urlOf: (i: InkItem) => Promise<string>;
  readOne: (i: InkItem, onStatus: (s: string) => void) => Promise<InkPhoto>;
  canRead: boolean;
  model: InkModel;
  /** opened beside the marks: no Gemini, no next photo */
  plain?: boolean;
  onSaved: (key: string, s: InkSum) => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const read = useServerFn(readInk);
  const save = useServerFn(saveInk);
  const [photo, setPhoto] = useState<InkPhoto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [url, setUrl] = useState("");
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  /** what the teacher's own model reads on each line, beside what was checked */
  const [guess, setGuess] = useState<Record<string, string>>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef<InkPhoto | null>(null);

  useEffect(() => {
    let gone = false;
    setPhoto(null);
    setLoaded(false);
    setBmp(null);
    setError("");
    setStatus("");
    setGuess({});
    (async () => {
      try {
        const [p, u] = await Promise.all([read({ data: { key: item.key } }), urlOf(item)]);
        if (gone) return;
        setPhoto(p);
        latest.current = p;
        setCur(p?.lines.find((l) => l.state === "new")?.id ?? p?.lines[0]?.id ?? null);
        setUrl(u);
        setLoaded(true);
        const b = await photoBlob(u);
        if (gone) b.close();
        else setBmp(b);
      } catch (e) {
        if (!gone) {
          setError(message(e));
          setLoaded(true);
        }
      }
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.key]);
  useEffect(() => () => bmp?.close(), [bmp]);

  function keep(next: InkPhoto, now = false) {
    setPhoto(next);
    latest.current = next;
    window.clearTimeout(timer.current);
    const go = () => {
      timer.current = undefined;
      const p = latest.current;
      if (!p) return;
      setStatus("Đang lưu…");
      queue.current = queue.current
        .then(() => save({ data: { key: item.key, photo: p } }))
        .then((s) => {
          onSaved(item.key, s);
          setStatus("Đã lưu");
        })
        .catch((e) => setError(`Chưa lưu được: ${message(e)}`));
    };
    if (now) go();
    else timer.current = window.setTimeout(go, 700);
  }
  // what is typed is kept when the dialog closes
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );
  function close() {
    if (timer.current) keep(latest.current!, true);
    onClose();
  }

  function mark(l: InkLine, state: InkLine["state"]) {
    if (!photo) return;
    const next = editLine(photo, l.id, { state });
    keep(next, true);
    if (state !== "new") {
      const after = next.lines.slice(
        next.lines.indexOf(next.lines.find((x) => x.id === l.id)!) + 1,
      );
      setCur(
        after.find((x) => x.state === "new")?.id ??
          next.lines.find((x) => x.state === "new")?.id ??
          null,
      );
    }
  }

  async function readAgain() {
    setReading(true);
    setError("");
    try {
      const p = await readOne(item, setStatus);
      setPhoto(p);
      latest.current = p;
      setCur(p.lines[0]?.id ?? null);
      setStatus(`Gemini đã đọc ${p.lines.length} dòng.`);
    } catch (e) {
      setError(message(e));
    } finally {
      setReading(false);
    }
  }

  /** No API: the model reads the lines found here, or the lines already there to compare. */
  async function readOwn() {
    if (!bmp) return;
    setReading(true);
    setError("");
    try {
      const { read } = await loadReader(model, setStatus);
      if (photo) {
        const got = await readBoxes(
          read,
          bmp,
          photo.lines.map((l) => l.box as Box),
          setStatus,
        );
        setGuess(Object.fromEntries(photo.lines.map((l, i) => [l.id, got[i] ?? ""])));
        setStatus("Mô hình riêng đã đọc xong, kết quả ở dưới mỗi dòng.");
        return;
      }
      const boxes = linesOf(bmp);
      if (!boxes.length) throw new Error("Không tìm thấy dòng chữ nào trên ảnh này.");
      const got = await readBoxes(read, bmp, boxes, setStatus);
      const next: InkPhoto = {
        src: item.src,
        path: item.path,
        title: [item.title, item.sub].filter(Boolean).join(" · ").slice(0, 200),
        at: Date.now(),
        by: `riêng: ${model.repo}`.slice(0, 40),
        lines: boxes.map((box, i) => ({
          id: `l${i + 1}`,
          box,
          text: got[i] ?? "",
          math: /\$/.test(got[i] ?? ""),
          state: "new" as const,
        })),
        note: "",
      };
      setCur(next.lines[0]?.id ?? null);
      keep(next, true);
      setStatus(`Mô hình riêng đã đọc ${boxes.length} dòng.`);
    } catch (e) {
      setError(message(e));
    } finally {
      setReading(false);
    }
  }

  const left = photo?.lines.filter((l) => l.state === "new").length ?? 0;

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="flex h-[94vh] max-w-[96vw] flex-col gap-3 p-4 sm:max-w-[96vw]">
        <DialogTitle className="pr-8">
          {photo?.title || [item.title, item.sub].filter(Boolean).join(" · ")}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Duyệt chữ Gemini đọc trên ảnh bài làm
        </DialogDescription>
        {!loaded ? (
          <p className="text-muted-foreground">Đang mở ảnh…</p>
        ) : (
          <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="min-h-0 overflow-auto rounded border bg-muted">
              {url && (
                <div className="relative">
                  <img src={url} alt="Ảnh bài làm" className="block w-full" />
                  {photo?.lines.map((l) => (
                    <button
                      type="button"
                      key={l.id}
                      title={l.text}
                      onClick={() => setCur(l.id)}
                      className={`absolute border-2 ${
                        l.id === cur
                          ? "border-blue-600 bg-blue-500/15"
                          : l.state === "ok"
                            ? "border-green-600/70"
                            : l.state === "skip"
                              ? "border-gray-400/60"
                              : "border-amber-500/80"
                      }`}
                      style={{
                        top: `${l.box[0] / 10}%`,
                        left: `${l.box[1] / 10}%`,
                        height: `${(l.box[2] - l.box[0]) / 10}%`,
                        width: `${(l.box[3] - l.box[1]) / 10}%`,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
            <div className="flex min-h-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {photo ? (
                  <span>
                    {photo.lines.length} dòng · còn {left} dòng chờ duyệt · đọc bởi {photo.by}
                  </span>
                ) : (
                  <span>
                    {plain
                      ? "Chưa có chữ AI đọc cho ảnh này. Bài chấm từ nay trở đi mới có."
                      : "Gemini chưa đọc ảnh này."}
                  </span>
                )}
                <span className="text-muted-foreground">{status}</span>
              </div>
              {photo?.note && (
                <p className="text-sm text-amber-700">Gemini ghi chú: {photo.note}</p>
              )}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {photo?.lines.map((l) => (
                  <LineRow
                    key={l.id}
                    line={l}
                    bmp={bmp}
                    active={l.id === cur}
                    onFocus={() => setCur(l.id)}
                    onText={(text) => keep(editLine(photo, l.id, { text }))}
                    onMark={(s) => mark(l, s)}
                    guess={guess[l.id]}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-2 border-t pt-2">
                {photo && left > 0 && (
                  <Button onClick={() => keep(approveRest(photo), true)}>
                    <Check />
                    Duyệt {left} dòng còn lại
                  </Button>
                )}
                {!plain && (
                  <Button variant="outline" onClick={readAgain} disabled={reading || !canRead}>
                    {reading ? <Loader2 className="animate-spin" /> : <Bot />}
                    {photo ? "Cho Gemini đọc lại" : "Cho Gemini đọc ảnh này"}
                  </Button>
                )}
                {(!plain || photo) && (
                  <Button variant="outline" onClick={readOwn} disabled={reading || !bmp}>
                    {reading ? <Loader2 className="animate-spin" /> : <Cpu />}
                    {photo ? "So với mô hình riêng" : "Đọc bằng mô hình riêng"}
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() => {
                    if (timer.current) keep(latest.current!, true);
                    onNext();
                  }}
                >
                  {plain ? "Xong" : "Ảnh chờ duyệt tiếp theo"}
                  {!plain && <ChevronRight />}
                </Button>
              </div>
              {photo && (
                <p className="text-xs text-muted-foreground">
                  Sửa chữ cho đúng như học sinh viết (kể cả chỗ sai), công thức để trong $…$.
                  Ctrl+Enter = duyệt dòng đang sửa. Dòng mờ, bị cắt hoặc không phải chữ viết tay thì
                  bấm Bỏ.{" "}
                  {photo.via === "grading"
                    ? "Chữ này AI đọc lúc chấm bài: khi bạn duyệt điểm, các dòng chưa bấm Bỏ được tính là đúng."
                    : "Đọc lại sẽ thay các dòng đã duyệt của ảnh này."}
                </p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function LineRow({
  line,
  bmp,
  active,
  onFocus,
  onText,
  onMark,
  guess,
}: {
  line: InkLine;
  bmp: ImageBitmap | null;
  active: boolean;
  onFocus: () => void;
  onText: (t: string) => void;
  onMark: (s: InkLine["state"]) => void;
  guess?: string | undefined;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !bmp) return;
    const r = cropOf(line.box, bmp.width, bmp.height);
    c.width = r.w;
    c.height = r.h;
    c.getContext("2d")?.drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  }, [bmp, line.box]);
  useEffect(() => {
    if (active) box.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div
      ref={box}
      className={`space-y-1 rounded border p-2 ${active ? "border-blue-600" : ""} ${
        line.state === "ok" ? "bg-green-50" : line.state === "skip" ? "opacity-50" : ""
      }`}
      onClick={onFocus}
    >
      <div className="overflow-x-auto bg-white">
        <canvas ref={canvas} className="block max-h-24 max-w-none" style={{ height: "auto" }} />
      </div>
      <Textarea
        value={line.text}
        rows={1}
        className="min-h-9 font-mono text-sm"
        onFocus={onFocus}
        onChange={(e) => onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onMark("ok");
          }
        }}
      />
      {line.math && (
        <div className="overflow-x-auto text-sm">
          <MathText text={line.text} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={line.state === "ok" ? "default" : "outline"}
          onClick={() => onMark("ok")}
        >
          <Check />
          Đúng
        </Button>
        <Button size="sm" variant="outline" onClick={() => onMark("skip")}>
          <X />
          Bỏ
        </Button>
        {line.state !== "new" && (
          <Button size="sm" variant="ghost" onClick={() => onMark("new")}>
            <RotateCcw />
            Duyệt lại
          </Button>
        )}
        {line.fixed && <span className="text-xs text-muted-foreground">đã sửa</span>}
      </div>
    </div>
  );
}
