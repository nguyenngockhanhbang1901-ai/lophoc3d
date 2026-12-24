// "Lỗi của lớp": what the class lost points for, most students first, and one tap to a lesson that
// goes through it.
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ImageOff, Presentation, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { MarkingAiInput, MarkingAiResult } from "@/lib/marking/ai";
import type { Job, Paper } from "@/lib/marking/marking";
import {
  byPlace,
  lossesOf,
  marked,
  mistakesPrompt,
  placeOf,
  places,
  readMistakes,
  students,
  type Loss,
  type Mistake,
} from "@/lib/marking/mistakes";
import { mistakeLesson } from "@/lib/slides/mistake-slides";
import { newSlideLessonKey } from "@/lib/slides/model";
import { lessonMediaUploads } from "@/lib/slides/media.functions";
import { saveSlideLesson } from "@/lib/slides/storage";
import { ExamMath } from "../exam/ExamMath";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
interface Cut {
  blob: Blob;
  url: string;
  ratio: number;
}
/** The line of the paper a mark is about, with a little around it. */
async function cutOf(l: Loss, paper: Paper, photo: (path: string) => Promise<Blob>): Promise<Cut> {
  const m = l.mark!;
  const bmp = await createImageBitmap(await photo(paper.pages[m.page]!.path));
  const [W, H] = [bmp.width, bmp.height];
  const mid = (((m.y0 + m.y1) / 2) * H) as number;
  const h = Math.min(H, Math.max((m.y1 - m.y0) * H * 2.2, W * 0.13));
  const w = Math.min(W, Math.max((m.x1 - m.x0) * W * 1.35, W * 0.62));
  const x = Math.max(0, Math.min(W - w, ((m.x0 + m.x1) / 2) * W - w / 2));
  const y = Math.max(0, Math.min(H - h, mid - h / 2));
  const k = Math.min(1.6, 1300 / w);
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.getContext("2d")!.drawImage(bmp, x, y, w, h, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
  if (!blob) throw new Error("Không cắt được ảnh bài làm");
  return { blob, url: URL.createObjectURL(blob), ratio: c.height / c.width };
}

interface Row {
  m: Mistake;
  keep: boolean;
  /** which of the papers is shown as the example; -1: none */
  example: number;
}
const rowsOf = (l: Mistake[]): Row[] =>
  l.map((m, i) => ({
    m,
    keep: i < 6,
    // the head of the first page may show a name: such a place is only taken by hand
    example: m.losses.filter((x) => x.mark).findIndex((x) => x.mark!.page > 0 || x.mark!.y0 > 0.18),
  }));

export function MistakesDialog({
  jobId,
  job,
  papers,
  nameOf,
  photo,
  ask,
  hasKey,
  onClose,
}: {
  jobId: string;
  job: Job;
  papers: Paper[];
  nameOf: (paper: string) => string;
  photo: (path: string) => Promise<Blob>;
  ask: (q: Omit<MarkingAiInput, "apiKey">) => Promise<MarkingAiResult>;
  hasKey: boolean;
  onClose: () => void;
}) {
  const uploads = useServerFn(lessonMediaUploads);
  const losses = useMemo(() => lossesOf(job, papers), [job, papers]);
  const total = marked(papers).length;
  // the AI's last answer for exactly these losses is kept on this device, so opening again is free
  const memory = `lhs-loi-lop-${jobId}`;
  const prompt = useMemo(() => mistakesPrompt(losses), [losses]);
  const [rows, setRows] = useState<Row[]>(() => {
    try {
      const had = JSON.parse(localStorage.getItem(memory) ?? "null") as {
        q: string;
        a: string;
      } | null;
      const list = had?.q === prompt ? readMistakes(had.a, losses) : [];
      if (list.length) return rowsOf(list);
    } catch {
      /* private mode */
    }
    return rowsOf(byPlace(losses));
  });
  const [grouped, setGrouped] = useState(() => rows[0]?.m.id.startsWith("ai-") ?? false);
  const [solutions, setSolutions] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [made, setMade] = useState<string | null>(null);
  const [cuts, setCuts] = useState<Record<string, Cut | null>>({});
  const asked = useRef(new Set<string>());

  const lossFor = (r: Row): Loss | null =>
    r.example < 0 ? null : (r.m.losses.filter((l) => l.mark)[r.example] ?? null);
  const keyOf = (l: Loss) => `${l.paper}|${l.mark!.id}`;
  useEffect(() => {
    for (const r of rows.slice(0, 30)) {
      const l = lossFor(r);
      const p = l && papers.find((x) => x.id === l.paper);
      if (!l || !p || !p.pages[l.mark!.page] || asked.current.has(keyOf(l))) continue;
      asked.current.add(keyOf(l));
      cutOf(l, p, photo)
        .catch(() => null)
        .then((c) => setCuts((s) => ({ ...s, [keyOf(l)]: c })));
    }
  });
  const change = (i: number, next: Partial<Row>) =>
    setRows((l) => l.map((r, k) => (k === i ? { ...r, ...next } : r)));
  const edit = (i: number, m: Partial<Mistake>) =>
    setRows((l) => l.map((r, k) => (k === i ? { ...r, m: { ...r.m, ...m } } : r)));

  async function group() {
    setError("");
    setMade(null);
    setBusy("AI đang gom các lỗi giống nhau…");
    try {
      const r = await ask({ task: "mistakes", model: "careful", prompt, images: [] });
      if (r.error) throw new Error(r.error);
      const list = readMistakes(r.text, losses);
      if (!list.length) throw new Error("AI chưa gom được lỗi, hãy thử lại.");
      try {
        localStorage.setItem(memory, JSON.stringify({ q: prompt, a: r.text }));
      } catch {
        /* no room: asked again next time */
      }
      setRows(rowsOf(list));
      setGrouped(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }

  const kept = rows.filter((r) => r.keep);
  async function make() {
    setError("");
    setBusy("Đang tạo slide…");
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("Hãy đăng nhập lại");
      const pictures = kept.map((r) => {
        const l = lossFor(r);
        return l ? (cuts[keyOf(l)] ?? null) : null;
      });
      const have = pictures.filter((c): c is Cut => !!c);
      const { uploadLessonImages } = await import("../slides/media-files");
      const urls = have.length
        ? await uploadLessonImages(
            have.map((c) => c.blob),
            (files) => uploads({ data: { files } }),
          )
        : [];
      const { domMeasure } = await import("../slides/measure");
      const items = new Map(
        kept.flatMap((r) => r.m.losses.map((l) => [`${l.code}|${l.item.id}`, l] as const)),
      );
      const content = mistakeLesson(
        job.title,
        kept.map((r, i) => {
          const c = pictures[i];
          return {
            title: r.m.title,
            why: r.m.why,
            right: r.m.right,
            count: `${students(r.m)}/${total} em · ${places(r.m)}`,
            picture: c ? { src: urls[have.indexOf(c)]!, ratio: c.ratio } : null,
          };
        }),
        solutions
          ? [...items.values()]
              .filter((l) => l.item.steps?.length || l.item.solution?.trim())
              .slice(0, 20)
              .map((l) => ({
                title: placeOf(l.item) + (l.code ? ` (mã ${l.code})` : ""),
                lines: l.item.steps?.length
                  ? l.item.steps.map((s) => s.text)
                  : l.item.solution!.split("\n"),
              }))
          : [],
        domMeasure,
      );
      const key = newSlideLessonKey();
      await saveSlideLesson(supabase, data.user.id, {
        lesson_key: key,
        title: `Chữa bài: ${job.title}`.slice(0, 150),
        content,
      });
      setMade(key);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[94dvh] max-w-3xl flex-col gap-3">
        <DialogTitle>Lỗi của lớp</DialogTitle>
        <DialogDescription>
          {total} bài đã chấm theo đáp án.{" "}
          {grouped
            ? "Các lỗi giống nhau đã được gom lại."
            : "Đang xếp theo từng câu, từng bước mất điểm."}{" "}
          Tên học sinh chỉ thầy cô thấy, không đưa lên slide; thầy cô xem ảnh ví dụ có lộ tên không.
        </DialogDescription>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy || !hasKey || !losses.length}
            title={hasKey ? undefined : "Hãy nhập API key Gemini ở trang chấm trước"}
            onClick={() => void group()}
          >
            <Sparkles /> {grouped ? "Gom lại bằng AI" : "Gom lỗi giống nhau bằng AI"}
          </Button>
          {grouped && (
            <Button
              size="sm"
              variant="ghost"
              disabled={!!busy}
              onClick={() => {
                setRows(rowsOf(byPlace(losses)));
                setGrouped(false);
              }}
            >
              Xếp theo câu
            </Button>
          )}
          {busy && <span className="text-muted-foreground">{busy}</span>}
        </div>
        {error && <p className="error-note">{error}</p>}
        {!losses.length && (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Chưa có câu nào mất điểm, hoặc các bài được chấm bằng bút mà chưa ghi điểm từng câu.
          </p>
        )}
        <ol className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto pr-1">
          {rows.map((r, i) => {
            const l = lossFor(r);
            const cut = l ? cuts[keyOf(l)] : null;
            const marks = r.m.losses.filter((x) => x.mark).length;
            const n = students(r.m);
            return (
              <li
                key={r.m.id}
                className={`grid gap-2 rounded-lg border p-3 text-sm ${r.keep ? "" : "opacity-60"}`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4"
                    aria-label={`Đưa vào slide: ${r.m.title}`}
                    checked={r.keep}
                    onChange={(e) => change(i, { keep: e.target.checked })}
                  />
                  <Input
                    className="h-8 flex-1 font-semibold"
                    aria-label="Tên lỗi"
                    maxLength={160}
                    value={r.m.title}
                    onChange={(e) => edit(i, { title: e.target.value })}
                  />
                  <b className="shrink-0 text-red-700">
                    {n}/{total} em
                  </b>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-red-500"
                    style={{ width: `${(n / total) * 100}%` }}
                  />
                </div>
                {r.keep && (
                  <>
                    {l && cut !== undefined && (
                      <div className="grid gap-1">
                        {cut ? (
                          <img
                            src={cut.url}
                            alt="Ví dụ trong bài làm"
                            className="max-h-40 w-full rounded border bg-white object-contain"
                          />
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Không mở được ảnh bài làm.
                          </p>
                        )}
                        <div className="flex gap-2">
                          {marks > 1 && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => change(i, { example: (r.example + 1) % marks })}
                            >
                              <RefreshCw /> Ví dụ khác
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => change(i, { example: -1 })}
                          >
                            <ImageOff /> Không dùng ảnh
                          </Button>
                        </div>
                      </div>
                    )}
                    {!l && marks > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="justify-self-start"
                        onClick={() => change(i, { example: 0 })}
                      >
                        Thêm ảnh ví dụ
                      </Button>
                    )}
                    <Words label="Sai ở đâu" value={r.m.why} onChange={(why) => edit(i, { why })} />
                    <Words
                      label="Làm đúng"
                      value={r.m.right}
                      onChange={(right) => edit(i, { right })}
                    />
                  </>
                )}
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">
                    {places(r.m)} · xem {n} em
                  </summary>
                  {[...new Set(r.m.losses.map((x) => x.paper))].map(nameOf).join(", ")}
                </details>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap items-center gap-3 border-t pt-3 text-sm">
          <label className="mr-auto flex items-center gap-2">
            <input
              type="checkbox"
              checked={solutions}
              onChange={(e) => setSolutions(e.target.checked)}
            />
            Kèm lời giải đúng các câu này
          </label>
          {made && (
            <a
              className="font-semibold text-primary underline"
              href={`/soan-bai?lesson=${encodeURIComponent(made)}`}
              target="_blank"
              rel="noreferrer"
            >
              Mở slide vừa tạo
            </a>
          )}
          <Button disabled={!!busy || !kept.length} onClick={() => void make()}>
            <Presentation /> {made ? "Tạo lại" : `Tạo slide chữa bài (${kept.length} lỗi)`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Words with formulas: shown as they will look, a tap opens them for writing. */
function Words({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-1 sm:grid-cols-[5.5rem_1fr]">
      <span className="font-semibold">{label}</span>
      {open ? (
        <Textarea
          autoFocus
          rows={3}
          maxLength={1500}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setOpen(false)}
        />
      ) : (
        <button
          type="button"
          title="Bấm để sửa"
          className="whitespace-pre-wrap rounded px-1 text-left hover:bg-muted"
          onClick={() => setOpen(true)}
        >
          {value.trim() ? <ExamMath text={value} /> : <i>Bấm để viết</i>}
        </button>
      )}
    </div>
  );
}
