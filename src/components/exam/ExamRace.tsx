// Teacher-only live ranking of an assignment, in the style of Bài 12's "AI NHANH HƠN" race:
// top 15 lanes, each student's own clock, lanes sliding when someone overtakes, a crown on the
// leader, and the final podium once the whole class has handed in.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Crown, Flag, Maximize, Medal, Timer, Trophy, Users, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { assignmentRace } from "@/lib/exam/assignments.functions";
import { RACE_TOP, clock, type RaceLane } from "@/lib/exam/exam-race";
import type { RaceBoard } from "@/lib/exam/race.server";

const POLL_MS = 3_000;

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** FLIP: when the order changes, each lane slides from its old row to its new one. */
function useLaneSlide(order: string) {
  const rows = useRef(new Map<string, HTMLLIElement>());
  const tops = useRef(new Map<string, number>());
  useIsoLayoutEffect(() => {
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    rows.current.forEach((el, id) => {
      const top = el.offsetTop;
      const before = tops.current.get(id);
      tops.current.set(id, top);
      if (still || before === undefined || before === top) return;
      el.style.transition = "none";
      el.style.transform = `translateY(${before - top}px)`;
      el.classList.toggle("overtaking", before > top);
      void el.offsetHeight;
      requestAnimationFrame(() => {
        el.style.transition = "transform .7s cubic-bezier(.2,.8,.2,1)";
        el.style.transform = "";
      });
      window.setTimeout(() => el.classList.remove("overtaking"), 900);
    });
  }, [order]);
  return (id: string) => (el: HTMLLIElement | null) => {
    if (el) rows.current.set(id, el);
    else rows.current.delete(id);
  };
}

