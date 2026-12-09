// One question's answer on a paper exam, as buttons: A–D or blank, Đ/S/– for each ý, or the
// short answer's text. Used by the scanner's "Sửa câu" list and by the teacher's correction of a
// scanned paper in the results (kept apart from PaperExam so the results need no camera code).
import { useEffect, useState } from "react";
import { Check, Pencil } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { correctPaperAnswer } from "@/lib/exam/paper.functions";
import { Button } from "@/components/ui/button";
import { shortTextFits } from "@/lib/exam/paper";
import { OPTION_LETTERS, STATEMENT_LETTERS, type QuestionKind } from "@/lib/exam/questions";
import type { StudentAnswer } from "@/lib/exam/grading";

const answerText = (a: StudentAnswer | null | undefined): string => {
  if (!a) return "bỏ trống";
  if (a.kind === "mcq") return a.choice === null ? "bỏ trống" : OPTION_LETTERS[a.choice]!;
  if (a.kind === "tf")
    return a.choices
      .map((c, i) => `${STATEMENT_LETTERS[i]}) ${c === null ? "–" : c ? "Đ" : "S"}`)
      .join("  ");
  return a.text || "bỏ trống";
};

/** One question of the "Sửa câu" list: what the machine read, and buttons to set the answer. */
export function ItemEditor({
  item,
  kind,
  answer,
  issue,
  confirmed,
  onSet,
  onConfirm,
}: {
  item: number;
  kind: QuestionKind;
  answer: StudentAnswer | null;
  issue: string | null;
  confirmed: boolean;
  onSet: (a: StudentAnswer | null) => void;
  onConfirm: () => void;
}) {
  const [text, setText] = useState(answer?.kind === "short" ? answer.text : "");
  useEffect(() => setText(answer?.kind === "short" ? answer.text : ""), [answer]);
  const pick = "h-8 min-w-8 rounded border px-2 text-sm font-semibold";
  const on = "border-blue-700 bg-blue-700 text-white";
  const off = "border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100";
  return (
    <li className="rounded border border-neutral-200 p-2">
      <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <b>Câu {item + 1}</b>
        <span>
          Đang lấy: <b>{answerText(answer)}</b>
        </span>
        {issue && <span className="text-amber-800">({issue})</span>}
        {confirmed && !issue && <span className="text-green-700">✓ đã xác nhận</span>}
        {issue && (
          <Button size="sm" variant="outline" className="ml-auto h-7" onClick={onConfirm}>
            <Check /> Đúng như vậy
          </Button>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {kind === "mcq" && (
          <>
            {OPTION_LETTERS.slice(0, 4).map((l, c) => (
              <button
                key={l}
                type="button"
                className={`${pick} ${answer?.kind === "mcq" && answer.choice === c ? on : off}`}
                onClick={() => onSet({ kind: "mcq", choice: c })}
              >
                {l}
              </button>
            ))}
            <button
              type="button"
              className={`${pick} ${!answer || (answer.kind === "mcq" && answer.choice === null) ? on : off}`}
              onClick={() => onSet(null)}
            >
              Bỏ trống
            </button>
          </>
        )}
        {kind === "tf" &&
          STATEMENT_LETTERS.slice(0, 4).map((l, st) => {
            const cur = answer?.kind === "tf" ? (answer.choices[st] ?? null) : null;
            const set = (v: boolean | null) => {
              const choices = [0, 1, 2, 3].map((k) =>
                k === st ? v : answer?.kind === "tf" ? (answer.choices[k] ?? null) : null,
              );
              onSet(choices.some((x) => x !== null) ? { kind: "tf", choices } : null);
            };
            return (
              <span key={l} className="mr-2 inline-flex items-center gap-1 text-sm">
                {l})
                <button
                  type="button"
                  className={`${pick} ${cur === true ? on : off}`}
                  onClick={() => set(true)}
                >
                  Đ
                </button>
                <button
                  type="button"
                  className={`${pick} ${cur === false ? on : off}`}
                  onClick={() => set(false)}
                >
                  S
                </button>
                <button
                  type="button"
                  className={`${pick} ${cur === null ? on : off}`}
                  onClick={() => set(null)}
                >
                  –
                </button>
              </span>
            );
          })}
        {kind === "short" && (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const t = text.trim().replace(".", ",");
              if (shortTextFits(t)) onSet(t ? { kind: "short", text: t } : null);
            }}
          >
            <input
              className="h-8 w-28 rounded border border-neutral-300 px-2 font-mono"
              aria-label={`Đáp án câu ${item + 1}`}
              inputMode="decimal"
              value={text}
              maxLength={4}
              onChange={(e) => setText(e.target.value)}
            />
            <Button
              size="sm"
              type="submit"
              className="h-8"
              disabled={!shortTextFits(text.trim().replace(".", ","))}
            >
              Đặt
            </Button>
            <span className="text-xs text-neutral-500">
              tối đa 4 ký tự: dấu - đầu, dấu phẩy, chữ số
            </span>
          </form>
        )}
      </div>
    </li>
  );
}

/**
 * Under a question of a scanned paper in the results: "Sửa đáp án" opens the same buttons as the
 * scanner's list, and saving replaces the answer read from the card and grades the paper again.
 */
export function PaperAnswerFix({
  attemptId,
  index,
  label,
  kind,
  answer,
  onSaved,
}: {
  attemptId: string;
  index: number;
  label: string;
  kind: QuestionKind;
  answer: StudentAnswer | null;
  onSaved: (score: { score: number | null; correctCount: number | null }) => void;
}) {
  const fix = useServerFn(correctPaperAnswer);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<StudentAnswer | null>(answer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const same = JSON.stringify(draft ?? null) === JSON.stringify(answer ?? null);
  if (!open)
    return (
      <Button
        size="sm"
        variant="outline"
        className="h-7 justify-self-start"
        onClick={() => {
          setDraft(answer);
          setError("");
          setOpen(true);
        }}
      >
        <Pencil /> Sửa đáp án {label.toLowerCase()}
      </Button>
    );
  return (
    <div className="grid gap-2 rounded-md border border-blue-200 bg-blue-50/50 p-2">
      <p className="text-xs text-muted-foreground">
        Máy đọc phiếu: <b>{answerText(answer)}</b>. Chọn đáp án học sinh thật sự tô, rồi lưu: bài
        được chấm lại ngay (và cập nhật sổ điểm nếu bài giao có lấy điểm).
      </p>
      <ul>
        <ItemEditor
          item={index}
          kind={kind}
          answer={draft}
          issue={null}
          confirmed={false}
          onSet={setDraft}
          onConfirm={() => undefined}
        />
      </ul>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
          Hủy
        </Button>
        <Button
          size="sm"
          disabled={busy || same}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const r = await fix({ data: { attemptId, index, answer: draft } });
              setOpen(false);
              onSaved(r);
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Check /> {busy ? "Đang chấm lại…" : "Lưu và chấm lại"}
        </Button>
      </div>
    </div>
  );
}
