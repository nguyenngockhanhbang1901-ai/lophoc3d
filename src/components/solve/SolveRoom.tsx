// "Giải bài bằng AI": paste an exercise (words, LaTeX, Equation copied from Word, a screenshot) and
// get a worked solution, checked by a second Gemini. Nothing is stored.
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Copy, Download, ImagePlus, Sparkles, TriangleAlert, X } from "lucide-react";
import { AiKeyField } from "@/components/ai/KeyManager";
import { useHomeroomAi } from "@/components/homeroom/AiDraft";
import { ExamMath } from "@/components/exam/ExamMath";
import { ModelPick } from "@/components/gen/ModelPick";
import { photosFrom, type Photo } from "@/components/marking/photos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FREE, freeGemini, StoppedError, type FreeModel } from "@/lib/ai/gemini-free";
import { rowsOf, numberOf, texJson } from "@/lib/exam/similar";
import { fromLatex } from "@/lib/latex/site-text";
import { carriedQuestion, wordClipboard } from "@/lib/solve/paste";
import {
  COMPARE_SYSTEM,
  comparePrompt,
  HOW,
  readSolved,
  solvedBlocks,
  solvedText,
  solveSystem,
  type Compared,
  type How,
  type Solved,
} from "@/lib/solve/solve";

const MAX_PHOTOS = 6;
const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const base64 = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done((r.result as string).split(",")[1]!);
    r.onerror = () => fail(new Error("Không đọc được ảnh"));
    r.readAsDataURL(blob);
  });

