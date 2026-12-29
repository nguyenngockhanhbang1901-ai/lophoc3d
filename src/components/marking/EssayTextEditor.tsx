// The written questions of a paper exam: printed after the multiple-choice part on every
// student's paper, and handed to the AI to work out the key.
import { useState } from "react";
import { FileUp, Plus, Sparkles, Trash2 } from "lucide-react";
import { saveEssayText } from "@/lib/exam/essay.functions";
import type { EssayText } from "@/lib/exam/essay";
import { vn } from "@/lib/marking/marking";
import { ExamMath, QuestionMediaView } from "../exam/ExamMath";
import { ImportWord } from "../exam/ImportWord";
import { Button } from "../ui/button";
import { Dialog, DialogContent } from "../ui/dialog";
import { Textarea } from "../ui/textarea";

/** What the AI gets to work out the key from. */
export const keyWords = (t: EssayText, points: number): string =>
  [
    `ĐỀ TỰ LUẬN, tổng ${vn(points)} điểm. id của câu là số câu: 1, 2, 3 (hoặc 1a, 1b).`,
    ...t.questions.flatMap((q, i) => [
      `Câu ${i + 1}. ${q.stem}`,
      ...(q.solution.trim() ? [`Lời giải câu ${i + 1}: ${q.solution}`] : []),
    ]),
  ].join("\n\n");

export function EssayTextEditor({
  id,
  owner,
  text,
  points,
  busy,
  onSaved,
  onKey,
}: {
  id: string;
  owner: string;
  text: EssayText;
  points: number;
  busy: string;
  onSaved: (t: EssayText) => void;
  /** have the key worked out from these questions */
  onKey: (words: string) => void;
}) {
  const [list, setList] = useState(text.questions);
  const [word, setWord] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const changed = JSON.stringify(list) !== JSON.stringify(text.questions);
  const set = (i: number, stem: string) =>
    setList((l) => l.map((q, k) => (k === i ? { ...q, stem } : q)));
  const save = async (): Promise<EssayText | null> => {
    const next = { questions: list.filter((q) => q.stem.trim() || q.media) };
    setSaving(true);
    setError("");
    try {
      await saveEssayText({ data: { id, text: next } });
      setList(next.questions);
      onSaved(next);
      setNote("Đã lưu. Bấm “In đề” ở danh sách bài đã giao để in kèm phần này.");
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
      return null;
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="grid gap-3 rounded-lg border bg-card p-4">
      <div>
        <h3 className="font-semibold">Câu hỏi tự luận ({vn(points)} điểm)</h3>
        <p className="text-sm text-muted-foreground">
          In sau phần trắc nghiệm, giống nhau cho cả lớp. Đã có đề tự luận in riêng thì bỏ qua thẻ
          này.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setWord(true)}>
          <FileUp />
          Lấy từ file Word
        </Button>
        <Button
          variant="outline"
          disabled={list.length >= 20}
          onClick={() => setList((l) => [...l, { stem: "", media: null, solution: "" }])}
        >
          <Plus />
          Gõ thêm câu
        </Button>
      </div>
      {list.map((q, i) => (
        <div key={i} className="grid gap-2 rounded-md border p-3">
          <div className="flex items-center gap-2">
            <b className="flex-1">Câu {i + 1}</b>
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              aria-label={`Xóa câu ${i + 1}`}
              onClick={() => setList((l) => l.filter((_, k) => k !== i))}
            >
              <Trash2 />
            </Button>
          </div>
          <Textarea
            rows={3}
            maxLength={8000}
            aria-label={`Đề câu ${i + 1}`}
            placeholder="Ví dụ: (1 điểm) Tính giới hạn $\lim_{x \to +\infty} \frac{2x+1}{x-3}$."
            value={q.stem}
            onChange={(e) => {
              setNote("");
              set(i, e.target.value);
            }}
          />
          {q.stem.trim() && (
            <div className="rounded bg-muted/50 p-2 text-sm">
              <ExamMath text={q.stem} />
            </div>
          )}
          <QuestionMediaView media={q.media} />
        </div>
      ))}
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {note && !changed && <p className="text-sm text-green-800">{note}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={saving || !changed} onClick={() => void save()}>
          {saving ? "Đang lưu…" : "Lưu đề tự luận"}
        </Button>
        <Button
          variant="outline"
          disabled={saving || !!busy || !list.some((q) => q.stem.trim())}
          onClick={() =>
            void (async () => {
              const t = changed ? await save() : text;
              if (t) onKey(keyWords(t, points));
            })()
          }
        >
          <Sparkles />
          {busy || "AI lập đáp án từ đề này"}
        </Button>
      </div>
      <Dialog open={word} onOpenChange={(o) => !o && setWord(false)}>
        <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
          <ImportWord
            userId={owner}
            bankTitle=""
            defaultTopic=""
            mode="slide"
            busy={false}
            onClose={() => setWord(false)}
            onSave={(found) => {
              // the file may be the whole exam: only questions without options or a key are written
              const essays = found.filter(
                ({ body }) =>
                  body.data.kind === "short" && !body.data.answers.some((a) => a.trim()),
              );
              setWord(false);
              setNote("");
              setError(
                essays.length
                  ? ""
                  : "File này không có câu tự luận nào (câu không có phương án A, B, C, D và không có dòng Đáp án).",
              );
              setList((l) =>
                [
                  ...l,
                  ...essays.map(({ body }) => ({
                    stem: body.stem,
                    media: body.media ?? null,
                    solution: body.explanation ?? "",
                  })),
                ].slice(0, 20),
              );
            }}
          />
        </DialogContent>
      </Dialog>
    </section>
  );
}
