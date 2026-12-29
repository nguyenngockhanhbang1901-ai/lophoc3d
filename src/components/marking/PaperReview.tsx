// One marked paper full screen: the paper as the student will get it, and every point, remark and
// red sign open to the teacher's correction.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  RefreshCw,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import {
  aboutMark,
  clampScore,
  byHand,
  paperTotal,
  recheck,
  setStep,
  sheetFor,
  vn,
  type Job,
  type Mark,
  type Paper,
} from "@/lib/marking/marking";
import {
  HAND,
  PHOTO,
  PRINT,
  SOFT,
  layoutPaper,
  type About,
  type Heading,
} from "@/lib/marking/layout";
import { NumberInput } from "../exam/NumberInput";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { PhrasePicker } from "../site/PhrasePicker";
import { fontsReady, measure } from "./paint";
import { COLORS, PenBar, WIDTHS, type Tool } from "./PenBar";
import { usePen } from "./use-pen";

const SIGNS = [
  { kind: "check", label: "Dấu đúng", icon: Check },
  { kind: "cross", label: "Dấu sai", icon: X },
  { kind: "ask", label: "Dấu hỏi", icon: CircleHelp },
] as const;

export function PaperReview({
  paper,
  job,
  head,
  urls,
  roster,
  position,
  busy,
  onChange,
  onMove,
  onAgain,
  onFinish,
  finish = "Xong",
  onStudent,
  onTurn,
  turning,
  problem,
  onClose,
}: {
  paper: Paper;
  job: Job;
  head: Heading;
  urls: Record<string, string>;
  roster: { id: string; fullName: string }[];
  position: { at: number; of: number };
  busy: boolean;
  onChange: (p: Paper) => void;
  onMove: (step: 1 | -1) => void;
  /** mark this paper once more */
  onAgain: () => void;
  /** "Xong" on a paper that was marked; true: this was the only one, stay here no longer */
  onFinish?: ((p: Paper) => boolean) | undefined;
  onStudent: (id: string | null) => void;
  /** quarter turns clockwise */
  onTurn: (page: number, quarters: number) => void;
  turning: boolean;
  /** what went wrong in the room behind this screen */
  problem: string;
  /** what the button that ends the look says */
  finish?: string;
  onClose: () => void;
}) {
  const [ready, setReady] = useState(false);
  /** the own mark while it is being typed ("7," is not a number yet) */
  const [typed, setTyped] = useState<string | null>(null);
  const [item, setItem] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool & { item?: string }>({ t: "move" });
  const [color, setColor] = useState<string>(COLORS[0][0]);
  const [width, setWidth] = useState(WIDTHS[1]!);
  const [zoom, setZoom] = useState(1);
  const [wide, setWide] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const pen = usePen(paper, onChange, tool, setTool, { color, w: width }, scroller);
  /** the remark being written, opened by a tap on it */
  const [words, setWords] = useState<About | null>(null);
  /** opened to be written in, not just because a sign was put down */
  const typing = useRef(true);
  const write = (a: About) => {
    typing.current = true;
    setWords(a);
  };
  const [picked, setPicked] = useState<string | null>(null);
  const drag = useRef<{ id: string; x: number; y: number; from: Mark; moved?: boolean } | null>(
    null,
  );
  useEffect(() => void fontsReady().then(() => setReady(true)), []);
  useEffect(() => {
    setItem(null);
    setPicked(null);
    setWords(null);
    // the pen stays in hand from one paper to the next
    setTool((t) => (t.item ? { t: "move" } : t));
    scroller.current?.scrollTo(0, 0);
  }, [paper.id]);

  const sheet = sheetFor(job.sheets, paper.code);
  const items = useMemo(() => sheet?.items ?? [], [sheet]);
  const drawn = useMemo(
    () => (ready ? layoutPaper(paper, items, head, measure) : []),
    [ready, paper, items, head],
  );
  const total = paperTotal(paper, items);
  const by = new Map(paper.results.map((r) => [r.id, r]));
  const change = (v: Partial<Paper>) => onChange({ ...paper, ...v });
  const setResult = (id: string, v: Partial<Paper["results"][number]>) => {
    const had = by.get(id) ?? { id, got: "", score: 0, note: "", sure: true };
    const next = { ...had, sure: true, ...v };
    change({
      results: by.has(id)
        ? paper.results.map((r) => (r.id === id ? next : r))
        : [...paper.results, next],
    });
  };
  const drop = (id: string) => {
    pen.change({ marks: paper.marks.filter((m) => m.id !== id) });
    setPicked(null);
  };

  const step = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input,textarea,select")) return;
    if (e.key === "Escape" && words) setWords(null);
    else if (e.key === "Escape") {
      if (tool.t !== "move") setTool({ t: "move" });
      else onClose();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") pen.undo();
    else if ((e.key === "Delete" || e.key === "Backspace") && picked) drop(picked);
    else if (e.key === "ArrowRight") onMove(1);
    else if (e.key === "ArrowLeft") onMove(-1);
    else return;
    e.preventDefault();
  };
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus(), []);

  const sign = words && words !== "comment" && "mark" in words ? words.mark : null;
  const signed = paper.marks.find((m) => m.id === sign);
  const step1 = words && words !== "comment" && "item" in words ? words : null;
  const about = step1 && items.find((i) => i.id === step1.item);
  const said =
    words === "comment"
      ? paper.comment
      : sign
        ? (signed?.note ?? "")
        : !step1
          ? ""
          : ((step1.step === undefined
              ? by.get(step1.item)?.note
              : by.get(step1.item)?.steps?.[step1.step]?.note) ?? "");
  const say = (text: string) => {
    if (words === "comment") change({ comment: text });
    else if (sign)
      change({ marks: paper.marks.map((m) => (m.id === sign ? { ...m, note: text } : m)) });
    else if (step1 && step1.step === undefined) setResult(step1.item, { note: text });
    else if (about) onChange(setStep(paper, about, step1!.step!, { note: text }));
  };
  const most = words === "comment" ? 1200 : step1 && step1.step === undefined ? 1000 : 600;

  return (
    <div
      className="review-screen"
      role="dialog"
      aria-label="Bài đã chấm"
      tabIndex={-1}
      ref={root}
      onKeyDown={step}
    >
      <header className="flex flex-wrap items-center gap-2 border-b bg-card px-3 py-2">
        <Button size="icon" variant="ghost" aria-label="Đóng" onClick={onClose}>
          <X />
        </Button>
        <span className="min-w-0 flex-1 truncate font-semibold">{head.name || "Chưa rõ tên"}</span>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Bài trước"
          disabled={position.at <= 1}
          onClick={() => onMove(-1)}
        >
          <ChevronLeft />
        </Button>
        <span className="text-sm tabular-nums">
          {position.at}/{position.of}
        </span>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Bài sau"
          disabled={position.at >= position.of}
          onClick={() => onMove(1)}
        >
          <ChevronRight />
        </Button>
        <Button
          onClick={() => {
            // marked by hand: from now on it counts as marked
            if (paper.status === "done" || byHand(paper) || paper.results.length) {
              const next: Paper = { ...paper, checked: true, status: "done", error: "" };
              onChange(next);
              if (onFinish?.(next)) return;
            }
            if (position.at < position.of) onMove(1);
            else onClose();
          }}
        >
          <Check />
          {finish}
        </Button>
      </header>
      <PenBar
        tool={tool}
        color={color}
        width={width}
        zoom={zoom}
        wide={wide}
        onWide={() => setWide(!wide)}
        canUndo={pen.canUndo}
        onTool={setTool}
        onColor={setColor}
        onWidth={setWidth}
        onZoom={setZoom}
        onUndo={pen.undo}
      />
      <div className={`review-body ${wide ? "review-wide" : ""}`}>
        <div ref={scroller} className="review-paper space-y-4 p-3 sm:p-5">
          {drawn.map((s, n) => (
            <div key={paper.pages[n]!.path}>
              <div className="mb-1 flex items-center gap-1 text-sm text-muted-foreground">
                {drawn.length > 1 ? `Trang ${n + 1}` : "Ảnh bài làm"}
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-2 h-8"
                  disabled={turning || busy}
                  aria-label={`Xoay trái trang ${n + 1}`}
                  onClick={() => onTurn(n, 3)}
                >
                  <RotateCcw /> Xoay trái
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={turning || busy}
                  aria-label={`Xoay phải trang ${n + 1}`}
                  onClick={() => onTurn(n, 1)}
                >
                  <RotateCw /> Xoay phải
                </Button>
                {turning && "Đang xoay…"}
              </div>
              <svg
                className="marked-paper"
                viewBox={`0 0 ${s.w} ${s.h}`}
                style={{
                  width: `${zoom * 100}%`,
                  touchAction: tool.t === "move" ? "auto" : "none",
                  cursor: tool.t === "move" ? undefined : "crosshair",
                }}
                onPointerDown={(e) => {
                  if (pen.down(e, n, s)) return;
                  if (tool.t !== "sign") return setPicked(null);
                  const { x, y } = pen.at(e, e.currentTarget, s);
                  if (x > PHOTO || y < 0 || y > s.photoH || paper.marks.length >= 300) return;
                  const id = `m-${crypto.randomUUID().slice(0, 8)}`;
                  const at = { x: (x - 20) / PHOTO, y: y / s.photoH };
                  pen.change({
                    marks: [
                      ...paper.marks,
                      {
                        id,
                        item: tool.item ?? "",
                        page: n,
                        kind: tool.kind,
                        x0: at.x,
                        x1: at.x,
                        y0: at.y,
                        y1: at.y,
                        ...(tool.points ? { points: tool.points } : {}),
                      },
                    ],
                  });
                  setPicked(id);
                  // a sign can carry a remark at once; points stamped one after another do not ask
                  if (!tool.points && !tool.item) {
                    typing.current = false;
                    setWords({ mark: id });
                  }
                  // a sign for one question is placed once, a stamp goes on and on
                  if (tool.item) setTool({ t: "move" });
                }}
                onPointerMove={(e) => {
                  pen.move(e, s);
                  const d = drag.current;
                  if (!d) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  const dx = (((e.clientX - d.x) / r.width) * s.w) / PHOTO;
                  const dy = (((e.clientY - d.y) / r.height) * s.h) / s.photoH;
                  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
                  d.moved = true;
                  change({
                    marks: paper.marks.map((m) =>
                      m.id === d.id
                        ? {
                            ...m,
                            x0: d.from.x0 + dx,
                            x1: d.from.x1 + dx,
                            y0: d.from.y0 + dy,
                            y1: d.from.y1 + dy,
                          }
                        : m,
                    ),
                  });
                }}
                onPointerUp={(e) => {
                  const d = drag.current;
                  drag.current = null;
                  // a tap on a sign: what it says
                  if (d && !d.moved) write(aboutMark(paper, d.from));
                  pen.up(e);
                }}
                onPointerCancel={(e) => {
                  drag.current = null;
                  pen.up(e);
                }}
              >
                <image
                  href={urls[paper.pages[n]!.path]}
                  x={0}
                  y={s.head}
                  width={PHOTO}
                  height={s.photoH}
                />
                {s.shapes.map((x, i) =>
                  x.t === "text" ? (
                    <text
                      key={i}
                      x={x.x}
                      y={x.y}
                      fill={x.color}
                      fontSize={x.size}
                      fontWeight={x.bold ? 700 : 400}
                      textAnchor={x.mid ? "middle" : "start"}
                      fontFamily={x.hand ? `${HAND}, ${PRINT}` : PRINT}
                      {...(x.about && tool.t === "move"
                        ? {
                            className: "remark",
                            onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
                            onClick: () => write(x.about!),
                          }
                        : {})}
                    >
                      {x.s}
                    </text>
                  ) : (
                    <g
                      key={i}
                      className={x.mark ? "mark" : undefined}
                      onPointerDown={
                        x.mark && (tool.t === "move" || (tool.t === "sign" && !tool.points))
                          ? (e) => {
                              e.stopPropagation();
                              const m = paper.marks.find((k) => k.id === x.mark)!;
                              e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                              drag.current = { id: m.id, x: e.clientX, y: e.clientY, from: m };
                              setPicked(m.id);
                              setItem(m.item || null);
                            }
                          : undefined
                      }
                    >
                      {x.mark && <path d={x.d} fill="none" stroke="transparent" strokeWidth={34} />}
                      {x.mark && x.mark === picked && (
                        <path d={x.d} fill="none" stroke="#93c5fd" strokeWidth={13} />
                      )}
                      <path
                        d={x.d}
                        fill="none"
                        stroke={x.color}
                        strokeWidth={x.w}
                        opacity={x.soft ? SOFT : undefined}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  ),
                )}
                <path
                  ref={(el) => {
                    pen.lines.current[n] = el;
                  }}
                  fill="none"
                  stroke={pen.liveLook.color}
                  strokeWidth={pen.liveLook.w}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={tool.t === "marker" ? SOFT : undefined}
                  pointerEvents="none"
                />
              </svg>
            </div>
          ))}
        </div>
        {words && (!sign || signed) && (
          <div className="review-words" role="group" aria-label="Sửa lời trên bài">
            <div className="flex items-center gap-2">
              <b className="flex-1">
                {words === "comment"
                  ? "Lời phê chung"
                  : sign
                    ? `Ghi chú cho ${SIGNS.find((x) => x.kind === signed!.kind)!.label.toLowerCase()}`
                    : `Nhận xét câu ${step1!.item}${step1!.step === undefined ? "" : `, bước ${step1!.step + 1}`}`}
              </b>
              <Button size="sm" variant="ghost" disabled={!said} onClick={() => say("")}>
                Xóa lời này
              </Button>
              <Button size="sm" onClick={() => setWords(null)}>
                Xong
              </Button>
            </div>
            <Textarea
              key={sign ?? "text"}
              autoFocus={typing.current}
              rows={3}
              className="bg-background"
              placeholder="Ghi chú hiện ở lề, có gạch nối tới dấu. Bỏ trống thì chỉ có dấu."
              aria-label="Lời trên bài"
              maxLength={most}
              value={said}
              onChange={(e) => say(e.target.value)}
            />
            <PhrasePicker value={said} maxLength={most} onChange={say} />
          </div>
        )}
        <aside className="review-side grid content-start gap-3 p-3 text-sm">
          <div className="flex items-end gap-3">
            <p className="text-3xl font-bold text-red-700">
              {vn(total.got)}
              <span className="text-base font-normal">/{vn(total.max)}</span>
            </p>
            <Button
              className="ml-auto"
              size="sm"
              variant="ghost"
              disabled={busy || !items.length || !job.confirmed}
              onClick={onAgain}
            >
              <RefreshCw />
              {busy ? "Đang chấm…" : paper.results.length ? "AI chấm lại" : "Nhờ AI chấm"}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {paper.base !== undefined && !paper.results.length && (
              <p className="basis-full">
                Điểm trên bài gửi lên: <b>{vn(paper.base)}</b>. Bấm +0,25 rồi chạm vào câu cần sửa,
                hoặc gõ điểm mới. Dùng <b>Che trắng</b> để xóa điểm cũ, dấu cũ trên bài.
              </p>
            )}
            <span>{paper.scan ? "Điểm mới" : "Tự ghi điểm"}</span>
            <Input
              className="h-9 w-20"
              inputMode="decimal"
              aria-label="Tự ghi điểm"
              placeholder={vn(total.got)}
              value={typed ?? (paper.own === undefined ? "" : vn(paper.own))}
              onChange={(e) => {
                setTyped(e.target.value);
                const v = Number(e.target.value.trim().replace(",", "."));
                const bad = !e.target.value.trim() || !Number.isFinite(v) || v < 0;
                change({ own: bad ? undefined : Math.min(total.max, Math.round(v * 100) / 100) });
              }}
              onBlur={() => setTyped(null)}
            />
            <span className="text-xs text-muted-foreground">
              {paper.own === undefined
                ? "bỏ trống thì cộng điểm từng câu và các dấu +điểm"
                : "đang dùng điểm bạn ghi; xóa ô này để tự cộng"}
            </span>
          </div>
          {problem && (
            <p className="error-note" role="alert">
              {problem}
            </p>
          )}
          {paper.status === "error" && <p className="error-note">{paper.error}</p>}
          <label className="grid gap-1">
            Học sinh {paper.name && `(trên giấy: ${paper.name})`}
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={paper.studentId ?? ""}
              disabled={busy || turning}
              onChange={(e) => onStudent(e.target.value || null)}
            >
              <option value="">Chưa chọn</option>
              {roster.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
          </label>
          {job.sheets.length > 1 && (
            <label className="grid gap-1">
              Mã đề
              <select
                className="h-9 rounded-md border bg-background px-2"
                value={sheet?.code ?? ""}
                onChange={(e) => {
                  const next = job.sheets.find((s) => s.code === e.target.value);
                  if (next) onChange(recheck({ ...paper, code: next.code }, next.items));
                }}
              >
                {!sheet && <option value="">Chưa rõ</option>}
                {job.sheets.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="grid gap-1">
            Lời phê
            <Textarea
              rows={4}
              maxLength={1200}
              value={paper.comment}
              onChange={(e) => change({ comment: e.target.value })}
            />
          </label>
          <PhrasePicker
            value={paper.comment}
            maxLength={1200}
            onChange={(comment) => change({ comment })}
          />
          <p className="text-muted-foreground">
            Chọn bút để viết lên bài, bấm +0,25 rồi chạm vào bài để cho điểm.
            {items.length > 0 && " Bấm một câu để sửa điểm."} Bấm vào dấu ✓ ✗ hoặc lời ghi trên bài
            để viết, sửa ghi chú. Dấu đỏ kéo được bằng công cụ bàn tay.
          </p>
          {picked && (
            <Button size="sm" variant="outline" onClick={() => drop(picked)}>
              Xóa dấu đang chọn
            </Button>
          )}
          {items.length > 0 && (
            <ul className="divide-y rounded-md border">
              {items.map((i) => {
                const r = by.get(i.id);
                const score = r?.score ?? 0;
                const open = item === i.id;
                return (
                  <li key={i.id}>
                    <button
                      type="button"
                      className={`flex w-full items-center gap-2 px-2 py-1.5 text-left ${open ? "bg-muted" : ""}`}
                      aria-expanded={open}
                      onClick={() => {
                        setItem(open ? null : i.id);
                        if (tool.item) setTool({ t: "move" });
                      }}
                    >
                      <b className="min-w-12 shrink-0">
                        {i.kind === "essay" && /^\d/.test(i.id) ? `Câu ${i.id}` : i.id}
                      </b>
                      <span className="min-w-0 flex-1 truncate">
                        {r?.got || "không có"}
                        {i.kind !== "essay" && score < i.max && (
                          <span className="text-muted-foreground"> (đáp án {i.key})</span>
                        )}
                      </span>
                      {r && !r.sure && !paper.checked && (
                        <span className="rounded bg-amber-100 px-1 text-xs text-amber-900">
                          xem lại
                        </span>
                      )}
                      <span className={score >= i.max ? "text-green-700" : "text-red-700"}>
                        {vn(score)}/{vn(i.max)}
                      </span>
                    </button>
                    {open && (
                      <div className="grid gap-2 bg-muted px-2 pb-3">
                        {i.kind === "essay" && i.guide && (
                          <p className="whitespace-pre-line text-xs text-muted-foreground">
                            {i.guide}
                          </p>
                        )}
                        {!!i.steps?.length && (
                          <ol className="grid gap-2" aria-label={`Các bước câu ${i.id}`}>
                            {i.steps.map((s, n) => {
                              const x = r?.steps?.[n] ?? { got: "", score: 0, note: "" };
                              const full = x.score >= s.points;
                              return (
                                <li key={n} className="grid gap-1 rounded-md bg-background p-2">
                                  <p className="whitespace-pre-line">
                                    <b>Bước {n + 1}.</b> {s.text}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {x.got ? `Em viết: ${x.got}` : "Không thấy em viết bước này"}
                                  </p>
                                  <div className="flex items-center gap-1">
                                    <NumberInput
                                      className="h-8 w-20"
                                      label={`Điểm bước ${n + 1} câu ${i.id}`}
                                      min={0}
                                      max={s.points}
                                      step={0.05}
                                      value={x.score}
                                      onChange={(score) =>
                                        onChange(setStep(paper, i, n, { score }))
                                      }
                                    />
                                    <span className={full ? "text-green-700" : "text-red-700"}>
                                      /{vn(s.points)}
                                    </span>
                                    <Button
                                      size="sm"
                                      variant={full ? "default" : "outline"}
                                      className="ml-auto h-8"
                                      onClick={() =>
                                        onChange(setStep(paper, i, n, { score: s.points }))
                                      }
                                    >
                                      Đúng
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant={!x.score ? "default" : "outline"}
                                      className="h-8"
                                      onClick={() => onChange(setStep(paper, i, n, { score: 0 }))}
                                    >
                                      Sai
                                    </Button>
                                  </div>
                                  {!full && (
                                    <>
                                      <Textarea
                                        rows={2}
                                        aria-label={`Nhận xét bước ${n + 1} câu ${i.id}`}
                                        placeholder="Nhận xét bên lề cho bước này"
                                        maxLength={600}
                                        value={x.note}
                                        onChange={(e) =>
                                          onChange(setStep(paper, i, n, { note: e.target.value }))
                                        }
                                      />
                                      <PhrasePicker
                                        value={x.note}
                                        maxLength={600}
                                        onChange={(note) =>
                                          onChange(setStep(paper, i, n, { note }))
                                        }
                                      />
                                    </>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        )}
                        <div className="flex flex-wrap items-center gap-1">
                          {!i.steps?.length && (
                            <>
                              <NumberInput
                                className="h-8 w-20 bg-background"
                                label={`Điểm câu ${i.id}`}
                                min={0}
                                max={i.max}
                                step={0.05}
                                value={score}
                                onChange={(v) => setResult(i.id, { score: clampScore(v, i.max) })}
                              />
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setResult(i.id, { score: i.max, note: "" })}
                              >
                                Đủ điểm
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setResult(i.id, { score: 0 })}
                              >
                                0 điểm
                              </Button>
                            </>
                          )}
                          {SIGNS.map((t) => (
                            <Button
                              key={t.kind}
                              size="icon"
                              className="size-8"
                              variant={
                                tool.t === "sign" && tool.item === i.id && tool.kind === t.kind
                                  ? "default"
                                  : "outline"
                              }
                              title={`${t.label}: bấm rồi chạm vào chỗ cần đánh dấu`}
                              aria-label={t.label}
                              onClick={() => setTool({ t: "sign", kind: t.kind, item: i.id })}
                            >
                              <t.icon />
                            </Button>
                          ))}
                        </div>
                        {tool.t === "sign" && tool.item === i.id && (
                          <p className="text-primary">Chạm vào bài để đặt dấu.</p>
                        )}
                        <Textarea
                          rows={3}
                          className="bg-background"
                          aria-label={`Nhận xét câu ${i.id}`}
                          placeholder={
                            i.steps?.length ? "Nhận xét chung cho cả câu" : "Nhận xét bên lề"
                          }
                          maxLength={1000}
                          value={r?.note ?? ""}
                          onChange={(e) => setResult(i.id, { note: e.target.value })}
                        />
                        <PhrasePicker
                          value={r?.note ?? ""}
                          onChange={(note) => setResult(i.id, { note })}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
