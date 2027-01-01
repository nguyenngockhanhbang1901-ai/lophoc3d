// Bài tập về nhà — the student's side: the list of homework given to them, and one homework:
// objective questions answered on screen (saved at once), essay questions answered by taking a
// photo of the written work, question by question, until the closing time.
import { sameLinks } from "@/lib/homework/photo-links";
import { PhotoThumb } from "./PhotoThumb";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Camera, ChevronLeft, Clock, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addMyHomeworkPhoto,
  myHomework,
  openMyHomework,
  removeMyHomeworkPhoto,
  saveMyHomeworkAnswer,
} from "@/lib/homework/homework.functions";
import type { MyHwItem, MyHwQuestion, MyHwView } from "@/lib/homework/homework.server";
import { HW_STATE_LABEL, MAX_PHOTO_BYTES, MAX_PHOTOS_PER_QUESTION } from "@/lib/homework/homework";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import { ExamMath, OptionMediaView, QuestionMediaView } from "@/components/exam/ExamMath";

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

const when = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
});
const fmtWhen = (iso: string) => when.format(new Date(iso));
const fmtMark = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** The same photo with a long side of 480 px (about 25 KB), for lists where it is shown in small. */
function smallCopy(from: HTMLCanvasElement): string {
  const c = document.createElement("canvas");
  const k = Math.min(1, 480 / Math.max(from.width, from.height));
  c.width = Math.max(1, Math.round(from.width * k));
  c.height = Math.max(1, Math.round(from.height * k));
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(from, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}

/** A phone photo made small enough to send (long side 1600 px, JPEG), still readable. */
async function shrinkPhoto(file: File): Promise<{ dataUrl: string; smallUrl: string }> {
  if (!file.type.startsWith("image/")) throw new Error("Hãy chụp hoặc chọn một ảnh");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Không đọc được ảnh này"));
      i.src = url;
    });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Trình duyệt không xử lý được ảnh");
    for (const side of [1600, 1280, 1024]) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.round(img.naturalWidth * k);
      canvas.height = Math.round(img.naturalHeight * k);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const q of [0.82, 0.7, 0.6]) {
        const data = canvas.toDataURL("image/jpeg", q);
        if ((data.length * 3) / 4 <= MAX_PHOTO_BYTES * 0.95)
          return { dataUrl: data, smallUrl: smallCopy(canvas) };
      }
    }
    throw new Error("Ảnh quá lớn");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function StudentHomeworkList({
  token,
  initial = null,
}: {
  token: string;
  /** open this one straight away ("Sửa bài" pressed on an exam) */
  initial?: string | null;
}) {
  const load = useServerFn(myHomework);
  const [list, setList] = useState<MyHwItem[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(initial);
  const refresh = useCallback(async () => {
    try {
      setList(await load({ data: { token } }));
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }, [load, token]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (open)
    return (
      <StudentHomeworkView
        token={token}
        id={open}
        onBack={() => {
          setOpen(null);
          void refresh();
        }}
      />
    );
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!list) return <p className="text-muted-foreground">Đang tải…</p>;
  if (!list.length)
    return (
      <p className="rounded-lg border bg-card p-6 text-center text-muted-foreground">
        Chưa có bài tập về nhà nào.
      </p>
    );
  return (
    <div className="grid gap-3">
      {list.map((h) => {
        const late = h.state === "open" && h.done < h.total;
        return (
          <button
            key={h.id}
            type="button"
            onClick={() => setOpen(h.id)}
            className="rounded-lg border bg-card p-4 text-left hover:border-primary"
          >
            <div className="flex flex-wrap items-center gap-2">
              <b>{h.title}</b>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  h.state === "open"
                    ? "bg-emerald-100 text-emerald-900"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {HW_STATE_LABEL[h.state]}
              </span>
              {h.teacherScore !== null && (
                <span className="ml-auto font-bold text-primary">
                  Điểm {fmtMark(h.teacherScore)}
                </span>
              )}
            </div>
            <p className={`mt-1 text-sm ${late ? "text-amber-700" : "text-muted-foreground"}`}>
              <Clock className="mr-1 inline size-3.5" />
              Hạn nộp {fmtWhen(h.closesAt)} · {h.correction ? "Đã sửa" : "Đã làm"} {h.done}/
              {h.total} câu
              {h.back ? ` · Đã chấm: đúng ${h.back.right}/${h.back.total} câu` : ""}
              {h.objectiveScore !== null ? ` · Trắc nghiệm ${fmtMark(h.objectiveScore)} điểm` : ""}
            </p>
            {h.back?.redo && (
              <p className="mt-1 text-sm font-semibold text-amber-700">
                Em được gửi lại câu sai đến {fmtWhen(h.back.redo)}
              </p>
            )}
          </button>
        );
      })}
    </div>
  );
}

function StudentHomeworkView({
  token,
  id,
  onBack,
}: {
  token: string;
  id: string;
  onBack: () => void;
}) {
  const load = useServerFn(openMyHomework);
  const [view, setView] = useState<MyHwView | null>(null);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const v = await load({ data: { token, id } });
      setView({ ...v, items: v.items.map((x) => ({ ...x, photos: sameLinks(x.photos) })) });
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }, [load, token, id]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // the page notices the closing time by itself
  useEffect(() => {
    const until = view?.state === "open" ? view.closesAt : view?.back?.redo;
    if (!until) return;
    const ms = new Date(until).getTime() - Date.now();
    if (ms <= 0 || ms > 2 ** 31 - 1) return;
    const t = window.setTimeout(() => void refresh(), ms + 500);
    return () => window.clearTimeout(t);
  }, [view, refresh]);

  const open = view?.state === "open";
  return (
    <div className="space-y-3">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ChevronLeft /> Danh sách bài tập
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!view ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : (
        <>
          <div className="rounded-lg border bg-card p-4">
            <h2 className="text-lg font-semibold">{view.title}</h2>
            <p className={`text-sm ${open ? "text-emerald-700" : "text-muted-foreground"}`}>
              {open
                ? view.correction
                  ? `Đây là ${view.items.length} câu em làm sai trong bài thi. Em làm lại từng câu ra vở, viết đủ lời giải, rồi bấm “Gửi bài” ở câu đó để chụp ảnh. Hạn nộp ${fmtWhen(view.closesAt)}.`
                  : `Hạn nộp ${fmtWhen(view.closesAt)}. Câu trắc nghiệm được lưu ngay khi chọn; câu tự luận bấm “Gửi bài” để chụp ảnh bài làm của câu đó.`
                : view.back?.redo
                  ? `Đã đóng bài lúc ${fmtWhen(view.closesAt)}. Chỉ gửi lại được các câu chưa đúng.`
                  : `Đã đóng bài lúc ${fmtWhen(view.closesAt)}, không gửi thêm được.`}
            </p>
            {view.back && (
              <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-950">
                <b>
                  Thầy cô đã chấm: đúng {view.back.right}/{view.back.total} câu.
                </b>{" "}
                {view.back.redo
                  ? `Em xem nhận xét ở từng câu, làm lại các câu chưa đúng rồi gửi ảnh mới trước ${fmtWhen(view.back.redo)}.`
                  : view.back.right < view.back.total
                    ? "Em xem nhận xét ở từng câu để sửa lại."
                    : ""}
              </p>
            )}
            {view.note && <p className="mt-1 text-sm">Lời nhắn của thầy cô: {view.note}</p>}
            {(view.teacherScore !== null || view.teacherNote || view.objectiveScore !== null) && (
              <div className="mt-2 rounded bg-primary/10 px-3 py-2 text-sm">
                {view.teacherScore !== null && (
                  <b className="mr-3 text-primary">Điểm: {fmtMark(view.teacherScore)}</b>
                )}
                {view.objectiveScore !== null && (
                  <span className="mr-3">Phần trắc nghiệm: {fmtMark(view.objectiveScore)}/10</span>
                )}
                {view.teacherNote && <ExamMath text={`Nhận xét: ${view.teacherNote}`} />}
              </div>
            )}
          </div>
          <ol className="grid gap-3">
            {view.items.map((it, i) => (
              <HomeworkQuestion
                key={it.question.id}
                token={token}
                hwId={view.id}
                n={i + 1}
                item={it}
                open={open || !!it.back?.redo}
                onChanged={refresh}
              />
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

const BACK: Record<NonNullable<MyHwQuestion["back"]>["verdict"], string> = {
  right: "Đúng",
  partly: "Đúng một phần",
  wrong: "Chưa đúng",
  unclear: "Thầy cô chưa đọc được bài, em gửi lại",
  other: "Ảnh không phải bài làm của câu này",
  missing: "Em chưa gửi câu này",
};
const BACK_TONE: typeof BACK = {
  right: "border-emerald-400",
  partly: "border-amber-400",
  wrong: "border-red-400",
  unclear: "border-violet-400",
  other: "border-violet-400",
  missing: "",
};

function HomeworkQuestion({
  token,
  hwId,
  n,
  item,
  open,
  onChanged,
}: {
  token: string;
  hwId: string;
  n: number;
  item: MyHwQuestion;
  open: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const saveAnswer = useServerFn(saveMyHomeworkAnswer);
  const addPhoto = useServerFn(addMyHomeworkPhoto);
  const removePhoto = useServerFn(removeMyHomeworkPhoto);
  const q = item.question;
  const [answer, setAnswer] = useState(item.answer ?? "");
  const [text, setText] = useState(item.answer ?? "");
  const [photos, setPhotos] = useState(item.photos);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  async function send(next: string | null) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await saveAnswer({ data: { token, id: hwId, questionId: q.id, answer: next } });
      setAnswer(next ?? "");
      setSaved(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function upload(files: FileList | null) {
    const list = Array.from(files ?? []).slice(
      0,
      MAX_PHOTOS_PER_QUESTION - photos.filter((p) => !p.old).length,
    );
    if (!list.length) return;
    setBusy(true);
    setError("");
    try {
      for (const f of list) {
        const sent = await shrinkPhoto(f);
        const p = await addPhoto({ data: { token, id: hwId, questionId: q.id, ...sent } });
        setPhotos((x) => [...x, p]);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      if (camera.current) camera.current.value = "";
      if (gallery.current) gallery.current.value = "";
    }
  }

  const kept = photos.filter((p) => !p.old);
  const tone =
    item.share === null
      ? item.back
        ? BACK_TONE[item.back.verdict]
        : ""
      : item.share === 1
        ? "border-emerald-400"
        : item.share > 0
          ? "border-amber-400"
          : "border-red-400";
  const done = q.kind === "essay" ? kept.length > 0 : !!answer;

  return (
    <li className={`rounded-lg border-2 bg-card p-3 ${tone}`}>
      <div className={item.fix ? "flex flex-wrap items-center gap-1.5" : "flex gap-1.5"}>
        <b className="shrink-0">{item.fix ? item.fix.label : `Câu ${n}`}.</b>
        <div className={item.fix ? "order-last w-full" : "min-w-0 flex-1"}>
          <ExamMath text={q.stem} />
          <QuestionMediaView media={q.media} />
        </div>
        {done && (
          <span className="shrink-0 text-xs text-emerald-700">✓ đã {item.fix ? "gửi" : "làm"}</span>
        )}
      </div>
      {item.fix && (
        <div className="mt-2 text-sm">
          <div className="grid gap-1.5">
            {[...item.fix.options, ...item.fix.statements].map((t, i) => (
              <div key={i} className="flex gap-2">
                <b>
                  {item.fix!.options.length ? `${OPTION_LETTERS[i]}.` : `${STATEMENT_LETTERS[i]})`}
                </b>
                <span className="min-w-0">
                  <ExamMath text={t} />
                  <OptionMediaView media={item.fix!.optionMedia[i] ?? null} />
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-amber-900">{item.fix.mistake}</p>
        </div>
      )}

      {item.back && (
        <div className="mt-2 rounded bg-muted/50 px-2 py-1.5 text-sm">
          <b>{BACK[item.back.verdict]}</b>
          {item.back.note && <ExamMath text={item.back.note} className="whitespace-pre-line" />}
        </div>
      )}

      {q.kind === "mcq" && (
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {q.options.map((o, i) => {
            const letter = OPTION_LETTERS[i]!;
            const chosen = answer === letter;
            return (
              <button
                key={i}
                type="button"
                disabled={!open || busy}
                onClick={() => void send(letter)}
                className={`flex gap-2 rounded-md border p-2 text-left text-sm ${
                  chosen ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted"
                } ${item.key === letter ? "ring-2 ring-emerald-500" : ""}`}
              >
                <b>{letter}.</b>
                <span className="min-w-0">
                  <ExamMath text={o} />
                  <OptionMediaView media={q.optionMedia?.[i] ?? null} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {q.kind === "tf" && (
        <div className="mt-2 grid gap-1.5">
          {q.statements.map((s, i) => {
            const cur = (answer || "----")[i];
            const pick = (v: "D" | "S") => {
              const chars = [...(answer || "----")];
              chars[i] = cur === v ? "-" : v;
              const next = chars.join("");
              void send(/[DS]/.test(next) ? next : null);
            };
            return (
              <div key={i} className="flex items-center gap-2 rounded-md border p-2 text-sm">
                <b>{STATEMENT_LETTERS[i]})</b>
                <span className="min-w-0 flex-1">
                  <ExamMath text={s} />
                  <OptionMediaView media={q.optionMedia?.[i] ?? null} />
                </span>
                {(["D", "S"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={!open || busy}
                    onClick={() => pick(v)}
                    className={`h-8 w-9 rounded border font-semibold ${
                      cur === v
                        ? "border-primary bg-primary text-primary-foreground"
                        : "hover:bg-muted"
                    }`}
                  >
                    {v === "D" ? "Đ" : "S"}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {q.kind === "short" && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Input
            className="max-w-xs"
            value={text}
            disabled={!open || busy}
            inputMode={q.numeric ? "decimal" : "text"}
            onChange={(e) => {
              setText(e.target.value);
              setSaved(false);
            }}
            placeholder="Nhập đáp số"
            aria-label={`Câu trả lời câu ${n}`}
          />
          {open && (
            <Button
              size="sm"
              disabled={busy || text.trim() === answer}
              onClick={() => void send(text.trim() ? text.trim() : null)}
            >
              Lưu
            </Button>
          )}
        </div>
      )}

      {q.kind === "essay" && (
        <div className="mt-2">
          {photos.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {photos.map((p) => (
                <div key={p.id} className="relative">
                  <a href={p.url} target="_blank" rel="noreferrer">
                    <PhotoThumb
                      photo={p}
                      alt="Ảnh bài làm"
                      className={`h-28 w-auto rounded border object-cover ${p.old ? "opacity-50" : ""}`}
                    />
                  </a>
                  {p.old && <span className="block text-xs text-muted-foreground">Bài cũ</span>}
                  {open && !p.old && (
                    <button
                      type="button"
                      aria-label="Xóa ảnh"
                      disabled={busy}
                      className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-destructive shadow"
                      onClick={() => {
                        if (!window.confirm("Xóa ảnh này?")) return;
                        setBusy(true);
                        void removePhoto({ data: { token, id: hwId, photoId: p.id } })
                          .then(() => setPhotos((x) => x.filter((y) => y.id !== p.id)))
                          .catch((e) => setError(message(e)))
                          .finally(() => setBusy(false));
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {open ? (
            kept.length < MAX_PHOTOS_PER_QUESTION ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={camera}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => void upload(e.target.files)}
                />
                <input
                  ref={gallery}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => void upload(e.target.files)}
                />
                <Button disabled={busy} onClick={() => camera.current?.click()}>
                  {busy ? <Loader2 className="animate-spin" /> : <Camera />}
                  {item.back?.redo && !kept.length
                    ? "Gửi bài làm lại"
                    : photos.length
                      ? "Gửi thêm ảnh câu này"
                      : item.fix
                        ? "Gửi bài câu này"
                        : `Gửi bài câu ${n}`}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => gallery.current?.click()}
                >
                  <ImagePlus /> Chọn ảnh có sẵn
                </Button>
                <span className="text-xs text-muted-foreground">
                  Chỉ chụp phần bài làm của câu {item.fix ? "này" : n}; tối đa{" "}
                  {MAX_PHOTOS_PER_QUESTION} ảnh.
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Đã đủ {MAX_PHOTOS_PER_QUESTION} ảnh cho câu này.
              </p>
            )
          ) : !photos.length ? (
            <p className="text-sm text-destructive">Không gửi bài câu này.</p>
          ) : null}
        </div>
      )}

      {item.key && (
        <p className="mt-2 text-sm text-emerald-700">
          Đáp án: <b>{item.key}</b>
        </p>
      )}
      {item.explanation && (
        <div className="mt-1 rounded bg-muted/50 p-2 text-sm">
          <b>Lời giải: </b>
          <ExamMath text={item.explanation} />
        </div>
      )}
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
      {saved && !error && <p className="mt-1 text-xs text-emerald-700">Đã lưu</p>}
    </li>
  );
}
