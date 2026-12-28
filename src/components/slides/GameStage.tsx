// The projector's board of a ready game ("Trò chơi mẫu"): leaderboards for the five answer-choice
// games and the moving figures of the five animated ones. Everything is drawn from styleBoard, the
// same rule the server and the students' devices use.
import { Crown, Flame, Heart, Trophy, XCircle } from "lucide-react";
import type { GameStyle } from "@/lib/slides/game";
import {
  STYLE_NAME,
  STYLE_RULE,
  keywordCells,
  keywordMask,
  lettersOpened,
  sideLabels,
  styleBoard,
  tugState,
  type BoardRow,
} from "@/lib/slides/game-styles";
import { keywordLetterCount } from "@/lib/slides/game";
import type { TeacherRunView } from "@/lib/slides/game-run.server";
import { boardCheers, type Cheer } from "@/lib/slides/cheers";
import { CheerBubble } from "./CheerBubble";
import { Boat, Climber, PrizeWheel, Rocket, Runner, laneColor } from "./GameArt";

/** At most this many lanes on the projector; the rest of a big class is listed under them. */
const MAX_LANES = 10;

export function GameStage({ view, now }: { view: TeacherRunView; now: number }) {
  const { game } = view;
  const style = game.style as GameStyle;
  const count = game.questions.length;
  const rows = styleBoard(
    game,
    view.players.map((p, i) => ({
      id: p.id,
      label: p.label,
      teamNumber: p.teamNumber,
      joinIndex: p.joinIndex ?? i,
      progress: p.progress,
    })),
    view.run.startedAt as string,
    now,
  );
  const colorOf = new Map(view.players.map((p, i) => [p.id, laneColor(i)]));
  const shown = view.run.answersShown;
  const allDone = rows.length > 0 && rows.every((r) => r.finished);
  const cheers = shown || allDone ? new Map<string, Cheer>() : boardCheers(rows, now);
  let body;
  switch (style) {
    case "relay":
    case "boat":
      body = (
        <Lanes
          style={style}
          rows={rows}
          count={count}
          colorOf={colorOf}
          team={game.grouping === "team"}
          cheers={cheers}
        />
      );
      break;
    case "climb":
    case "rocket":
      body = <Columns style={style} rows={rows} count={count} colorOf={colorOf} cheers={cheers} />;
      break;
    case "tug":
      body = (
        <Tug
          rows={rows}
          count={count}
          labels={sideLabels(game.grouping, view.teamNumbers)}
          cheers={cheers}
        />
      );
      break;
    case "survival":
      body = <Survival rows={rows} count={count} cheers={cheers} />;
      break;
    case "keyword":
      body = (
        <Keyword
          rows={rows}
          count={count}
          keyword={game.keyword ?? ""}
          reveal={shown}
          cheers={cheers}
        />
      );
      break;
    default:
      body = <Leaderboard style={style} rows={rows} cheers={cheers} />;
  }
  return (
    <section
      className="grid gap-3 rounded-2xl border bg-gradient-to-br from-primary/5 to-background p-3"
      aria-label={`Bảng trò chơi ${STYLE_NAME[style]}`}
      data-testid="game-stage"
      data-style={style}
    >
      <header className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-lg font-bold">{STYLE_NAME[style]}</h3>
        <span className="text-sm text-muted-foreground">{STYLE_RULE[style]}</span>
      </header>
      {!rows.length ? (
        <p className="text-sm text-muted-foreground">
          {game.grouping === "team" ? "Chưa có tổ nào trong lớp." : "Chờ học sinh vào trò chơi…"}
        </p>
      ) : (
        body
      )}
      {rows.length && (allDone || shown) && style !== "tug" ? (
        <Podium rows={rows} style={style} count={count} />
      ) : null}
    </section>
  );
}

const scoreText = (style: GameStyle, r: BoardRow, count: number) =>
  style === "arena" || style === "wheel" || style === "streak"
    ? `${r.points} điểm`
    : style === "survival"
      ? `${r.points}/${count} câu`
      : `${r.correct}/${count}`;

