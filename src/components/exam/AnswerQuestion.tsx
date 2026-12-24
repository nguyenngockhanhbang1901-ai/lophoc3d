// One question a student answers on screen outside a real exam: "Luyện lại câu sai", "Luyện thi".
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { StudentQuestion } from "@/lib/exam/assignment";
import type { StudentAnswer } from "@/lib/exam/grading";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import { ExamMath, OptionMediaView, QuestionMediaView } from "./ExamMath";

export function emptyAnswer(kind: StudentQuestion["kind"]): StudentAnswer {
  return kind === "mcq"
    ? { kind, choice: null }
    : kind === "tf"
      ? { kind, choices: [null, null, null, null] }
      : { kind, text: "" };
}

export function AnswerQuestion({
  question,
  answer,
  onAnswer,
}: {
  question: StudentQuestion;
  answer: StudentAnswer;
  onAnswer: (a: StudentAnswer) => void;
}) {
  return (
    <>
      <ExamMath text={question.stem} />
      <QuestionMediaView media={question.media} />
      {question.kind === "mcq" && answer.kind === "mcq" && (
        <div className="mt-3 grid gap-2">
          {question.options.map((o, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={answer.choice === i}
              onClick={() => onAnswer({ kind: "mcq", choice: i })}
              className={`flex gap-2 rounded-lg border p-3 text-left ${answer.choice === i ? "border-primary bg-blue-50 ring-1 ring-primary" : "hover:bg-muted"}`}
            >
              <b>{OPTION_LETTERS[i]}.</b>
              <span className="min-w-0 flex-1">
                <ExamMath text={o} />
                <OptionMediaView media={question.optionMedia?.[i]} />
              </span>
            </button>
          ))}
        </div>
      )}
      {question.kind === "tf" && answer.kind === "tf" && (
        <div className="mt-3 grid gap-2">
          {question.statements.map((s, i) => (
            <div key={i} className="flex flex-wrap items-start gap-2 rounded-lg border p-3">
              <span className="flex min-w-0 flex-1 basis-52 gap-2">
                <b>{STATEMENT_LETTERS[i]})</b>
                <span className="min-w-0">
                  <ExamMath text={s} />
                  <OptionMediaView media={question.optionMedia?.[i]} />
                </span>
              </span>
              <span className="flex gap-1">
                {[true, false].map((v) => (
                  <Button
                    key={String(v)}
                    size="sm"
                    variant={answer.choices[i] === v ? "default" : "outline"}
                    aria-pressed={answer.choices[i] === v}
                    onClick={() =>
                      onAnswer({
                        kind: "tf",
                        choices: answer.choices.map((c, k) => (k === i ? v : c)),
                      } as StudentAnswer)
                    }
                  >
                    {v ? "Đúng" : "Sai"}
                  </Button>
                ))}
              </span>
            </div>
          ))}
        </div>
      )}
      {question.kind === "short" && answer.kind === "short" && (
        <Input
          className="mt-3 h-11 max-w-60"
          aria-label="Đáp số"
          placeholder="Đáp số"
          maxLength={50}
          value={answer.text}
          onChange={(e) => onAnswer({ kind: "short", text: e.target.value })}
        />
      )}
    </>
  );
}