export function ExamRace({ assignmentId, title }: { assignmentId: string; title: string }) {
  const load = useServerFn(assignmentRace);
  const [board, setBoard] = useState<RaceBoard | null>(null);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState("");
  const [bumped, setBumped] = useState<Set<string>>(new Set());
  const lastDone = useRef(new Map<string, number>());
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stop = false;
    // a slow answer is waited for: questions piling up only make a busy server slower
    let busy = false;
    const tick = () => {
      if (busy) return;
      busy = true;
      void load({ data: { assignmentId } })
        .then((b) => {
          if (stop) return;
          setOffset(new Date(b.serverNow).getTime() - Date.now());
          // who moved on to a new question since the last look
          const moved = new Set<string>();
          for (const l of b.lanes) {
            const before = lastDone.current.get(l.studentId);
            if (before !== undefined && l.done > before) moved.add(l.studentId);
            lastDone.current.set(l.studentId, l.done);
          }
          if (moved.size) {
            setBumped(moved);
            window.setTimeout(() => setBumped(new Set()), 1400);
          }
          setBoard(b);
          setError("");
        })
        .catch((e) => !stop && setError(message(e)))
        .finally(() => {
          busy = false;
        });
    };
    tick();
    const t = window.setInterval(tick, POLL_MS);
    const c = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      stop = true;
      window.clearInterval(t);
      window.clearInterval(c);
    };
  }, [load, assignmentId]);

  const lanes = board?.lanes ?? [];
  const rowRef = useLaneSlide(lanes.map((l) => l.studentId).join(","));
  const final = board?.mode === "final";
  const serverNow = now + offset;
  const leader = lanes[0] && (final || lanes[0].done > 0) ? lanes[0].studentId : null;

  return (
    <div ref={panel} className="exam-race-panel grid gap-3 bg-background">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-2 text-lg font-bold">
          <Zap className="text-amber-500" size={20} />
          {final ? "Kết quả chung cuộc" : "Đường đua trực tiếp"} · {title}
        </h3>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          onClick={() => void panel.current?.requestFullscreen?.().catch(() => undefined)}
          title="Chiếu bảng xếp hạng toàn màn hình"
        >
          <Maximize />
          Toàn màn hình
        </Button>
      </div>
      {board && (
        <div className="flex flex-wrap gap-2 text-sm">
          <Stat icon={<Timer size={14} />} label="Đang làm" value={board.working} tone="amber" />
          <Stat icon={<Flag size={14} />} label="Đã nộp" value={board.finished} tone="green" />
          <Stat icon={<Users size={14} />} label="Chưa vào" value={board.notStarted} tone="muted" />
          <span className="self-center text-xs text-muted-foreground">
            {final
              ? "Cả lớp đã làm xong: xếp theo số câu đúng, bằng nhau thì ai làm nhanh hơn đứng trước."
              : "Đang làm: ai làm được nhiều câu hơn đứng trước; cùng số câu thì ai mất ít thời gian hơn (tính từ lúc em đó bắt đầu) đứng trước."}{" "}
            Hiện {RACE_TOP} em đầu.
          </span>
        </div>
      )}
      {error && <p className="error-note">{error}</p>}
      {!board ? (
        <p className="text-sm text-muted-foreground">Đang tải…</p>
      ) : board.state === "scheduled" ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
          Bài chưa mở. Đường đua bắt đầu khi học sinh vào làm.
        </p>
      ) : !lanes.length ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
          Chưa có học sinh nào bắt đầu làm bài.
        </p>
      ) : (
        <>
          {final && <Podium lanes={lanes} />}
          <section
            className={`quiz-race exam-race ${final ? "final" : ""}`}
            aria-label="Bảng xếp hạng"
          >
            <ol className="quiz-lanes">
              {lanes.map((lane, rank) => (
                <Lane
                  key={lane.studentId}
                  lane={lane}
                  rank={rank}
                  final={final}
                  leader={lane.studentId === leader}
                  bumped={bumped.has(lane.studentId)}
                  serverNow={serverNow}
                  rowRef={rowRef(lane.studentId)}
                />
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: "amber" | "green" | "muted";
}) {
  const color =
    tone === "amber"
      ? "border-amber-300 bg-amber-50 text-amber-900"
      : tone === "green"
        ? "border-green-300 bg-green-50 text-green-900"
        : "border-border bg-muted text-muted-foreground";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${color}`}>
      {icon}
      {label}: <strong className="tabular-nums">{value}</strong>
    </span>
  );
}

function Lane({
  lane,
  rank,
  final,
  leader,
  bumped,
  serverNow,
  rowRef,
}: {
  lane: RaceLane;
  rank: number;
  final: boolean;
  leader: boolean;
  bumped: boolean;
  serverNow: number;
  rowRef: (el: HTMLLIElement | null) => void;
}) {
  const share = lane.total ? lane.done / lane.total : 0;
  const correct = lane.correct ?? 0;
  const own = lane.finished
    ? (lane.workMs ?? 0)
    : Math.max(0, serverNow - new Date(lane.startedAt).getTime());
  return (
    <li
      ref={rowRef}
      className={`quiz-lane exam-lane ${leader ? "leader" : ""} ${lane.finished ? "finished" : ""} ${bumped ? "bumped" : ""} ${rank < 3 ? `medal-${rank + 1}` : ""}`}
    >
      <span className="quiz-rank">{rank + 1}</span>
      <strong className="quiz-team exam-name" title={lane.fullName}>
        {lane.fullName}
      </strong>
      <div
        className="quiz-track"
        role="progressbar"
        aria-label={`${lane.fullName}: ${lane.done}/${lane.total} câu`}
        aria-valuemin={0}
        aria-valuemax={lane.total}
        aria-valuenow={lane.done}
      >
        {lane.total <= 40 &&
          Array.from({ length: lane.total - 1 }, (_, i) => (
            <span
              key={i}
              className="quiz-notch"
              style={{ left: `${((i + 1) / lane.total) * 100}%` }}
            />
          ))}
        {final && lane.total ? (
          <>
            <span
              className="quiz-fill quiz-fill-correct"
              style={{ width: `${(correct / lane.total) * 100}%` }}
            />
            <span
              className="quiz-fill quiz-fill-wrong"
              style={{
                left: `${(correct / lane.total) * 100}%`,
                width: `${((lane.done - correct) / lane.total) * 100}%`,
              }}
            />
          </>
        ) : (
          <span className="quiz-fill exam-fill-progress" style={{ width: `${share * 100}%` }} />
        )}
        <span className="quiz-car" style={{ left: `${share * 100}%` }}>
          {leader && <Crown className="quiz-crown" size={20} aria-label="Dẫn đầu" />}
          {lane.finished ? <Trophy size={16} /> : <Zap size={16} />}
          {bumped && <span className="exam-bump">+1</span>}
        </span>
      </div>
      <span className="quiz-score exam-score">
        {final ? (
          <>
            {correct}/{lane.total} đúng
            <small>{clock(own)}</small>
          </>
        ) : (
          <>
            <span className="tabular-nums">
              {lane.done}/{lane.total} câu
            </span>
            <small className={lane.finished ? "text-green-700" : ""}>
              {lane.finished ? `Về đích ${clock(own)}` : `⏱ ${clock(own)}`}
            </small>
          </>
        )}
      </span>
    </li>
  );
}

function Podium({ lanes }: { lanes: RaceLane[] }) {
  const top = lanes.slice(0, 3);
  const order = [top[1], top[0], top[2]];
  const height = ["h-16", "h-24", "h-12"];
  const place = [2, 1, 3];
  return (
    <div className="exam-podium flex items-end justify-center gap-3 pt-6">
      {order.map((l, i) =>
        l ? (
          <div key={l.studentId} className="grid w-36 justify-items-center gap-1 text-center">
            {place[i] === 1 ? (
              <Crown className="exam-podium-crown text-amber-500" size={30} />
            ) : (
              <Medal className={place[i] === 2 ? "text-slate-400" : "text-amber-700"} size={24} />
            )}
            <strong className="line-clamp-2 text-sm">{l.fullName}</strong>
            <span className="text-xs text-muted-foreground">
              {l.correct ?? 0}/{l.total} đúng · {clock(l.workMs ?? 0)}
            </span>
            <div
              className={`exam-podium-step grid w-full place-items-center rounded-t-md font-bold text-white ${height[i]} ${place[i] === 1 ? "bg-amber-500" : place[i] === 2 ? "bg-slate-400" : "bg-amber-700"}`}
            >
              {place[i]}
            </div>
          </div>
        ) : null,
      )}
    </div>
  );
}