function Podium({ rows, style, count }: { rows: BoardRow[]; style: GameStyle; count: number }) {
  const top = rows.slice(0, 3);
  const order = [top[1], top[0], top[2]];
  const heights = [70, 96, 52];
  return (
    <div className="flex items-end justify-center gap-3 pt-2" aria-label="Kết quả chung cuộc">
      {order.map((r, i) =>
        r ? (
          <div key={r.id} className="game-pop flex w-32 flex-col items-center gap-1">
            {i === 1 ? <Crown className="h-7 w-7 text-amber-500" /> : null}
            <b className="max-w-full truncate text-center">{r.label}</b>
            <span className="text-xs text-muted-foreground">{scoreText(style, r, count)}</span>
            <div
              className={`flex w-full items-start justify-center rounded-t-lg pt-1 text-2xl font-black ${i === 1 ? "bg-amber-400" : i === 0 ? "bg-slate-300" : "bg-orange-300"}`}
              style={{ height: heights[i] }}
            >
              {i === 1 ? 1 : i === 0 ? 2 : 3}
            </div>
          </div>
        ) : null,
      )}
    </div>
  );
}

type Cheers = Map<string, Cheer>;

function Leaderboard({
  style,
  rows,
  cheers,
}: {
  style: GameStyle;
  rows: BoardRow[];
  cheers: Cheers;
}) {
  const max = Math.max(1, ...rows.map((r) => r.points));
  const list = (
    <ol className="grid flex-1 gap-1" aria-label="Bảng xếp hạng">
      {rows.slice(0, 12).map((r, i) => (
        <li
          key={r.id}
          className={`flex items-center gap-2 rounded-lg border bg-background px-3 py-1.5 ${i === 0 && r.points ? "border-amber-400 bg-amber-50" : ""}`}
        >
          <b className="w-6 text-center">
            {i === 0 && r.points ? <Trophy className="inline h-4 w-4 text-amber-500" /> : i + 1}
          </b>
          <span className="w-36 truncate font-medium">{r.label}</span>
          <span className="h-3 flex-1 overflow-hidden rounded bg-muted">
            <span
              className="game-move block h-full rounded bg-gradient-to-r from-primary to-sky-400"
              style={{ width: `${(r.points / max) * 100}%`, transition: "width 0.9s ease-out" }}
            />
          </span>
          <CheerBubble cheer={cheers.get(r.id)} />
          {style === "streak" && r.streak >= 2 ? (
            <span className="inline-flex items-center rounded-full bg-orange-100 px-2 text-sm font-bold text-orange-700">
              <Flame className="h-4 w-4" /> x{r.streak}
            </span>
          ) : null}
          <b className="w-24 text-right tabular-nums">{r.points} điểm</b>
        </li>
      ))}
      {rows.length > 12 ? (
        <li className="text-sm text-muted-foreground">và {rows.length - 12} người chơi khác</li>
      ) : null}
    </ol>
  );
  if (style !== "wheel") return list;
  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="mx-auto">
        <PrizeWheel size={190} spinning />
      </div>
      {list}
    </div>
  );
}

