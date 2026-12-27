// "PDF sang Word", in two ways. On this computer: letters and strokes are taken out of the PDF and
// the formulas put together from where they stand (rebuild.ts), nothing leaves the browser. With
// Gemini, for scans and photos: it copies each page as LaTeX, a second one looks for mistakes.
// Either way the words are compared with those inside the PDF, figures are cut out of the page, and
// the result is a Word file with Equations or MathType formulas.
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileUp,
  LoaderCircle,
  Shuffle,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { ModelPick } from "@/components/gen/ModelPick";
import { AiKeyField } from "@/components/ai/KeyManager";
import { useHomeroomAi } from "@/components/homeroom/AiDraft";
import { FREE, freeGemini, StoppedError, type FreeModel } from "@/lib/ai/gemini-free";
import type { Drawn } from "@/lib/latex/docx";
import { figuresIn, parseLatex, type Block, type Figure } from "@/lib/latex/parse";
import { carryPaper } from "@/lib/mix/carry";
import { brokenFormulas } from "@/lib/pdfword/formulas";
import {
  applyFix,
  applyFixes,
  blockText,
  compareWords,
  emptyOptions,
  fitBox,
  joinPages,
  namesIn,
  pageList,
  placePictures,
  PROOF_SYSTEM,
  proofPrompt,
  READ_SYSTEM,
  readFixes,
  readPage,
  readPrompt,
  type Box,
  type Doubts,
  type Fix,
} from "@/lib/pdfword/pdfword";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { BlockView } from "./BlockView";
import { openPdf, openPhotos, type Source, type SourcePage } from "./pdf-source";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_PAGES = 40;
const MAX_LOCAL = 200;
/** Fewer letters than this on a page: it is a picture. */
const FEW = 25;
type Way = "local" | "ai";
const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

interface Page {
  n: number;
  state: "wait" | "read" | "proof" | "done" | "error";
  error?: string;
  source?: SourcePage;
  tex: string;
  boxes: Map<string, Box>;
  /** small pictures of the figures, for the screen */
  shots: Map<string, string>;
  /** a figure the reader passed over, put at the end of the page */
  added: number;
  /** read on this computer: signs the PDF does not name, letters without a place */
  unknown: number;
  lost: number;
  local: boolean;
  by?: FreeModel;
  proofBy?: FreeModel;
  fixes: Fix[];
}
const newPage = (n: number): Page => ({
  n,
  state: "wait",
  tex: "",
  boxes: new Map(),
  shots: new Map(),
  added: 0,
  unknown: 0,
  lost: 0,
  local: false,
  fixes: [],
});

const blocksOf = (tex: string): Block[] => parseLatex(tex, { solutions: true }).blocks;
interface Look {
  blocks: Block[];
  doubts: Doubts | null;
  broken: string[];
  empty: number;
}
function lookAt(p: Page): Look {
  const blocks = blocksOf(p.tex);
  return {
    blocks,
    // read on this computer every letter is followed to its place, so there is nothing to compare
    doubts: p.source?.text && !p.local ? compareWords(p.source.text, blockText(blocks)) : null,
    broken: brokenFormulas(blocks),
    empty: emptyOptions(blocks),
  };
}

