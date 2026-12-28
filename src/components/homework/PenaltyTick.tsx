// "Tự trừ điểm không làm bài": the tick on a homework (or an exam's "Sửa bài tập") in its list, and
// what its list holds once it closed. Students who did under half wait in "Bài làm" for the
// teacher, whose yes takes points off ("Không làm bài tập" in the personal gradebook).
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { homeworkPenaltyOverview, setHomeworkPenalty } from "@/lib/homework/homework.functions";
import { penaltyCounts, type PenaltyState } from "@/lib/homework/penalty";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

/** The ticked homework of this teacher and the lists made so far, read once for a list. */
export function usePenaltyPicks() {
  const load = useServerFn(homeworkPenaltyOverview);
  const save = useServerFn(setHomeworkPenalty);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [lists, setLists] = useState<Record<string, PenaltyState>>({});
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    load()
      .then((r) => {
        setPicked(new Set(r.picked));
        setLists(r.lists);
      })
      .catch(() => setPicked((x) => x ?? new Set()));
  }, [load]);
  useEffect(() => reload(), [reload]);
  const set = useCallback(
    async (id: string, on: boolean) => {
      setError("");
      try {
        const r = await save({ data: { id, on } });
        setPicked((x) => {
          const next = new Set(x);
          if (on) next.add(id);
          else next.delete(id);
          return next;
        });
        if (r.state) setLists((l) => ({ ...l, [id]: r.state! }));
      } catch (e) {
        setError(message(e));
      }
    },
    [save],
  );
  return { picked, lists, set, error, reload };
}

export function PenaltyTick({
  id,
  picks,
  onOpen,
  className = "",
}: {
  id: string;
  picks: ReturnType<typeof usePenaltyPicks>;
  /** opens "Bài làm", where the list is */
  onOpen?: () => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const c = penaltyCounts(picks.lists[id] ?? null);
  const listed = c.done + c.ask + c.no;
  return (
    <div className={`flex flex-wrap items-center gap-x-2 text-xs font-normal ${className}`}>
      <label
        className="flex w-fit cursor-pointer items-center gap-x-1.5"
        title="Khi khóa bài: em làm dưới một nửa số câu hoặc không có bài làm được đưa vào danh sách chờ thầy cô xác nhận; đồng ý thì trừ vào mục Không làm bài tập của sổ điểm cá nhân"
      >
        <input
          type="checkbox"
          checked={!!picks.picked?.has(id)}
          disabled={!picks.picked || busy}
          onChange={(e) => {
            setBusy(true);
            void picks.set(id, e.target.checked).finally(() => setBusy(false));
          }}
        />
        Tự trừ điểm không làm bài
      </label>
      {listed > 0 &&
        (onOpen ? (
          <button
            type="button"
            className={`underline ${c.ask ? "font-medium text-amber-700" : "text-primary"}`}
            onClick={onOpen}
          >
            {penaltyText(c)}
          </button>
        ) : (
          <span className="text-muted-foreground">{penaltyText(c)}</span>
        ))}
    </div>
  );
}

function penaltyText(c: { done: number; ask: number; no: number }): string {
  const parts = [
    c.done ? `đã trừ ${c.done} em` : "",
    c.ask ? `${c.ask} em chờ xác nhận` : "",
    c.no ? `không trừ ${c.no} em` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}
