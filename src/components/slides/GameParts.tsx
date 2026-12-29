// Pieces shared by the teacher's screen (GameHost) and the students' (StudentGame).
import { useEffect, useState, type ReactNode } from "react";
import { ClipboardList, Timer } from "lucide-react";
import { ExamMath, OptionMediaView, QuestionMediaView } from "@/components/exam/ExamMath";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import { stepCount } from "@/lib/slides/animation";
import type { Slide } from "@/lib/slides/types";
import type { PublicQuestion } from "@/lib/slides/game-run";
import { clockLabel, timerTone } from "@/lib/timer";
import { SlideCanvas } from "./SlideCanvas";

/** The slide exactly as authored, every element shown: the activity's picture. */
export function SlideFigure({ slide, className = "" }: { slide: Slide; className?: string }) {
  return <SlideCanvas slide={slide} step={stepCount(slide)} className={className} />;
}

/** Before F1: the slide's picture (questions hidden) or only the title. */
export function GameCover({
  cover,
  title,
  slide,
  note,
  children,
}: {
  cover: "figure" | "title";
  title: string;
  slide: Slide | null;
  note: string;
  children?: ReactNode;
}) {
  if (cover === "figure" && slide)
    return (
      <div className="grid gap-2" data-testid="game-cover" data-cover="figure">
        <SlideFigure slide={slide} />
        <p
          className="flex items-center gap-2 rounded-lg bg-primary/5 px-3 py-2 text-sm"
          role="status"
        >
          <ClipboardList className="h-4 w-4 shrink-0 text-primary" />
          <span>
            <b>{title}</b> · {note}
          </span>
        </p>
        {children}
      </div>
    );
  return (
    <div
      className="flex min-h-[18rem] flex-col items-center justify-center gap-3 rounded-2xl border bg-gradient-to-br from-primary/10 to-background p-8 text-center"
      data-testid="game-cover"
      data-cover="title"
    >
      <ClipboardList className="h-10 w-10 text-primary" />
      <h2 className="text-3xl font-bold leading-tight md:text-5xl">{title}</h2>
      <p className="text-muted-foreground" role="status">
        {note}
      </p>
      {children}
    </div>
  );
}

/** Milliseconds between the server clock and this device, from the last server reply. */
export function useServerClock(serverNow: number | undefined) {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (serverNow) setOffset(serverNow - Date.now());
  }, [serverNow]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  return now + offset;
}

export function Countdown({ ms, label = "Thời gian" }: { ms: number; label?: string }) {
  const tone = timerTone(ms);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-mono text-lg font-bold tabular-nums ${tone === "danger" ? "bg-red-100 text-red-700" : tone === "warning" ? "bg-amber-100 text-amber-800" : "bg-muted"}`}
      aria-label={`${label}: ${clockLabel(ms)}`}
    >
      <Timer className="h-4 w-4" />
      {clockLabel(ms)}
    </span>
  );
}

/** A question as the class sees it while working (no key). */
export function PublicQuestionView({ q, number }: { q: PublicQuestion; number: number }) {
  return (
    <div className="grid gap-3">
      <div className="text-lg">
        <b>Câu {number}. </b>
        <ExamMath text={q.stem} className="inline" />
      </div>
      <QuestionMediaView media={q.media} />
      {q.kind === "mcq" ? (
        <ol className="grid gap-1 md:grid-cols-2">
          {q.options.map((o, i) => (
            <li key={i} className="flex gap-2 rounded border px-3 py-2">
              <b>{OPTION_LETTERS[i]}.</b>
              <div className="min-w-0 flex-1">
                <ExamMath text={o} />
                <OptionMediaView media={q.optionMedia?.[i]} />
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {q.kind === "tf" ? (
        <ol className="grid gap-1">
          {q.statements.map((s, i) => (
            <li key={i} className="flex gap-2 rounded border px-3 py-2">
              <b>{STATEMENT_LETTERS[i]})</b>
              <div className="min-w-0 flex-1">
                <ExamMath text={s} />
                <OptionMediaView media={q.optionMedia?.[i]} />
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** Poll `load` every `ms` while `active`; a failed poll keeps the last good value. */
export function usePolling<T>(
  load: () => Promise<T>,
  ms: number,
  active: boolean,
  deps: unknown[],
) {
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    let t = 0;
    let misses = 0;
    // The next ask starts after this one is answered: a slow server gets fewer asks, not a pile of
    // them. Not all phones in the same instant, and none from a screen nobody looks at.
    const later = () => {
      if (!alive) return;
      const wait = Math.min(20_000, ms * 2 ** Math.min(misses, 4));
      t = window.setTimeout(run, wait * (0.9 + Math.random() * 0.3));
    };
    const run = (): void => {
      if (document.visibilityState === "hidden") return later();
      void ask().then(later);
    };
    let asking = false;
    const ask = () => {
      asking = true;
      return load()
        .then(
          (v) => {
            misses = 0;
            if (alive) {
              setValue(v);
              setError("");
            }
          },
          (e: unknown) => {
            misses++;
            if (alive) setError(e instanceof Error ? e.message : "Mất kết nối, đang thử lại…");
          },
        )
        .finally(() => {
          asking = false;
        });
    };
    void ask().then(later);
    const back = () => {
      if (document.visibilityState !== "visible" || asking) return;
      window.clearTimeout(t);
      void ask().then(later);
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      alive = false;
      window.clearTimeout(t);
      document.removeEventListener("visibilitychange", back);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ms, tick, ...deps]);
  return { value, error, setValue, refresh: () => setTick((n) => n + 1) };
}