export function PdfToWord() {
  const ai = useHomeroomAi();
  const go = useNavigate();
  const gemini = useMemo(() => freeGemini(ai.apiKey), [ai.apiKey]);
  const [source, setSource] = useState<Source | null>(null);
  const [range, setRange] = useState("");
  const [model, setModel] = useState<FreeModel | null>(null);
  const [way, setWay] = useState<Way>("local");
  const [to, setTo] = useState<"equation" | "mathtype">("equation");
  const [proof, setProof] = useState(true);
  const [pages, setPages] = useState<Page[]>([]);
  const [status, setStatus] = useState<Record<"read" | "proof", string>>({ read: "", proof: "" });
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const stop = useRef(false);
  const held = useRef<{ source: Source | null; pages: Page[] }>({ source, pages });
  held.current = { source, pages };
  useEffect(
    () => () => {
      stop.current = true;
      held.current.source?.close();
      release(held.current.pages);
    },
    [],
  );

  const change = (n: number, fn: (p: Page) => Page) =>
    setPages((l) => l.map((p) => (p.n === n ? fn(p) : p)));

  async function choose(files: File[]) {
    if (!files.length || busy) return;
    setError("");
    setNote("");
    try {
      const pdf = files.find((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
      const photos = files.filter((f) => f.type.startsWith("image/"));
      if (!pdf && !photos.length)
        throw new Error("Hãy chọn một file PDF, hoặc ảnh chụp các trang.");
      const next = pdf
        ? await openPdf(pdf.name, new Uint8Array(await pdf.arrayBuffer()))
        : openPhotos(photos[0]!.name, photos);
      source?.close();
      release(pages);
      setPages([]);
      setRange("");
      // photos have no letters to take out
      if (!pdf) setWay("ai");
      setSource(next);
    } catch (e) {
      setError(message(e));
    }
  }

  async function shotsOf(src: Source, n: number, boxes: Map<string, Box>) {
    const names = [...boxes.keys()];
    const cut = await src.cut(
      n,
      names.map((k) => boxes.get(k)!),
    );
    return new Map(
      cut.map((d, i) => [
        names[i]!,
        URL.createObjectURL(new Blob([d.data as BlobPart], { type: `image/${d.type}` })),
      ]),
    );
  }

  async function readOne(src: Source, n: number): Promise<Page> {
    change(n, (p) => ({ ...p, state: "read" }));
    const page = await src.read(n);
    change(n, (p) => ({ ...p, source: page }));
    if (way === "local") {
      const { marks } = page;
      if (!marks || marks.glyphs.length < FEW)
        throw new Error(
          "Trang này là ảnh chụp hoặc scan, trong file không có chữ để lấy ra. Hãy chọn “Đọc bằng AI” rồi đọc lại trang.",
        );
      if (marks.glyphs.filter((g) => /VNI-/i.test(g.font)).length > marks.glyphs.length * 0.3)
        throw new Error(
          "Trang này dùng phông VNI cũ, đọc trên máy sẽ sai dấu. Hãy chọn “Đọc bằng AI” rồi đọc lại trang.",
        );
      const { rebuildPage } = await import("@/lib/pdfword/rebuild");
      const r = rebuildPage(marks, n);
      const done: Page = {
        ...newPage(n),
        state: "done",
        local: true,
        source: page,
        tex: r.tex,
        boxes: r.boxes,
        shots: await shotsOf(src, n, r.boxes),
        unknown: r.unknown,
        lost: r.lost,
      };
      change(n, () => done);
      return done;
    }
    const reply = await gemini.ask({
      task: "read",
      plain: true,
      system: READ_SYSTEM,
      prompt: readPrompt(n, src.pages, page.text),
      images: [page.picture],
      model,
      onStatus: (t) => setStatus((s) => ({ ...s, read: `Trang ${n}: ${t}` })),
      stopped: () => stop.current,
    });
    const got = readPage(reply.text, n);
    if (!got.tex) throw new Error("AI không chép được trang này.");
    const fitted = new Map([...got.boxes].map(([k, b]) => [k, fitBox(page.ink, b)]));
    const { boxes, lost } = placePictures(fitted, page.pictures);
    let tex = got.tex;
    lost.forEach((b, i) => {
      const name = `p${n}-them${i + 1}`;
      boxes.set(name, b);
      tex += `\n\n\\begin{center}\\includegraphics{${name}}\\end{center}`;
    });
    const done: Page = {
      ...newPage(n),
      state: proof ? "proof" : "done",
      source: page,
      tex,
      boxes,
      shots: await shotsOf(src, n, boxes),
      added: lost.length,
      by: reply.model,
    };
    change(n, () => done);
    return done;
  }
  async function proofOne(p: Page) {
    const { doubts, broken } = lookAt(p);
    const reply = await gemini.ask({
      task: "proof",
      plain: true,
      system: PROOF_SYSTEM,
      prompt: proofPrompt(p.tex, doubts, broken),
      images: [p.source!.picture],
      avoid: p.by ? [p.by] : [],
      onStatus: (t) => setStatus((s) => ({ ...s, proof: `Soát trang ${p.n}: ${t}` })),
      stopped: () => stop.current,
    });
    const r = applyFixes(
      p.tex,
      readFixes(reply.text),
      FREE[reply.model].strong,
      doubts ? p.source!.text : null,
    );
    change(p.n, (x) => ({ ...x, ...r, state: "done", proofBy: reply.model }));
  }

  async function run(list: number[]) {
    if (!source) return;
    if (way === "ai" && !ai.apiKey.trim()) return setError("Hãy nhập API key Gemini trước.");
    if (!list.length) return setError("Không có trang nào như vậy.");
    const most = way === "ai" ? MAX_PAGES : MAX_LOCAL;
    if (list.length > most)
      return setError(`Mỗi lần chuyển tối đa ${most} trang. Hãy ghi các trang cần chuyển.`);
    stop.current = false;
    setError("");
    setNote("");
    setBusy(true);
    setPages((old) => {
      const kept = old.filter((p) => p.state === "done" && !list.includes(p.n));
      release(old.filter((p) => !kept.includes(p)));
      return [...kept, ...list.map(newPage)].sort((a, b) => a.n - b.n);
    });
    // reading and proofreading use different models, so they go on side by side
    let proofs: Promise<void> = Promise.resolve();
    try {
      for (const n of list) {
        try {
          const p = await readOne(source, n);
          if (proof && way === "ai")
            proofs = proofs.then(() =>
              proofOne(p).catch((e) =>
                change(n, (x) => ({
                  ...x,
                  state: "done",
                  error: e instanceof StoppedError ? "" : `Chưa soát lại được: ${message(e)}`,
                })),
              ),
            );
        } catch (e) {
          if (e instanceof StoppedError) throw e;
          change(n, (x) => ({ ...x, state: "error", error: message(e) }));
          // without quota or a working key the next page will fail as well
          if ((e as Error).name === "QuotaError" || /API key|khóa/i.test(message(e))) throw e;
        }
      }
    } catch (e) {
      if (!(e instanceof StoppedError)) setError(message(e));
    }
    await proofs;
    setPages((l) => l.map((p) => (p.state === "read" ? { ...p, state: "wait" } : p)));
    setStatus({ read: "", proof: "" });
    setBusy(false);
  }

  async function write(kind: "equation" | "mathtype") {
    if (!source) return null;
    setWriting(true);
    setError("");
    try {
      const ready = pages.filter((p) => p.tex);
      const blocks = blocksOf(joinPages(ready.map((p) => p.tex)));
      const used = figuresIn(blocks);
      const pictures = new Map<Figure, Drawn>();
      for (const p of ready) {
        const mine = used.filter((f) => f.kind === "file" && p.boxes.has(f.name));
        const drawn = await source.cut(
          p.n,
          mine.map((f) => p.boxes.get((f as { name: string }).name)!),
        );
        mine.forEach((f, i) => pictures.set(f, drawn[i]!));
      }
      const { writeDocx } = await import("@/lib/latex/docx");
      const name = source.name.replace(/\.[a-z]+$/i, "");
      const made = writeDocx(blocks, { pictures, marks: true, title: name });
      if (kind === "equation" || !made.formulas) return { name, ...made, mathtype: 0 };
      const { convertDocx } = await import("@/lib/docconv/convert");
      const { drawFormulas } = await import("./draw-formulas");
      const r = await convertDocx(made.file, "mathtype", {
        latex: false,
        // MathType sets fractions and sums in full size, on a line of text too
        draw: (list) =>
          drawFormulas(
            list.map((a) => ({ ...a, display: true })),
            setNote,
          ),
        onProgress: setNote,
      });
      return {
        name,
        ...made,
        file: r.file,
        mathtype: made.formulas - r.failed,
      };
    } catch (e) {
      setError(message(e));
      return null;
    } finally {
      setWriting(false);
    }
  }
  async function download() {
    const r = await write(to);
    if (!r) return;
    const url = URL.createObjectURL(new Blob([r.file as BlobPart], { type: DOCX }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${r.name}.docx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setNote(
      `Đã tạo file Word: ${r.mathtype ? `${r.mathtype} công thức MathType` : `${r.formulas} công thức Equation`}, ${r.pictures} hình, ${r.tables} bảng.` +
        (r.mathtype && r.mathtype < r.formulas
          ? ` ${r.formulas - r.mathtype} công thức vẫn để Equation.`
          : "") +
        (r.failed.length ? ` Còn ${r.failed.length} công thức chưa chuyển được, để chữ đỏ.` : ""),
    );
  }
  async function mix() {
    const r = await write("equation");
    if (!r) return;
    carryPaper(`${r.name}.docx`, r.file);
    void go({ to: "/tron-de" });
  }

  const finished = pages.filter((p) => p.state === "done").length;
  const left = pages.filter((p) => p.state === "wait" || p.state === "error").map((p) => p.n);
  return (
    <section className="grid gap-5">
      <div className="grid gap-4 rounded-lg border bg-card p-5">
        <div>
          <h2 className="text-lg font-semibold">PDF sang Word</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Công thức thành Equation hoặc MathType sửa được, bảng thành bảng Word, hình cắt từ trang
            gốc.
          </p>
        </div>
        <fieldset className="grid gap-2 sm:grid-cols-2" disabled={busy}>
          <legend className="mb-1 text-sm font-medium">Cách đọc</legend>
          {(
            [
              [
                "local",
                "Đọc trên máy, không cần AI",
                "Cho PDF xuất từ Word, MathType, LaTeX. Nhanh, không cần API key, file không gửi đi đâu.",
              ],
              [
                "ai",
                "Đọc bằng AI (Gemini)",
                "Cho PDF scan, ảnh chụp. Cần API key, các trang được gửi cho Google.",
              ],
            ] as const
          ).map(([k, name, about]) => (
            <label
              key={k}
              className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${way === k ? "border-primary bg-primary/5" : ""}`}
            >
              <input
                type="radio"
                name="pdf-way"
                className="mt-1"
                checked={way === k}
                onChange={() => setWay(k)}
              />
              <span>
                <b className="block">{name}</b>
                <span className="text-muted-foreground">{about}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label
          className="grid cursor-pointer justify-items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center hover:bg-muted"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void choose([...e.dataTransfer.files]);
          }}
        >
          <FileUp className="h-7 w-7 text-primary" />
          <b className="break-all">
            {source ? `${source.name} (${source.pages} trang)` : "Chọn file PDF hoặc thả vào đây"}
          </b>
          <span className="text-sm text-muted-foreground">
            {source ? "Bấm để chọn file khác" : "Hoặc chọn nhiều ảnh chụp, mỗi ảnh một trang"}
          </span>
          <input
            type="file"
            className="sr-only"
            accept="application/pdf,.pdf,image/*"
            multiple
            disabled={busy}
            onChange={(e) => {
              void choose([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        {source && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Trang cần chuyển
              <Input
                value={range}
                disabled={busy}
                placeholder={`Tất cả ${source.pages} trang, hoặc ví dụ: 1-4, 7`}
                onChange={(e) => setRange(e.target.value)}
              />
            </label>
            {way === "ai" && (
              <ModelPick
                label="Bản AI đọc trang"
                apiKey={ai.apiKey}
                value={model}
                disabled={busy}
                onChange={setModel}
              />
            )}
          </div>
        )}
        {way === "ai" && (
          <>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={proof}
                disabled={busy}
                onChange={(e) => setProof(e.target.checked)}
              />
              Cho bản AI khác so lại từng trang với bản gốc và sửa chỗ sai (nên bật; mỗi trang tốn
              thêm 1 lượt)
            </label>
            <AiKeyField />
          </>
        )}
        {error && (
          <p className="error-note" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {busy && (
            <div role="status" className="mr-auto text-sm text-muted-foreground">
              {[status.read, status.proof].filter(Boolean).map((t) => (
                <p key={t}>{t}</p>
              ))}
            </div>
          )}
          {busy ? (
            <Button variant="outline" onClick={() => (stop.current = true)}>
              Dừng
            </Button>
          ) : (
            <>
              {pages.length > 0 && left.length > 0 && (
                <Button variant="outline" onClick={() => void run(left)}>
                  Làm tiếp {left.length} trang còn lại
                </Button>
              )}
              <Button
                disabled={!source}
                onClick={() => source && void run(pageList(range, source.pages))}
              >
                <Sparkles />
                {finished ? "Chuyển lại từ đầu" : "Chuyển sang Word"}
              </Button>
            </>
          )}
        </div>
      </div>

      {finished > 0 && (
        <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3 shadow-sm">
          <p className="mr-auto text-sm" role="status">
            {note ||
              `Xong ${finished}/${pages.length} trang. Xem lại các chỗ tô vàng rồi tải file.`}
          </p>
          <label className="flex items-center gap-2 text-sm">
            Công thức
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={to}
              disabled={writing}
              onChange={(e) => setTo(e.target.value as typeof to)}
            >
              <option value="equation">Equation</option>
              <option value="mathtype">MathType</option>
            </select>
          </label>
          <Button variant="outline" disabled={busy || writing} onClick={() => void mix()}>
            <Shuffle />
            Đem đi trộn đề
          </Button>
          <Button disabled={busy || writing} onClick={() => void download()}>
            {writing ? <LoaderCircle className="animate-spin" /> : <Download />}
            Tải file Word
          </Button>
        </div>
      )}
      {pages.map((p) => (
        <PageCard
          key={p.n}
          p={p}
          busy={busy}
          onChange={(fn) => change(p.n, fn)}
          onAgain={() => void run([p.n])}
          onBox={async (name, box) => {
            if (!source) return;
            const fresh = await shotsOf(source, p.n, new Map([[name, box]]));
            change(p.n, (x) => {
              const old = x.shots.get(name);
              if (old) URL.revokeObjectURL(old);
              return {
                ...x,
                boxes: new Map(x.boxes).set(name, box),
                shots: new Map(x.shots).set(name, fresh.get(name)!),
                tex: namesIn(x.tex).includes(name)
                  ? x.tex
                  : `${x.tex}\n\n\\begin{center}\\includegraphics{${name}}\\end{center}`,
              };
            });
          }}
        />
      ))}
    </section>
  );
}
function release(list: readonly Page[]) {
  for (const p of list) {
    if (p.source) URL.revokeObjectURL(p.source.url);
    p.shots.forEach((u) => URL.revokeObjectURL(u));
  }
}

const STATE = {
  wait: "Chưa làm",
  read: "Đang đọc",
  proof: "Đang soát lại",
  done: "Xong",
  error: "Chưa được",
} as const;

function PageCard({
  p,
  busy,
  onChange,
  onAgain,
  onBox,
}: {
  p: Page;
  busy: boolean;
  onChange: (fn: (p: Page) => Page) => void;
  onAgain: () => void;
  onBox: (name: string, box: Box) => Promise<void>;
}) {
  const [edit, setEdit] = useState(false);
  /** the figure whose frame is being drawn again */
  const [frame, setFrame] = useState<string | null>(null);
  const look = useMemo(() => (p.tex ? lookAt(p) : null), [p]);
  const doubt = useMemo(() => new Set(look?.doubts?.extra ?? []), [look]);
  const waiting = p.fixes.filter((f) => !f.done);
  const done = p.fixes.filter((f) => f.done);
  const unread = p.tex.includes("[?]");
  const clean =
    p.state === "done" &&
    look &&
    !doubt.size &&
    !look.doubts?.missing.length &&
    !look.broken.length &&
    !look.empty &&
    !waiting.length &&
    !unread &&
    !p.lost &&
    !p.added &&
    !p.error;
  return (
    <article className="grid gap-3 rounded-lg border bg-card p-4">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">Trang {p.n}</h3>
        <span className="text-sm text-muted-foreground">
          {STATE[p.state]}
          {p.local && ", đọc trên máy"}
          {p.by && `, ${FREE[p.by].name} đọc`}
          {p.proofBy && `, ${FREE[p.proofBy].name} soát`}
        </span>
        {clean && (
          <span className="inline-flex items-center gap-1 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            {look.doubts ? "Chữ khớp với PDF" : "Không thấy chỗ đáng ngờ"}
          </span>
        )}
        <span className="ml-auto flex gap-2">
          {p.tex && (
            <Button size="sm" variant="outline" aria-pressed={edit} onClick={() => setEdit(!edit)}>
              {edit ? "Xong sửa" : "Sửa nội dung"}
            </Button>
          )}
          {(p.state === "done" || p.state === "error") && (
            <Button size="sm" variant="outline" disabled={busy} onClick={onAgain}>
              Đọc lại trang
            </Button>
          )}
        </span>
      </header>
      {p.error && <p className="error-note">{p.error}</p>}
      {look && p.state === "done" && !clean && (
        <div className="grid gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="flex items-center gap-2 font-medium">
            <TriangleAlert className="h-4 w-4 shrink-0" />
            Cần xem lại
          </p>
          {doubt.size > 0 && <p>Từ không có trong PDF (tô vàng): {[...doubt].join(", ")}</p>}
          {!!look.doubts?.missing.length && (
            <p>Từ có trong PDF, chưa thấy trong bản chép: {look.doubts.missing.join(", ")}</p>
          )}
          {look.broken.length > 0 && <p>Công thức viết hỏng: {look.broken.join(" ; ")}</p>}
          {look.empty > 0 && (
            <p>
              Có {look.empty} phương án trống, có thể AI bỏ sót hình. Bấm “Thêm hình” rồi khoanh
              lại.
            </p>
          )}
          {unread && (
            <p>
              {p.local
                ? "File PDF không cho biết vài kí hiệu là gì, chỗ đó ghi là [?]."
                : "Có chỗ AI không đọc được, ghi là [?]."}
            </p>
          )}
          {p.lost > 0 && (
            <p>Còn {p.lost} chữ hoặc số chưa xếp được vào đâu, hãy so lại với trang gốc.</p>
          )}
          {p.added > 0 && (
            <p>
              Có {p.added} hình AI bỏ sót, đã thêm vào cuối trang. Hãy đưa về đúng chỗ trong Word
              hoặc ở “Sửa nội dung”.
            </p>
          )}
          {waiting.map((f) => (
            <div key={f.from} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 break-words">
                Bản soát đề nghị đổi <code>{f.from}</code> thành <code>{f.to}</code>
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange((x) => {
                    const next = applyFix(x.tex, f);
                    return {
                      ...x,
                      tex: next ?? x.tex,
                      fixes: x.fixes.filter((g) => g !== f),
                    };
                  })
                }
              >
                Đổi
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onChange((x) => ({ ...x, fixes: x.fixes.filter((g) => g !== f) }))}
              >
                Giữ nguyên
              </Button>
            </div>
          ))}
        </div>
      )}
      {done.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            Bản soát đã sửa {done.length} chỗ
          </summary>
          <ul className="mt-1 grid gap-1">
            {done.map((f) => (
              <li key={f.from} className="break-words">
                <del>{f.from}</del> → <b>{f.to}</b>
              </li>
            ))}
          </ul>
        </details>
      )}
      {p.source && (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="grid content-start gap-2">
            <PageImage
              page={p.source}
              boxes={p.boxes}
              frame={frame}
              onDraw={(b) => {
                const name = frame!;
                setFrame(null);
                void onBox(name, b);
              }}
            />
            {p.state === "done" && (
              <div className="flex flex-wrap gap-2 text-sm">
                {[...p.boxes.keys()].map((k, i) => (
                  <Button
                    key={k}
                    size="sm"
                    variant={frame === k ? "default" : "outline"}
                    onClick={() => setFrame(frame === k ? null : k)}
                  >
                    Cắt lại hình {i + 1}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setFrame(`p${p.n}-tay${p.boxes.size + 1}`)}
                >
                  Thêm hình
                </Button>
                {frame && <p className="w-full">Kéo một khung quanh hình trên trang.</p>}
              </div>
            )}
          </div>
          <div className="min-w-0 rounded border bg-white p-3 text-[15px] text-black">
            {edit ? (
              <Textarea
                aria-label={`Nội dung LaTeX của trang ${p.n}`}
                className="min-h-[60vh] font-mono text-sm"
                value={p.tex}
                onChange={(e) => {
                  const tex = e.target.value;
                  onChange((x) => ({ ...x, tex }));
                }}
              />
            ) : look ? (
              <BlockView blocks={look.blocks} pictures={p.shots} doubt={doubt} />
            ) : (
              <p className="text-muted-foreground">Đang đọc trang…</p>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

function PageImage({
  page,
  boxes,
  frame,
  onDraw,
}: {
  page: SourcePage;
  boxes: ReadonlyMap<string, Box>;
  frame: string | null;
  onDraw: (b: Box) => void;
}) {
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null);
  const [now, setNow] = useState<Box | null>(null);
  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  };
  return (
    <div
      className={`relative select-none border bg-white ${frame ? "cursor-crosshair touch-none" : ""}`}
      onPointerDown={(e) => {
        if (!frame) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setFrom(at(e));
        setNow(null);
      }}
      onPointerMove={(e) => {
        if (!from) return;
        const p = at(e);
        setNow({
          x: Math.min(p.x, from.x),
          y: Math.min(p.y, from.y),
          w: Math.abs(p.x - from.x),
          h: Math.abs(p.y - from.y),
        });
      }}
      onPointerUp={() => {
        if (now && now.w > 0.02 && now.h > 0.01) onDraw(now);
        setFrom(null);
        setNow(null);
      }}
    >
      <img src={page.url} alt="Trang gốc" className="block w-full" draggable={false} />
      {[...boxes].map(([k, b], i) => (
        <Frame key={k} b={b} label={`${i + 1}`} strong={frame === k} />
      ))}
      {now && <Frame b={now} label="" strong />}
    </div>
  );
}
const Frame = ({ b, label, strong }: { b: Box; label: string; strong: boolean }) => (
  <span
    className={`pointer-events-none absolute border-2 ${strong ? "border-red-600" : "border-primary/60"}`}
    style={{
      left: `${b.x * 100}%`,
      top: `${b.y * 100}%`,
      width: `${b.w * 100}%`,
      height: `${b.h * 100}%`,
    }}
  >
    {label && (
      <span className="absolute left-0 top-0 bg-primary px-1 text-xs text-white">{label}</span>
    )}
  </span>
);
