// "AI tạo câu tương tự": new questions from one of the bank, checked by a second solving, read and
// ticked by the teacher, then saved into the same dạng toán.
import { useRef, useState } from "react";
import { CheckCircle2, Sparkles, TriangleAlert } from "lucide-react";
import { AiKeyField } from "@/components/ai/KeyManager";
import { useHomeroomAi } from "@/components/homeroom/AiDraft";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { freeGemini, type FreeModel } from "@/lib/ai/gemini-free";
import type { QuestionBody, QuestionRow } from "@/lib/exam/questions";
import {
  CHECK_SYSTEM,
  checkPrompt,
  readCheck,
  readSimilar,
  SIMILAR_SYSTEM,
  similarPrompt,
  type Checked,
  type NewQuestion,
} from "@/lib/exam/similar";
import { QuestionView } from "./ExamMath";

/** The picture as a JPEG the AI can read; none for a 3D model. */
export async function pictureOf(body: QuestionBody): Promise<string[]> {
  if (body.media?.kind !== "image") return [];
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = body.media.src;
    await img.decode();
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth || 800, img.naturalHeight || 600));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round((img.naturalWidth || 800) * k));
    c.height = Math.max(1, Math.round((img.naturalHeight || 600) * k));
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return [c.toDataURL("image/jpeg", 0.85).split(",")[1]!];
  } catch {
    return [];
  }
}

export function SimilarQuestions({
  question,
  lesson,
  onClose,
  onSave,
}: {
  question: QuestionRow;
  lesson: string;
  onClose: () => void;
  /** false: not saved, the dialog stays */
  onSave: (list: QuestionBody[]) => Promise<boolean>;
}) {
  const ai = useHomeroomAi();
  const [count, setCount] = useState(3);
  const [wishes, setWishes] = useState("");
  const [list, setList] = useState<(NewQuestion & { check: Checked; keep: boolean })[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const closed = useRef(false);

  async function make() {
    if (!ai.apiKey.trim()) return setError("Hãy nhập API key Gemini trước.");
    setError("");
    const gemini = freeGemini(ai.apiKey);
    let writer: FreeModel | null = null;
    const ask = async (
      task: "write" | "check",
      system: string,
      prompt: string,
      images: string[],
      what: string,
    ) => {
      const reply = await gemini.ask({
        task,
        system,
        prompt,
        images,
        // questions come as LaTeX, the check as a short list
        plain: task === "write",
        avoid: writer ? [writer] : [],
        onStatus: (t) => setBusy(`${what}. ${t}`),
        stopped: () => closed.current,
      });
      if (task === "write") writer = reply.model;
      return reply.text;
    };
    setBusy("AI đang soạn câu mới, có thể mất khoảng một phút…");
    try {
      const made = readSimilar(
        await ask(
          "write",
          SIMILAR_SYSTEM,
          similarPrompt(question.body, question.level, lesson, count, wishes),
          await pictureOf(question.body),
          "Đang soạn câu mới",
        ),
        question.body,
      ).slice(0, count);
      if (!made.length) throw new Error("AI chưa soạn được câu nào dùng được. Hãy thử lại.");
      if (closed.current) return;
      const fresh = made.map((m) => ({
        ...m,
        check: { kind: "unchecked" } as Checked,
        keep: true,
      }));
      setList(fresh);
      setBusy("Đang giải lại từng câu để kiểm tra đáp án…");
      const bodies = made.map((m) => m.body);
      const checks = await ask(
        "check",
        CHECK_SYSTEM,
        checkPrompt(bodies),
        made.some((m) => m.figure) ? await pictureOf(question.body) : [],
        "Đang giải lại để kiểm tra đáp án",
      )
        .then((t) => readCheck(t, bodies))
        .catch((): Checked[] => bodies.map(() => ({ kind: "unchecked" })));
      setList(fresh.map((m, i) => ({ ...m, check: checks[i]!, keep: checks[i]!.kind === "same" })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
    } finally {
      setBusy("");
    }
  }
  const kept = list.filter((l) => l.keep);
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (o) return;
        closed.current = true;
        onClose();
      }}
    >
      <DialogContent className="max-h-[94vh] max-w-3xl overflow-y-auto">
        <DialogTitle>AI tạo câu tương tự</DialogTitle>
        <DialogDescription>
          Cùng dạng, cùng cách giải, cùng mức độ với câu mẫu; số liệu và cách diễn đạt mới. Thầy cô
          đọc lại rồi chọn câu muốn lưu.
        </DialogDescription>
        <AiKeyField />
        <details className="rounded-lg border p-3 text-sm" open={!list.length}>
          <summary className="cursor-pointer font-semibold">Câu mẫu</summary>
          <div className="mt-2">
            <QuestionView body={question.body} showAnswer />
          </div>
        </details>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">
            Số câu
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={10}
              className="w-20"
              value={count}
              onChange={(e) =>
                setCount(Math.max(1, Math.min(10, Math.round(Number(e.target.value)) || 1)))
              }
            />
          </label>
          <label className="grid min-w-56 flex-1 gap-1 text-sm">
            Yêu cầu thêm (không bắt buộc)
            <Input
              placeholder="Ví dụ: dùng bối cảnh thực tế, khó hơn một chút"
              maxLength={500}
              value={wishes}
              onChange={(e) => setWishes(e.target.value)}
            />
          </label>
          <Button disabled={!!busy} onClick={() => void make()}>
            <Sparkles /> {list.length ? "Tạo lại" : "Tạo câu"}
          </Button>
        </div>
        {busy && (
          <p role="status" className="text-sm text-muted-foreground">
            {busy}
          </p>
        )}
        {error && <p className="error-note">{error}</p>}
        {list.length > 0 && (
          <ol className="grid gap-3">
            {list.map((l, i) => (
              <li key={i} className={`rounded-xl border p-3 ${l.keep ? "" : "opacity-70"}`}>
                <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={l.keep}
                      onChange={(e) =>
                        setList((all) =>
                          all.map((x, k) => (k === i ? { ...x, keep: e.target.checked } : x)),
                        )
                      }
                    />
                    Câu {i + 1}
                  </label>
                  {l.check.kind === "same" ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> Giải lại lần hai ra cùng đáp án
                    </span>
                  ) : l.check.kind === "differs" ? (
                    <span className="inline-flex items-center gap-1 text-red-700">
                      <TriangleAlert className="h-4 w-4 shrink-0" />
                      Giải lại ra “{l.check.answer}”, khác đáp án. {l.check.note}
                    </span>
                  ) : (
                    !busy && <span className="text-amber-800">Chưa kiểm tra lại được đáp án</span>
                  )}
                  {l.figure && <span className="text-muted-foreground">Dùng hình của câu mẫu</span>}
                </div>
                <QuestionView body={l.body} showAnswer />
              </li>
            ))}
          </ol>
        )}
        {list.length > 0 && (
          <div className="sticky -bottom-6 -mb-6 flex items-center justify-end gap-2 border-t bg-background py-3">
            <span className="flex-1 text-xs text-muted-foreground">
              AI vẫn có thể sai: thầy cô đọc lại đáp án trước khi dùng trong đề.
            </span>
            <Button
              disabled={!!busy || !kept.length}
              onClick={async () => {
                setBusy("Đang lưu…");
                const ok = await onSave(kept.map((k) => k.body));
                setBusy("");
                if (!ok) setError("Không lưu được, hãy thử lại.");
              }}
            >
              Lưu {kept.length} câu vào dạng này
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