function Survival({ rows, count, cheers }: { rows: BoardRow[]; count: number; cheers: Cheers }) {
  const alive = rows.filter((r) => !r.out).length;
  return (
    <div className="grid gap-2">
      <p className="text-lg">
        Còn trụ lại: <b className="text-2xl text-green-700">{alive}</b>/{rows.length}
      </p>
      <ul className="flex flex-wrap gap-2" aria-label="Người chơi">
        {rows.map((r) => (
          <li
            key={r.id}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition ${r.out ? "border-transparent bg-muted text-muted-foreground line-through opacity-60" : "border-green-300 bg-green-50 text-green-800"}`}
          >
            {r.out ? (
              <XCircle className="h-4 w-4 text-red-500" aria-label="Bị loại" />
            ) : (
              <Heart className="h-4 w-4 fill-red-500 text-red-500" aria-label="Còn trụ" />
            )}
            {r.label}
            <span className="text-xs opacity-70">
              {r.points}/{count}
            </span>
            <CheerBubble cheer={cheers.get(r.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function KeywordCells({ cells, big = false }: { cells: (string | null)[]; big?: boolean }) {
  return (
    <div className="flex flex-wrap justify-center gap-1.5">
      {cells.map((c, i) =>
        c === " " ? (
          <span key={i} className={big ? "w-6" : "w-3"} />
        ) : (
          <span
            key={i}
            className={`flex items-center justify-center rounded-md border-2 font-black ${big ? "h-14 w-12 text-3xl" : "h-7 w-6 text-sm"} ${c ? "game-pop border-emerald-600 bg-emerald-50 text-emerald-800" : "border-emerald-700 bg-emerald-700/80 text-transparent"}`}
          >
            {c ?? "?"}
          </span>
        ),
      )}
    </div>
  );
}

function Keyword({
  rows,
  count,
  keyword,
  reveal,
  cheers,
}: {
  rows: BoardRow[];
  count: number;
  keyword: string;
  reveal: boolean;
  cheers: Cheers;
}) {
  const total = keywordLetterCount(keyword);
  const best = Math.max(0, ...rows.map((r) => lettersOpened(keyword, r.correct, count)));
  const cells = reveal
    ? keywordCells(keyword).map((c) => (c.letter ? c.char : " "))
    : keywordMask(keyword, best);
  return (
    <div className="grid gap-3">
      <div className="rounded-xl bg-emerald-900/90 p-4">
        <KeywordCells cells={cells} big />
        <p className="mt-2 text-center text-sm text-emerald-100">
          {reveal ? "Từ khóa" : `Người dẫn đầu đã mở ${best}/${total} chữ`}
        </p>
      </div>
      <ol className="grid gap-1 md:grid-cols-2" aria-label="Bảng xếp hạng">
        {rows.slice(0, 12).map((r, i) => (
          <li
            key={r.id}
            className="flex items-center gap-2 rounded-lg border bg-background px-3 py-1.5"
          >
            <b className="w-6 text-center">{i + 1}</b>
            <span className="flex-1 truncate font-medium">{r.label}</span>
            <CheerBubble cheer={cheers.get(r.id)} />
            <KeywordCells cells={keywordMask(keyword, lettersOpened(keyword, r.correct, count))} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Lanes({
  style,
  rows,
  count,
  colorOf,
  team,
  cheers,
}: {
  style: "relay" | "boat";
  rows: BoardRow[];
  count: number;
  colorOf: Map<string, string>;
  team: boolean;
  cheers: Cheers;
}) {
  const lanes = rows.slice(0, MAX_LANES);
  const ordered = [...lanes].sort((a, b) => (a.teamNumber ?? 0) - (b.teamNumber ?? 0));
  const show = team ? ordered : lanes;
  return (
    <div className="grid gap-2">
      <div
        className={`grid gap-1 rounded-xl p-2 ${style === "relay" ? "bg-gradient-to-b from-sky-200 to-lime-200" : "bg-gradient-to-b from-sky-400 to-blue-700"}`}
      >
        {show.map((r) => {
          const pct = count ? r.correct / count : 0;
          const color = colorOf.get(r.id) ?? laneColor(0);
          const fainted = r.waitMs > 0;
          return (
            <div key={r.id} className="flex items-center gap-2">
              <span
                className={`w-28 shrink-0 truncate rounded px-1.5 py-0.5 text-sm font-semibold ${style === "boat" ? "bg-white/80" : "bg-white/70"}`}
              >
                {r.label}
              </span>
              <div
                className={`relative h-12 flex-1 overflow-hidden rounded ${style === "relay" ? "bg-[#c2410c]/85" : "bg-blue-500/40"}`}
              >
                {style === "relay"
                  ? Array.from({ length: count - 1 }, (_, k) => (
                      <span
                        key={k}
                        className="absolute inset-y-0 w-px bg-white/60"
                        style={{ left: `${4 + ((k + 1) / count) * 86}%` }}
                      />
                    ))
                  : null}
                <span
                  className="absolute inset-y-0 w-2"
                  style={{
                    left: "92%",
                    background: "repeating-linear-gradient(#111 0 6px, #fff 6px 12px)",
                  }}
                  aria-hidden
                />
                <div className="game-move absolute top-0" style={{ left: `${2 + pct * 86}%` }}>
                  {style === "relay" ? (
                    <Runner
                      color={team ? laneColor((r.teamNumber ?? 0) + r.correct) : color}
                      moving={!r.finished && !fainted}
                      fainted={fainted}
                      baton={team}
                      size={46}
                    />
                  ) : (
                    <Boat color={color} spinning={fainted || r.last === false} size={54} />
                  )}
                </div>
                <CheerBubble
                  cheer={cheers.get(r.id)}
                  className={`absolute top-2.5 z-10 ${pct > 0.5 ? "right-[calc(var(--at)+0.25rem)]" : "left-[var(--at)]"}`}
                  style={{
                    "--at": pct > 0.5 ? `${98 - pct * 86}%` : `calc(${2 + pct * 86}% + 4rem)`,
                  }}
                />
                {fainted && !cheers.has(r.id) ? (
                  <span className="absolute right-12 top-1 rounded bg-yellow-200 px-1.5 text-xs font-bold text-yellow-900">
                    {style === "relay" ? "Xỉu" : "Quay vòng"} {Math.ceil(r.waitMs / 1000)}s
                  </span>
                ) : null}
              </div>
              <b className="w-14 text-right text-sm tabular-nums">
                {r.correct}/{count}
              </b>
            </div>
          );
        })}
      </div>
      <Rest rows={rows} count={count} />
    </div>
  );
}

function Columns({
  style,
  rows,
  count,
  colorOf,
  cheers,
}: {
  style: "climb" | "rocket";
  rows: BoardRow[];
  count: number;
  colorOf: Map<string, string>;
  cheers: Cheers;
}) {
  const cols = rows.slice(0, MAX_LANES);
  return (
    <div className="grid gap-2">
      <div
        className={`relative grid h-80 gap-1 overflow-hidden rounded-xl p-2 ${style === "climb" ? "bg-gradient-to-b from-sky-300 to-sky-100" : "bg-gradient-to-b from-slate-950 to-indigo-800"}`}
        style={{ gridTemplateColumns: `repeat(${Math.max(1, cols.length)}, minmax(0, 1fr))` }}
      >
        {style === "climb" ? (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
            aria-hidden
          >
            <path d="M-10 100 L50 6 L110 100 Z" fill="#a8a29e" />
            <path d="M40 22 L50 6 L60 22 L54 19 L50 24 L46 19 Z" fill="#fff" />
          </svg>
        ) : (
          <>
            {Array.from({ length: 24 }, (_, i) => (
              <span
                key={i}
                className="absolute h-1 w-1 rounded-full bg-white/80"
                style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 90}%` }}
                aria-hidden
              />
            ))}
            <span
              className="absolute left-1/2 top-1 h-10 w-10 -translate-x-1/2 rounded-full bg-yellow-100 shadow-[0_0_24px_#fef9c3]"
              aria-hidden
            />
          </>
        )}
        {cols.map((r) => {
          const pct = count ? r.correct / count : 0;
          const color = colorOf.get(r.id) ?? laneColor(0);
          const fainted = r.waitMs > 0;
          return (
            <div key={r.id} className="relative flex flex-col items-center">
              {style === "climb"
                ? Array.from({ length: count }, (_, k) => (
                    <span
                      key={k}
                      className="absolute h-1.5 w-6 rounded bg-stone-600/50"
                      style={{ bottom: `${10 + ((k + 1) / count) * 70}%` }}
                      aria-hidden
                    />
                  ))
                : null}
              {r.finished && r.correct === count ? (
                <span className="absolute top-0 text-xs font-bold text-white drop-shadow">
                  <Trophy className="mx-auto h-5 w-5 text-amber-300" />
                </span>
              ) : null}
              <CheerBubble
                cheer={cheers.get(r.id)}
                className="absolute z-10 max-w-none"
                style={
                  pct > 0.6
                    ? { top: `${100 - pct * 70}%` }
                    : { bottom: `calc(${8 + pct * 70}% + 4rem)` }
                }
              />
              <div className="game-move absolute" style={{ bottom: `${8 + pct * 70}%` }}>
                {style === "climb" ? (
                  <Climber color={color} fainted={fainted} />
                ) : (
                  <Rocket color={color} flying={!r.finished || r.correct > 0} fainted={fainted} />
                )}
              </div>
              <span
                className={`absolute bottom-0 max-w-full truncate rounded px-1 text-xs font-semibold ${style === "climb" ? "bg-white/80" : "bg-white/15 text-white"}`}
              >
                {r.label}
              </span>
              {fainted ? (
                <span className="absolute bottom-5 rounded bg-yellow-200 px-1 text-[10px] font-bold text-yellow-900">
                  {Math.ceil(r.waitMs / 1000)}s
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <Rest rows={rows} count={count} />
    </div>
  );
}

function Rest({ rows, count }: { rows: BoardRow[]; count: number }) {
  if (rows.length <= MAX_LANES) return null;
  return (
    <p className="text-sm text-muted-foreground">
      Các bạn khác:{" "}
      {rows
        .slice(MAX_LANES)
        .map((r) => `${r.label} (${r.correct}/${count})`)
        .join(", ")}
    </p>
  );
}

function Tug({
  rows,
  count,
  labels,
  cheers,
}: {
  rows: BoardRow[];
  count: number;
  labels: readonly [string, string];
  cheers: Cheers;
}) {
  const t = tugState(rows, count);
  const finished = rows.length > 0 && rows.every((r) => r.finished);
  // the knot moves toward the side that leads, up to a third of the rope
  const knot = 50 + t.shift * 34;
  const pullers = (side: 0 | 1) =>
    Array.from({ length: Math.min(4, Math.max(1, t.members[side] ?? 1)) }, (_, i) => i);
  return (
    <div className="grid gap-2">
      <div className="relative h-48 overflow-hidden rounded-xl bg-gradient-to-b from-lime-100 to-lime-400">
        <span
          className="absolute inset-y-4 left-1/2 w-0.5 -translate-x-1/2 border-l-2 border-dashed border-white"
          aria-hidden
        />
        <div
          className="game-move absolute inset-x-0 top-0 h-full"
          style={{ transform: `translateX(${t.shift * 34}%)` }}
        >
          <span
            className="absolute left-[6%] right-[6%] top-[58%] h-1.5 rounded bg-amber-700"
            aria-hidden
          />
          <span
            className="absolute top-[52%] h-6 w-3 -translate-x-1/2 rounded bg-red-500"
            style={{ left: "50%" }}
            aria-hidden
          />
          {([0, 1] as const).map((side) => (
            <div
              key={side}
              className={`absolute top-[24%] flex gap-1 ${side === 0 ? "left-[8%]" : "right-[8%] flex-row-reverse"}`}
            >
              {pullers(side).map((i) => (
                <svg
                  key={i}
                  width="34"
                  height="64"
                  viewBox="0 0 34 64"
                  aria-hidden
                  className="game-shake"
                  style={{ animationDuration: "0.6s" }}
                >
                  <circle cx="17" cy="9" r="7" fill="#fcd9b6" stroke="#7c4a2d" />
                  <rect
                    x="10"
                    y="16"
                    width="14"
                    height="18"
                    rx="5"
                    fill={side === 0 ? "#3b82f6" : "#ef4444"}
                  />
                  <g stroke="#7c4a2d" strokeWidth="3.5" strokeLinecap="round">
                    <line x1={side === 0 ? 22 : 12} y1="22" x2={side === 0 ? 33 : 1} y2="30" />
                    <line x1="13" y1="34" x2={side === 0 ? 4 : 10} y2="60" />
                    <line x1="21" y1="34" x2={side === 0 ? 24 : 30} y2="60" />
                  </g>
                </svg>
              ))}
            </div>
          ))}
        </div>
        {([0, 1] as const).map((side) => {
          const said = rows.find((r) => r.side === side && cheers.has(r.id));
          return (
            <CheerBubble
              key={side}
              cheer={said && cheers.get(said.id)}
              className={`absolute top-2 ${side === 0 ? "left-[12%]" : "right-[12%]"}`}
            />
          );
        })}
        <span className="sr-only">Vị trí nút dây: {Math.round(knot)}%</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {([0, 1] as const).map((side) => (
          <div
            key={side}
            className={`rounded-lg border p-2 ${side === 0 ? "border-blue-300 bg-blue-50" : "border-red-300 bg-red-50 text-right"}`}
          >
            <b className={side === 0 ? "text-blue-700" : "text-red-700"}>
              {labels[side]} {finished && t.leader === side ? "· Thắng" : ""}
            </b>
            <p className="text-sm">
              Trung bình {t.scores[side].toLocaleString("vi", { maximumFractionDigits: 1 })}/{count}{" "}
              câu đúng · {t.members[side]} {rows[0]?.teamNumber !== null ? "tổ" : "bạn"}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
