// "Đọc đề": Gemini turns an exercise (text or a photo) into commands; the teacher looks them over,
// puts right what is wrong, and only then is the figure drawn. One request per press.
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ImagePlus, Loader2, Sparkles, TriangleAlert, X } from "lucide-react";
import { AiKeyField } from "@/components/ai/KeyManager";
import { ExamMath } from "@/components/exam/ExamMath";
import { useHomeroomAi } from "@/components/homeroom/AiDraft";
import { photosFrom, type Photo } from "@/components/marking/photos";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { freeGemini, StoppedError } from "@/lib/ai/gemini-free";
import { PROBLEM_SYSTEM, problemPrompt, readProblem, tryLines } from "@/lib/lab3d/problem";
import { kept, type Line } from "@/lib/lab3d/session";

const MOST = 2;
const base64 = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done((r.result as string).split(",")[1]!);
    r.onerror = () => fail(new Error("Không đọc được ảnh"));
    r.readAsDataURL(blob);
  });

export function ProblemDialog({
  onClose,
  onBuild,
}: {
  onClose: () => void;
  onBuild: (lines: Line[]) => void;
}) {
  const ai = useHomeroomAi();
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [lines, setLines] = useState<string | null>(null);
  const [left, setLeft] = useState<string[]>([]);
  const stop = useRef(false);
  const held = useRef(photos);
  held.current = photos;
  useEffect(
    () => () => {
      stop.current = true;
      held.current.forEach((p) => URL.revokeObjectURL(p.url));
    },
    [],
  );
  const steps = useMemo(() => (lines === null ? [] : tryLines(lines)), [lines]);
  const good = kept(steps);
  const bad = steps.filter((s) => s.error).length;

  async function add(files: File[]) {
    if (!files.length) return;
    setError("");
    try {
      const got = await photosFrom(files, () => undefined, MOST);
      setPhotos((old) => {
        const all = [...old, ...got];
        all.slice(MOST).forEach((p) => URL.revokeObjectURL(p.url));
        return all.slice(0, MOST);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được ảnh");
    }
  }
  async function read() {
    if (!ai.apiKey.trim()) return setError("Hãy nhập API key Gemini trước.");
    if (!text.trim() && !photos.length) return setError("Hãy dán đề bài hoặc thêm ảnh trước.");
    stop.current = false;
    setError("");
    setBusy("Gemini đang đọc đề…");
    try {
      const reply = await freeGemini(ai.apiKey).ask({
        // the models with hundreds of free requests a day, so grading keeps its own
        task: "sort",
        system: PROBLEM_SYSTEM,
        prompt: problemPrompt(text, photos.length),
        images: await Promise.all(photos.map((p) => base64(p.blob))),
        onStatus: setBusy,
        stopped: () => stop.current,
      });
      const got = readProblem(reply.text);
      if (!got)
        throw new Error("Gemini chưa đọc được đề này. Hãy chụp rõ hơn hoặc gõ đề rồi thử lại.");
      setLines(got.lines.join("\n"));
      setLeft(got.left);
    } catch (e) {
      if (!(e instanceof StoppedError))
        setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
    } finally {
      setBusy("");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="max-h-[92dvh] max-w-2xl overflow-y-auto"
        onPaste={(e) => {
          const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
          if (files.length && !busy) {
            e.preventDefault();
            void add(files);
          }
        }}
      >
        <DialogTitle>Đọc đề bài thành hình</DialogTitle>
        <DialogDescription>
          Gemini chỉ đổi đề thành các lệnh dựng. Bạn xem lại, sửa nếu cần, rồi bấm Dựng hình.
        </DialogDescription>
        <AiKeyField />
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="Dán hoặc gõ đề bài vào đây, hoặc dán ảnh chụp đề (Ctrl+V)"
          aria-label="Đề bài"
        />
        <div className="flex flex-wrap items-center gap-2">
          {photos.map((p) => (
            <span key={p.url} className="relative">
              <img src={p.url} alt="Ảnh đề bài" className="h-20 rounded border" />
              <button
                type="button"
                className="absolute -right-2 -top-2 rounded-full border bg-card p-0.5"
                aria-label="Bỏ ảnh"
                onClick={() => {
                  URL.revokeObjectURL(p.url);
                  setPhotos((all) => all.filter((x) => x !== p));
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </span>
          ))}
          {photos.length < MOST ? (
            <Button variant="outline" asChild>
              <label className="cursor-pointer">
                <ImagePlus /> Thêm ảnh đề
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    void add([...(e.target.files ?? [])]);
                    e.target.value = "";
                  }}
                />
              </label>
            </Button>
          ) : null}
          <Button className="ml-auto" onClick={() => void read()} disabled={!!busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {lines === null ? "Đọc đề" : "Đọc lại"}
          </Button>
        </div>
        {busy ? (
          <p className="text-sm text-muted-foreground" role="status">
            {busy}
          </p>
        ) : null}
        {error ? (
          <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : null}
        {lines !== null ? (
          <div className="grid gap-2">
            <label className="grid gap-1 text-sm font-semibold">
              Các lệnh dựng (mỗi dòng một lệnh, sửa được)
              <Textarea
                value={lines}
                onChange={(e) => setLines(e.target.value)}
                rows={Math.min(12, lines.split("\n").length + 1)}
                className="font-normal"
              />
            </label>
            <ul className="grid gap-1 text-sm">
              {steps.map((s, i) => (
                <li key={i} className="flex items-start gap-2">
                  {s.error ? (
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                  )}
                  <span className={s.error ? "text-amber-800" : ""}>
                    <ExamMath text={s.error ? `${s.t}: ${s.say}` : s.say} />
                  </span>
                </li>
              ))}
            </ul>
            {left.length ? (
              <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Gemini chưa đổi được thành lệnh: {left.join("; ")}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-end gap-3">
              {bad ? (
                <span className="text-sm text-muted-foreground">
                  {bad} dòng chưa chạy được sẽ bỏ qua
                </span>
              ) : null}
              <Button onClick={() => onBuild(good)} disabled={!good.length}>
                Dựng hình
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