export function SolveRoom() {
  const ai = useHomeroomAi();
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [how, setHow] = useState<How>("steps");
  const [wish, setWish] = useState("");
  const [model, setModel] = useState<FreeModel | null>(null);
  const [compare, setCompare] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [list, setList] = useState<Solved[]>([]);
  const [by, setBy] = useState<FreeModel | null>(null);
  const [checks, setChecks] = useState<Map<number, Compared>>(new Map());
  const [checker, setChecker] = useState<FreeModel | null>(null);
  const [copied, setCopied] = useState(false);
  const stop = useRef(false);
  const result = useRef<HTMLDivElement>(null);
  const gemini = useMemo(() => freeGemini(ai.apiKey), [ai.apiKey]);

  useEffect(() => {
    const t = carriedQuestion();
    if (t) setText(t);
    return () => {
      stop.current = true;
    };
  }, []);
  const held = useRef(photos);
  held.current = photos;
  useEffect(() => () => held.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  async function add(files: File[]) {
    if (!files.length) return;
    setError("");
    try {
      const got = await photosFrom(files, () => undefined, MAX_PHOTOS);
      setPhotos((old) => {
        const all = [...old, ...got];
        all.slice(MAX_PHOTOS).forEach((p) => URL.revokeObjectURL(p.url));
        if (all.length > MAX_PHOTOS) setError(`Mỗi lần gửi tối đa ${MAX_PHOTOS} ảnh.`);
        return all.slice(0, MAX_PHOTOS);
      });
    } catch (e) {
      setError(message(e));
    }
  }

  async function solve() {
    if (!ai.apiKey.trim()) return setError("Hãy nhập API key Gemini trước.");
    if (!text.trim() && !photos.length) return setError("Hãy dán đề bài hoặc thêm ảnh trước.");
    stop.current = false;
    setError("");
    setList([]);
    setChecks(new Map());
    setChecker(null);
    setBusy("AI đang giải…");
    const stopped = () => stop.current;
    try {
      const images = await Promise.all(photos.map((p) => base64(p.blob)));
      const reply = await gemini.ask({
        task: "solve",
        plain: true,
        system: solveSystem(how),
        prompt: [
          text.trim() ? `ĐỀ BÀI:\n${text.trim()}` : "Đề bài ở các ảnh kèm theo.",
          text.trim() && images.length ? "Có ảnh kèm theo đề." : "",
          wish.trim() ? `Yêu cầu thêm: ${wish.trim()}` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
        images,
        model,
        onStatus: setBusy,
        stopped,
      });
      const got = readSolved(reply.text);
      if (!got.length) throw new Error("AI chưa giải được. Hãy thử lại.");
      setList(got);
      setBy(reply.model);
      requestAnimationFrame(() =>
        result.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
      if (compare && how !== "hint") {
        setBusy("Bản AI khác đang giải lại để đối chiếu…");
        try {
          const second = await gemini.ask({
            task: "check",
            system: COMPARE_SYSTEM,
            prompt: comparePrompt(got),
            images,
            avoid: [reply.model],
            onStatus: (t) => setBusy(`Đối chiếu kết quả. ${t}`),
            stopped,
          });
          setChecks(
            new Map(
              rowsOf(texJson(second.text)).map((r, i) => [
                numberOf(r["so"], i),
                {
                  same: r["giong"] === true,
                  answer: fromLatex(`${r["ket_qua"] ?? ""}`),
                  why: fromLatex(`${r["vi_sao"] ?? ""}`),
                },
              ]),
            ),
          );
          setChecker(second.model);
        } catch (e) {
          // the solution itself is there
          if (!(e instanceof StoppedError)) setError(`Chưa đối chiếu được: ${message(e)}`);
        }
      }
    } catch (e) {
      if (!(e instanceof StoppedError)) setError(message(e));
    } finally {
      setBusy("");
    }
  }

  async function word() {
    try {
      const { writeDocx } = await import("@/lib/latex/docx");
      const r = writeDocx(solvedBlocks("LỜI GIẢI", list), { title: "Lời giải" });
      const url = URL.createObjectURL(
        new Blob([r.file as BlobPart], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "Loi giai.docx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError(message(e));
    }
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-4">
      <div>
        <h1 className="text-2xl font-bold text-[color:var(--site-navy)]">Giải bài bằng AI</h1>
        <p className="text-sm text-muted-foreground">
          Dán đề bài hoặc ảnh chụp đề, AI giải từng bước. Dán được nhiều bài một lần.
        </p>
      </div>
      <section
        className="grid gap-3 rounded-xl border bg-card p-4"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void add([...e.dataTransfer.files]);
        }}
      >
        <label className="grid gap-1 text-sm">
          Đề bài
          <Textarea
            rows={7}
            value={text}
            maxLength={20_000}
            placeholder={
              "Dán câu hỏi vào đây (Ctrl + V). Nhận chữ, LaTeX, công thức Equation chép từ Word và ảnh chụp màn hình."
            }
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
              const words = wordClipboard(e.clipboardData.getData("text/html"));
              // Word puts a picture of the text beside the text: the words are better
              if (words !== null) {
                e.preventDefault();
                const el = e.currentTarget;
                const [a, b] = [el.selectionStart, el.selectionEnd];
                setText((t) => t.slice(0, a) + words + t.slice(b));
              } else if (files.length && !e.clipboardData.getData("text/plain").trim()) {
                e.preventDefault();
                void add(files);
              }
            }}
          />
        </label>
        {text.includes("$") && (
          <details className="rounded-lg border bg-muted/30 p-2 text-sm">
            <summary className="cursor-pointer text-muted-foreground">Xem đề có công thức</summary>
            <ExamMath text={text} className="mt-2" />
          </details>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {photos.map((p, i) => (
            <span key={p.url} className="relative">
              <img src={p.url} alt={`Ảnh ${i + 1}`} className="h-20 rounded border bg-white" />
              <button
                type="button"
                aria-label={`Bỏ ảnh ${i + 1}`}
                className="absolute -right-2 -top-2 rounded-full border bg-background p-0.5"
                onClick={() => {
                  URL.revokeObjectURL(p.url);
                  setPhotos((l) => l.filter((x) => x !== p));
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </span>
          ))}
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted">
            <ImagePlus className="h-4 w-4" />
            Thêm ảnh hoặc PDF
            <input
              type="file"
              className="sr-only"
              accept="image/*,application/pdf"
              multiple
              onChange={(e) => {
                void add([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1 text-sm">Cách giải</legend>
          {(Object.keys(HOW) as How[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={how === k}
              onClick={() => setHow(k)}
              className={`rounded-full border px-4 py-2 text-sm font-medium ${how === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
            >
              {HOW[k]}
            </button>
          ))}
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            Yêu cầu thêm (không bắt buộc)
            <Input
              value={wish}
              maxLength={500}
              placeholder="Ví dụ: giải bằng hai cách"
              onChange={(e) => setWish(e.target.value)}
            />
          </label>
          <ModelPick
            label="Bản AI"
            apiKey={ai.apiKey}
            value={model}
            disabled={!!busy}
            onChange={setModel}
          />
        </div>
        {how !== "hint" && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={compare}
              onChange={(e) => setCompare(e.target.checked)}
            />
            Cho bản AI khác giải lại để đối chiếu kết quả
          </label>
        )}
        <AiKeyField />
        {error && (
          <p className="error-note" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {busy && (
            <p role="status" className="mr-auto text-sm text-muted-foreground">
              {busy}
            </p>
          )}
          {busy ? (
            <Button variant="outline" onClick={() => (stop.current = true)}>
              Dừng
            </Button>
          ) : (
            <Button onClick={() => void solve()}>
              <Sparkles />
              Giải bài
            </Button>
          )}
        </div>
      </section>

      {list.length > 0 && (
        <div ref={result} className="grid scroll-mt-20 gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto text-sm text-muted-foreground">
              {by && `Gemini ${FREE[by].name} giải`}
              {checker && `, ${FREE[checker].name} đối chiếu`}. AI vẫn có thể sai, hãy đọc lại trước
              khi dùng.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                navigator.clipboard.writeText(solvedText(list)).then(
                  () => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  },
                  () => setError("Trình duyệt không cho chép, hãy bôi đen rồi chép tay."),
                )
              }
            >
              <Copy />
              {copied ? "Đã chép" : "Chép lời giải"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void word()}>
              <Download />
              Tải Word
            </Button>
          </div>
          {list.map((s) => (
            <SolvedCard key={s.no} s={s} check={checks.get(s.no)} />
          ))}
        </div>
      )}
    </div>
  );
}

function SolvedCard({ s, check }: { s: Solved; check: Compared | undefined }) {
  return (
    <article className="grid gap-3 rounded-xl border bg-card p-4">
      <header className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-semibold">Bài {s.no}</h2>
        {s.type && <ExamMath text={s.type} className="text-sm text-muted-foreground" />}
      </header>
      {s.stem && <ExamMath text={s.stem} />}
      {s.warning && (
        <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <ExamMath text={s.warning} />
        </div>
      )}
      {s.solution && (
        <div className="rounded-lg border-l-4 border-l-primary/50 bg-muted/30 p-3">
          <h3 className="mb-1 text-sm font-semibold text-primary">Lời giải</h3>
          <ExamMath text={s.solution} className="grid gap-1.5" />
        </div>
      )}
      {s.cut && (
        <p className="text-sm text-amber-800">
          Lời giải bị ngắt giữa chừng. Hãy gửi ít bài hơn hoặc giải lại.
        </p>
      )}
      {s.answer && (
        <div className="flex flex-wrap items-baseline gap-2">
          <b>Đáp án:</b>
          <ExamMath text={s.answer} />
        </div>
      )}
      {check &&
        (check.same ? (
          <p className="inline-flex items-center gap-1 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> Bản AI khác giải lại ra cùng kết quả
          </p>
        ) : (
          <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
            <b>Bản AI khác ra kết quả khác, cần kiểm tra lại:</b>
            <ExamMath text={[check.answer, check.why].filter(Boolean).join("\n")} />
          </div>
        ))}
    </article>
  );
}
