// A student's own view of a ready game ("Trò chơi mẫu"): right or wrong at once, points, the prize
// wheel, opened letters, how far the figure has gone, fainting and being out.
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Flame, XCircle } from "lucide-react";
import { isAnimated, type StyleFeedback } from "@/lib/slides/game-styles";
import { WHEEL_VALUES } from "@/lib/slides/game-styles";
import { cheerOf } from "@/lib/slides/cheers";
import { CheerBubble } from "./CheerBubble";
import { Boat, Climber, PrizeWheel, Rocket, Runner, laneColor } from "./GameArt";

export function StyleFeedbackPanel({
  feedback: f,
  count,
  onWaitOver,
  seed,
  now,
}: {
  feedback: StyleFeedback;
  count: number;
  /** the faint is over: read the next question */
  onWaitOver: () => void;
  /** the player's id and the server's clock: now and then a comment, the same as on the board */
  seed?: string | undefined;
  now?: number;
}) {
  const [left, setLeft] = useState(f.waitMs);
  const done = useRef(onWaitOver);
  done.current = onWaitOver;
  useEffect(() => {
    if (f.waitMs <= 0) {
      setLeft(0);
      return;
    }
    const until = Date.now() + f.waitMs;
    setLeft(f.waitMs);
    const t = setInterval(() => {
      const ms = until - Date.now();
      setLeft(Math.max(0, ms));
      if (ms <= 0) {
        clearInterval(t);
        setTimeout(() => done.current(), 250);
      }
    }, 200);
    return () => clearInterval(t);
  }, [f.waitMs, f.verdicts.length]);

  const answered = f.verdicts.length;
  const last = answered ? f.verdicts[answered - 1] : null;
  const color = laneColor(f.side ?? 0);
  const cheer = seed && now ? cheerOf(seed, f.event, now) : null;

  if (f.out)
    return (
      <div
        className="game-pop grid justify-items-center gap-2 rounded-2xl border-2 border-red-300 bg-red-50 p-5 text-center"
        role="status"
      >
        <XCircle className="h-10 w-10 text-red-500" />
        <b className="text-xl text-red-700">Em đã bị loại ở câu {answered}</b>
        <p className="text-sm">
          Em trụ được {f.points}/{count} câu. Cùng xem các bạn còn lại trên màn hình nhé!
        </p>
      </div>
    );

  if (left > 0)
    return (
      <div
        className="game-pop grid justify-items-center gap-2 rounded-2xl border-2 border-yellow-300 bg-yellow-50 p-5 text-center"
        role="status"
      >
        <Figure style={f.style} color={color} fainted />
        <b className="text-xl text-yellow-900">Sai rồi! Đang xỉu…</b>
        <span className="text-4xl font-black tabular-nums text-yellow-700">
          {Math.ceil(left / 1000)}
        </span>
        <p className="text-sm text-yellow-900">Câu tiếp theo sẽ hiện ra khi hết giờ xỉu.</p>
      </div>
    );

  return (
    <div
      className="grid gap-2 rounded-xl border bg-gradient-to-br from-primary/5 to-background p-3"
      aria-live="polite"
    >
      <CheerBubble cheer={cheer} className="justify-self-start text-base" />
      {last !== null ? (
        <p
          key={answered}
          className={`game-pop flex items-center gap-2 text-lg font-bold ${last ? "text-green-700" : "text-red-600"}`}
        >
          {last ? <CheckCircle2 className="h-6 w-6" /> : <XCircle className="h-6 w-6" />}
          Câu {answered}: {last ? "Đúng rồi!" : "Chưa đúng"}
          {last && f.style === "wheel" && f.prize ? ` +${f.prize} điểm` : ""}
        </p>
      ) : null}
      {f.sideLabel ? (
        <p className="text-sm">
          Em ở đội <b style={{ color: f.side === 0 ? "#2563eb" : "#dc2626" }}>{f.sideLabel}</b>
        </p>
      ) : null}
      {isAnimated(f.style) ? (
        <Track style={f.style} color={color} correct={f.correct} count={count} />
      ) : f.style === "keyword" && f.keyword ? (
        <div className="flex flex-wrap gap-1">
          {f.keyword.map((c, i) =>
            c === " " ? (
              <span key={i} className="w-3" />
            ) : (
              <span
                key={i}
                className={`flex h-9 w-8 items-center justify-center rounded border-2 text-lg font-black ${c ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-emerald-700 bg-emerald-700/80 text-transparent"}`}
              >
                {c ?? "?"}
              </span>
            ),
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {f.style === "wheel" ? <WheelSpin prize={f.prize} spinKey={answered} /> : null}
          <span className="text-2xl font-black tabular-nums">
            {f.points} {f.style === "survival" ? `/${count} câu` : "điểm"}
          </span>
          {f.style === "streak" && f.streak >= 2 ? (
            <span className="inline-flex items-center rounded-full bg-orange-100 px-2 py-0.5 font-bold text-orange-700">
              <Flame className="h-4 w-4" /> Chuỗi x{f.streak}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

function Figure({
  style,
  color,
  fainted = false,
}: {
  style: StyleFeedback["style"];
  color: string;
  fainted?: boolean;
}) {
  if (style === "boat") return <Boat color={color} spinning={fainted} />;
  if (style === "climb") return <Climber color={color} fainted={fainted} size={44} />;
  if (style === "rocket") return <Rocket color={color} fainted={fainted} />;
  return <Runner color={color} fainted={fainted} moving={!fainted} size={52} />;
}

function Track({
  style,
  color,
  correct,
  count,
}: {
  style: StyleFeedback["style"];
  color: string;
  correct: number;
  count: number;
}) {
  const pct = count ? correct / count : 0;
  return (
    <div className="grid gap-1">
      <div
        className={`relative h-14 overflow-hidden rounded-lg ${style === "boat" ? "bg-blue-400/60" : style === "rocket" ? "bg-indigo-900" : style === "climb" ? "bg-stone-300" : "bg-[#c2410c]/80"}`}
      >
        <span className="absolute inset-y-0 right-[6%] w-1.5 bg-white" aria-hidden />
        <div className="game-move absolute top-1" style={{ left: `${2 + pct * 82}%` }}>
          <Figure style={style} color={color} />
        </div>
      </div>
      <p className="text-sm">
        Đã tiến <b>{correct}</b>/{count} đoạn
      </p>
    </div>
  );
}

function WheelSpin({ prize, spinKey }: { prize: number | null; spinKey: number }) {
  // turn so the prize's sector stops under the pointer, with a few full turns first
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!prize) return;
    const i = (WHEEL_VALUES as readonly number[]).indexOf(prize);
    const sector = 360 / WHEEL_VALUES.length;
    setTurn((t) => Math.ceil(t / 360) * 360 + 1440 + (360 - (i + 0.5) * sector));
  }, [prize, spinKey]);
  return <PrizeWheel size={96} turn={turn} />;
}
