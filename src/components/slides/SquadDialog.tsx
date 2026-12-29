// "Chia tổ" before a team game: the class's list with who is away, how many tổ, and the members
// either dealt at random (even sizes) or chosen by the teacher. Once the game runs it is only a roll
// call: a student who left is no longer picked, one who came late is.
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Dices, ListOrdered, Play, Armchair } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { NumberInput } from "@/components/exam/NumberInput";
import { useRemembered } from "@/lib/remembered";
import { readClassTeams, saveGameSquad } from "@/lib/slides/game-run.functions";
import {
  MAX_TEAMS,
  assignedTeams,
  randomTeams,
  squadIssue,
  type Member,
  type Squad,
} from "@/lib/slides/game-teams";
import { laneColor } from "./GameArt";
import { useNames } from "./use-names";

type Of = Record<string, number>;
const ofTeams = (teams: Squad["teams"]): Of =>
  Object.fromEntries(teams.flatMap((t) => t.members.map((m) => [m.id, t.number])));

/** Present students dealt evenly; the ones away fill up after them, so a late one has a tổ too. */
function deal(students: readonly Member[], away: readonly string[], count: number): Of {
  const here = ofTeams(
    randomTeams(
      students.filter((s) => !away.includes(s.id)),
      count,
    ),
  );
  const late = students.filter((s) => away.includes(s.id));
  const from = students.length - late.length;
  return { ...here, ...Object.fromEntries(late.map((s, i) => [s.id, ((from + i) % count) + 1])) };
}

