// The list of "Tự trừ điểm không làm bài" inside "Bài làm": who waits for the teacher (under half
// done or nothing sent), who lost points, who did not, and the teacher's buttons for each.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import {
  decideHomeworkPenalty,
  homeworkPenalty,
  setHomeworkPenalty,
} from "@/lib/homework/homework.functions";
import { compareByGivenName } from "@/lib/exam/accounts";
import { displayDay } from "@/lib/homeroom/periods";
import { penaltyCounts, type PenaltyRow, type PenaltyState } from "@/lib/homework/penalty";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

const reason = (r: PenaltyRow) =>
  r.why === "low"
    ? `làm ${r.done}/${r.total} câu (dưới một nửa)`
    : r.total
      ? "không có bài làm"
      : "không có bài làm (chưa có bài thi)";

export function PenaltyPanel({
  id,
  closed,
  onChanged,
}: {
  id: string;
  /** the homework has closed */
  closed: boolean;
  onChanged?: () => void;
}) {
  const load = useServerFn(homeworkPenalty);
  const tick = useServerFn(setHomeworkPenalty);
  const decide = useServerFn(decideHomeworkPenalty);
  const [picked, setPicked] = useState<boolean | null>(null);
  const [state, setState] = useState<PenaltyState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    load({ data: { id } })
      .then((r) => {
        setPicked(r.picked);
        setState(r.state);
      })
      .catch((e) => {
        setPicked(false);
        setError(message(e));
      });
  }, [load, id]);

  const run = useCallback(
    async (work: () => Promise<void>) => {
      setBusy(true);
      setError("");
      try {
        await work();
        onChanged?.();
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy(false);
      }
    },
    [onChanged],
  );
  const choose = (studentIds: string[], take: boolean) =>
    run(async () => {
      if (studentIds.length) setState(await decide({ data: { id, studentIds, take } }));
    });

  const groups = useMemo(() => {
    const rows = Object.entries(state?.rows ?? {})
      .map(([studentId, r]) => ({ studentId, ...r }))
      .sort((a, b) => compareByGivenName(a.name, b.name));
    return {
      ask: rows.filter((r) => r.status === "ask"),
      done: rows.filter((r) => r.status === "done"),
      no: rows.filter((r) => r.status === "no"),
    };
  }, [state]);

  if (picked === null) return null;
  const c = penaltyCounts(state);
  return (
    <section className="rounded-lg border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <b>Trừ điểm không làm bài tập</b>
        <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={picked}
            disabled={busy}
            onChange={(e) => {
              const on = e.target.checked;
              void run(async () => {
                const r = await tick({ data: { id, on } });
                setPicked(r.picked);
                setState(r.state);
              });
            }}
          />
          Tự trừ điểm khi khóa bài
        </label>
      </div>
      {error && <p className="mt-1 text-destructive">{error}</p>}
      {!state ? (
        <p className="mt-1 text-muted-foreground">
          {!picked
            ? "Chưa bật. Bật lên thì khi khóa bài, em làm dưới một nửa số câu hoặc không có bài làm sẽ hiện ở đây để thầy cô xác nhận; đồng ý thì trừ vào mục Không làm bài tập của sổ điểm cá nhân."
            : closed
              ? "Đang lập danh sách…"
              : "Khi khóa bài, em làm dưới một nửa số câu hoặc không có bài làm sẽ hiện ở đây để thầy cô xác nhận; đồng ý thì trừ vào mục Không làm bài tập."}
        </p>
      ) : (
        <div className="mt-2 grid gap-3">
          <p className="text-xs text-muted-foreground">
            {state.subject
              ? `Ghi vào sổ điểm môn ${state.subject}, ngày ${displayDay(state.day)}, mục Không làm bài tập (điểm trừ theo cài đặt của sổ).`
              : "Lớp này chưa có sổ điểm cá nhân nên chưa trừ được: hãy tạo sổ điểm cho lớp rồi bấm Trừ."}
            {!c.done && !c.ask && !c.no && " Em nào cũng làm từ một nửa số câu trở lên."}
          </p>
          {groups.ask.length > 0 && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-2">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-amber-900">Chờ xác nhận ({groups.ask.length} em)</b>
                <span className="text-xs text-amber-900">
                  Đồng ý thì trừ, không đồng ý thì thôi.
                </span>
                <div className="ml-auto flex gap-1">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void choose(
                        groups.ask.map((r) => r.studentId),
                        true,
                      )
                    }
                  >
                    Trừ tất cả
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void choose(
                        groups.ask.map((r) => r.studentId),
                        false,
                      )
                    }
                  >
                    Không trừ ai
                  </Button>
                </div>
              </div>
              <ul className="mt-1 divide-y">
                {groups.ask.map((r) => (
                  <li key={r.studentId} className="flex flex-wrap items-center gap-2 py-1">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-xs text-muted-foreground">{reason(r)}</span>
                    <div className="ml-auto flex gap-1">
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => void choose([r.studentId], true)}
                      >
                        Trừ
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void choose([r.studentId], false)}
                      >
                        Không trừ
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {groups.done.length > 0 && (
            <div>
              <b>Đã trừ ({groups.done.length} em)</b>
              <ul className="mt-1 divide-y">
                {groups.done.map((r) => (
                  <li key={r.studentId} className="flex flex-wrap items-center gap-2 py-1">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {reason(r)}
                      {r.auto ? ", web tự trừ" : ", đã xác nhận"}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      disabled={busy}
                      onClick={() => void choose([r.studentId], false)}
                    >
                      Hoàn lại
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {groups.no.length > 0 && (
            <div>
              <b>Không trừ ({groups.no.length} em)</b>
              <ul className="mt-1 divide-y">
                {groups.no.map((r) => (
                  <li key={r.studentId} className="flex flex-wrap items-center gap-2 py-1">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-xs text-muted-foreground">{reason(r)}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      disabled={busy}
                      onClick={() => void choose([r.studentId], true)}
                    >
                      Trừ
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