export function SquadDialog(props: {
  runId: string;
  squad: Squad | null;
  joined: string[];
  /** chosen with the game */
  play: Squad["play"];
  /** false: written questions, which have no majority */
  votes: boolean;
  started: boolean;
  onClose: () => void;
  /** saved; `go`: hand the game out now */
  onSaved: (go: boolean) => void;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
        {props.started && props.squad ? (
          <RollCall {...props} squad={props.squad} />
        ) : (
          <Share {...props} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function useSave(runId: string, onSaved: (go: boolean) => void) {
  const save = useServerFn(saveGameSquad);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (squad: Squad | null, go: boolean) => {
    setBusy(true);
    setError("");
    try {
      await save({ data: { runId, squad } });
      onSaved(go);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
      setBusy(false);
    }
  };
  return { send, busy, error, setError };
}

function RollCall({
  runId,
  squad,
  joined,
  onSaved,
}: {
  runId: string;
  squad: Squad;
  joined: string[];
  onSaved: (go: boolean) => void;
}) {
  const s = useSave(runId, onSaved);
  const [away, setAway] = useState(squad.away);
  return (
    <>
      <DialogTitle>Điểm danh khi đang chơi</DialogTitle>
      <DialogDescription>
        Em có dấu tích vắng không được gọi trả lời; đang tới lượt thì web chuyển cho bạn khác.
      </DialogDescription>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {squad.teams.map((t, i) => (
          <fieldset
            key={t.number}
            className="rounded-xl border-2 p-2"
            style={{ borderColor: laneColor(i) }}
          >
            <legend className="px-1 font-bold">Tổ {t.number}</legend>
            {t.members.map((m) => (
              <label key={m.id} className="flex items-center gap-2 py-0.5 text-sm">
                <span
                  className={`flex-1 ${away.includes(m.id) ? "text-muted-foreground line-through" : ""}`}
                >
                  {m.name}
                  {joined.includes(m.id) ? "" : " (chưa vào)"}
                </span>
                <input
                  type="checkbox"
                  aria-label={`Vắng ${m.name}`}
                  checked={away.includes(m.id)}
                  onChange={(e) =>
                    setAway(e.target.checked ? [...away, m.id] : away.filter((x) => x !== m.id))
                  }
                />
                Vắng
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      {s.error ? <p className="error-note">{s.error}</p> : null}
      <Button
        className="justify-self-end"
        disabled={s.busy}
        onClick={() => void s.send({ ...squad, away }, false)}
      >
        Lưu
      </Button>
    </>
  );
}

function Share({
  runId,
  squad,
  play: chosen,
  votes,
  onSaved,
}: {
  runId: string;
  squad: Squad | null;
  play: Squad["play"];
  votes: boolean;
  onSaved: (go: boolean) => void;
}) {
  const n = useNames();
  const s = useSave(runId, onSaved);
  const load = useServerFn(readClassTeams);
  const known = useRemembered(n.classId ? `squad.${n.classId}` : null, () =>
    load({ data: { classId: n.classId } }),
  );
  const [mode, setMode] = useState<Squad["mode"]>(squad?.mode ?? "random");
  const [play, setPlay] = useState<Squad["play"]>(votes ? (squad?.play ?? chosen) : "turn");
  const [count, setCount] = useState(squad?.teams.length ?? 4);
  const [of, setOf] = useState<Of>({});
  const { students, away, classId } = n;

  // a class already shared out for this game opens as it was
  const first = useRef(squad);
  const { setClass } = n;
  useEffect(() => {
    if (first.current?.classId && first.current.classId !== classId && n.classes?.length) {
      if (n.classes.some((c) => c.id === first.current!.classId)) setClass(first.current.classId);
      else first.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n.classes]);
  const filled = useRef("");
  useEffect(() => {
    if (!students?.length || filled.current === classId) return;
    if (first.current && first.current.classId !== classId) return;
    filled.current = classId;
    if (first.current) {
      setOf(ofTeams(first.current.teams));
      first.current = null;
    } else setOf(mode === "random" ? deal(students, away, count) : {});
  }, [students, classId, away, count, mode]);
  // "mặc định" starts from the tổ chosen last time, else from the seat plan
  const last = known.busy ? null : known.data;
  useEffect(() => {
    const from = last?.chosen ?? last?.seated;
    if (mode === "assigned" && from && !Object.keys(of).length && filled.current === classId) {
      setCount(from.count);
      setOf(from.of);
    }
  }, [last, mode, of, classId]);

  const change = (next: { mode?: Squad["mode"]; count?: number; away?: string[] }) => {
    const m = next.mode ?? mode;
    const c = next.count ?? count;
    const a = next.away ?? away;
    s.setError("");
    if (next.mode) setMode(m);
    if (next.count) setCount(c);
    if (next.away) n.setAway(a);
    if (m === "random") setOf(deal(students ?? [], a, c));
    else if (next.mode) {
      const from = last?.chosen ?? last?.seated;
      if (from) setCount(from.count);
      setOf(from?.of ?? {});
    } else if (next.count)
      setOf((o) => Object.fromEntries(Object.entries(o).filter(([, t]) => t <= c)));
  };

  const teams = useMemo(() => assignedTeams(students ?? [], count, of), [students, count, of]);
  const loose = (students ?? []).filter((p) => !away.includes(p.id) && !of[p.id]);
  const built: Squad = {
    mode,
    play,
    classId,
    className: n.classes?.find((c) => c.id === classId)?.name ?? "",
    teams,
    away: away.filter((id) => of[id]),
  };
  const submit = (go: boolean) => {
    const issue = squadIssue(built);
    if (issue) s.setError(issue);
    else void s.send(built, go);
  };

  return (
    <>
      <DialogTitle>Cách chơi và chia tổ</DialogTitle>
      <DialogDescription>
        Chọn cách trả lời, rồi chia các em vào tổ. Mỗi em tự chọn tên mình trên máy.
      </DialogDescription>
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Cách trả lời">
        {(
          [
            [
              "turn",
              "🎯 Từng em một",
              "Web chọn ngẫu nhiên một em trả lời; sai hoặc hết giờ thì chuyển lượt cho bạn khác đến khi đúng.",
            ],
            [
              "vote",
              "🗳️ Đồng đội cùng làm",
              "Cả tổ cùng làm một câu. Đáp án nhiều em chọn nhất là đáp án của tổ; bằng nhau thì lấy nhóm chọn nhanh hơn.",
            ],
          ] as const
        ).map(([id, name, hint]) => (
          <button
            key={id}
            type="button"
            aria-pressed={play === id}
            disabled={id === "vote" && !votes}
            className={`rounded-xl border-2 p-3 text-left disabled:opacity-60 ${play === id ? "border-primary bg-primary/5" : "hover:bg-muted"}`}
            onClick={() => setPlay(id)}
          >
            <b className="block">{name}</b>
            <span className="text-sm text-muted-foreground">
              {id === "vote" && !votes ? "Không dùng được vì trò chơi có câu tự luận." : hint}
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Lớp
          <select
            className="entry-select !w-auto"
            value={classId}
            onChange={(e) => {
              first.current = null;
              setOf({});
              n.setClass(e.target.value);
            }}
          >
            {(n.classes ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Số tổ
          <NumberInput
            label="Số tổ"
            integer
            className="h-9 w-20"
            min={2}
            max={MAX_TEAMS}
            value={count}
            onChange={(c) => change({ count: c })}
          />
        </label>
        <div className="flex overflow-hidden rounded-lg border" role="group" aria-label="Cách chia">
          {(["random", "assigned"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              className={`px-3 py-2 font-medium ${mode === m ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              onClick={() => mode !== m && change({ mode: m })}
            >
              {m === "random" ? "Ngẫu nhiên" : "Mặc định (tôi chọn)"}
            </button>
          ))}
        </div>
        {mode === "random" ? (
          <Button size="sm" variant="outline" onClick={() => change({})}>
            <Dices /> Chia lại
          </Button>
        ) : (
          <>
            {last?.seated ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setCount(last.seated!.count);
                  setOf(last.seated!.of);
                }}
              >
                <Armchair /> Theo sơ đồ chỗ ngồi
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const size = Math.ceil((students?.length ?? 0) / count) || 1;
                setOf(
                  Object.fromEntries(
                    (students ?? []).map((p, i) => [p.id, Math.floor(i / size) + 1]),
                  ),
                );
              }}
            >
              <ListOrdered /> Theo thứ tự danh sách
            </Button>
          </>
        )}
      </div>
      {n.error ? <p className="error-note">{n.error}</p> : null}
      {n.classes && !n.classes.length ? (
        <p className="text-sm text-muted-foreground">
          Chưa có lớp nào. Thêm lớp và danh sách học sinh ở mục Lớp học để chia tổ theo tên.
        </p>
      ) : !students && !n.error ? (
        <p className="text-sm text-muted-foreground">Đang tải danh sách lớp…</p>
      ) : null}
      {students?.length ? (
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div>
            <p className="mb-1 text-sm font-semibold">
              Danh sách lớp · {students.length} em
              {away.length ? `, vắng ${away.length}` : ""}
            </p>
            <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-md border text-sm">
              {students.map((p, i) => {
                const out = away.includes(p.id);
                return (
                  <li key={p.id} className="flex items-center gap-2 px-2 py-1">
                    <span className="w-6 text-right text-xs text-muted-foreground">{i + 1}</span>
                    <span
                      className={`min-w-0 flex-1 ${out ? "text-muted-foreground line-through" : ""}`}
                    >
                      {p.name}
                    </span>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        aria-label={`Vắng ${p.name}`}
                        checked={out}
                        onChange={(e) =>
                          change({
                            away: e.target.checked
                              ? [...away, p.id]
                              : away.filter((x) => x !== p.id),
                          })
                        }
                      />
                      Vắng
                    </label>
                    <select
                      aria-label={`Tổ của ${p.name}`}
                      className="h-7 rounded border bg-background px-1"
                      value={of[p.id] ?? 0}
                      onChange={(e) => setOf({ ...of, [p.id]: Number(e.target.value) })}
                    >
                      <option value={0}>–</option>
                      {teams.map((t) => (
                        <option key={t.number} value={t.number}>
                          Tổ {t.number}
                        </option>
                      ))}
                    </select>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="grid content-start gap-2 sm:grid-cols-2">
            {teams.map((t, i) => {
              const here = t.members.filter((m) => !away.includes(m.id));
              return (
                <section
                  key={t.number}
                  className="rounded-xl border-2 p-2 text-sm"
                  style={{ borderColor: laneColor(i) }}
                  aria-label={`Tổ ${t.number}`}
                >
                  <b>Tổ {t.number}</b>{" "}
                  <span className="text-xs text-muted-foreground">{here.length} em</span>
                  <p>{here.map((m) => m.name).join(", ") || "Chưa có em nào"}</p>
                </section>
              );
            })}
            {loose.length ? (
              <p className="text-sm text-amber-700 sm:col-span-2">
                Chưa có tổ: {loose.map((p) => p.name).join(", ")}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      {s.error ? (
        <p className="error-note" role="alert">
          {s.error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="ghost"
          className="mr-auto"
          disabled={s.busy}
          title="Cách chơi cũ: không cần chọn tên, máy nào của tổ cũng trả lời được"
          onClick={() => void s.send(null, true)}
        >
          Không chia, giao bài luôn (mỗi tổ một bài)
        </Button>
        <Button
          variant="outline"
          disabled={s.busy || !students?.length}
          onClick={() => submit(false)}
        >
          Lưu, chờ các em vào
        </Button>
        <Button disabled={s.busy || !students?.length} onClick={() => submit(true)}>
          <Play /> Lưu và giao bài
        </Button>
      </div>
    </>
  );
}
