// One marked paper full screen: the paper as the student will get it, and every point, remark and
// red sign open to the teacher's correction.
import { InkRows, InkView, useInk, type Shot } from "@/components/ink/InkInline";
import type { InkLine } from "@/lib/ink/ink";
import { ExamMath } from "@/components/exam/ExamMath";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  MapPin,
  RefreshCw,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import {
  aboutMark,
  asFormula,
  clampScore,
  movedMark,
  byHand,
  paperTotal,
  recheck,
  setStep,
  sheetFor,
  underlined,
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
import { LineButton, SignRow } from "./SignRow";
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
  latest,
  job,
  head,
  urls,
  spun,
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
  exam,
  onClose,
}: {
  paper: Paper;
  /** the paper with every change so far, also those not drawn yet: changes start from it */
  latest: () => Paper;
  job: Job;
  head: Heading;
  urls: Record<string, string>;
  /** quarters the photo still has to be turned when shown */
  spun: (path: string) => number;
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
  /** approved papers count in an exam */
  exam: boolean;
  /** what the button that ends the look says */
  finish?: string;
  onClose: () => void;
}) {
  const [ready, setReady] = useState(false);
  /** the own mark while it is being typed ("7," is not a number yet) */
  const [typed, setTyped] = useState<string | null>(null);
  const [item, setItem] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool & { item?: string; step?: number }>({ t: "move" });
  const [color, setColor] = useState<string>(COLORS[0][0]);
  const [width, setWidth] = useState(WIDTHS[1]!);
  const [zoom, setZoom] = useState(1);
  const [wide, setWide] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const pen = usePen(paper, latest, onChange, tool, setTool, { color, w: width }, scroller);
  /** the box beside the paper to go to: opened by a tap on a sign or a remark */
  const [goal, setGoal] = useState<{ id: string; type: boolean } | null>(null);
  const write = (a: About, type = true) => {
    if (a !== "comment" && "item" in a) setItem(a.item);
    setWide(false);
    setGoal({
      id:
        a === "comment"
          ? "rv-comment"
          : "mark" in a
            ? `rv-${a.mark}`
            : `rv-${a.item}-${a.step ?? "all"}`,
      type,
    });
  };
  useEffect(() => {
    if (!goal) return;
    const box = document.getElementById(goal.id);
    box?.scrollIntoView?.({ block: "center" });
    if (goal.type) box?.focus({ preventScroll: true });
    setGoal(null);
  }, [goal]);
  const [notice, setNotice] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const drag = useRef<{
    id: string;
    x: number;
    y: number;
    from: Mark;
    moved?: boolean;
    end?: "x0" | "x1" | "new";
  } | null>(null);
  useEffect(() => void fontsReady().then(() => setReady(true)), []);
  useEffect(() => {
    setItem(null);
    setPicked(null);
    setNotice("");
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
  const change = (v: Partial<Paper>) => onChange({ ...latest(), ...v });
  const setResult = (id: string, v: Partial<Paper["results"][number]>) => {
    const { results } = latest();
    const had = results.find((r) => r.id === id);
    const next = { ...(had ?? { id, got: "", score: 0, note: "" }), sure: true, ...v };
    change({ results: had ? results.map((r) => (r === had ? next : r)) : [...results, next] });
  };
  const drop = (id: string) => {
    pen.change({ marks: latest().marks.filter((m) => m.id !== id) });
    setPicked(null);
  };

  const step = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input,textarea,select")) return;
    if (e.key === "Escape") {
      if (tool.t !== "move") setTool({ t: "move" });
      else onClose();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") pen.undo();
    else if ((e.key === "Delete" || e.key === "Backspace") && picked) drop(picked);
    else if (e.key === "ArrowRight") onMove(1);
    else if (e.key === "ArrowLeft") onMove(-1);
    else return;
    e.preventDefault();
  };
  /** the lines of handwriting as the teacher left them, kept before "Duyệt" approves them */
  const saveLines = useRef<(() => Promise<void>) | null>(null);
  const [saving, setSaving] = useState(false);
  const shots = paper.pages.flatMap((pg, n) =>
    !spun(pg.path) && urls[pg.path]
      ? [
          {
            id: pg.path,
            url: urls[pg.path]!,
            path: pg.path,
            title: `${job.title}${head.name ? ` · ${head.name}` : ""} · Trang ${n + 1}`,
          },
        ]
      : [],
  );
  const ink = useInk(shots, "", saveLines);
  const [inkOpen, setInkOpen] = useState(false);
  const inkBox = useRef<HTMLDetailsElement>(null);
  const openInk = () => {
    setInkOpen(true);
    requestAnimationFrame(() =>
      inkBox.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }),
    );
  };
  const lineCount = (ink.shots ?? []).reduce((n, x) => n + x.rows.length, 0);
  /** the lines on the photo beside the sign of this step (the AI put it where the step is written) */
  const nearStep = (itemId: string, n: number) => {
    const signs = paper.marks.filter((m) => m.item === itemId && m.step === n);
    if (!signs.length) return null;
    return (x: Shot, l: InkLine) =>
      signs.some((m) => {
        if (paper.pages[m.page]?.path !== x.path) return false;
        const top = m.y0 * 1000 - 30;
        const bottom = m.y1 * 1000 + 30;
        return l.box[0] <= bottom && l.box[2] >= top;
      });
  };
  /** what the AI read for a step, corrected by the teacher: shown to the teacher only, no points */
  const setGot = (itemId: string, n: number, got: string) => {
    const { results } = latest();
    change({
      results: results.map((r) =>
        r.id === itemId && r.steps?.[n]
          ? { ...r, steps: r.steps.map((x, k) => (k === n ? { ...x, got: got.slice(0, 400) } : x)) }
          : r,
      ),
    });
  };
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus(), []);

  const setMark = (m: Mark) =>
    change({ marks: latest().marks.map((x) => (x.id === m.id ? m : x)) });
  /** signs of the teacher's own, that belong to no question or step */
  const loose = paper.marks.filter((m) => "mark" in aboutMark(paper, m));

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
        <span className="min-w-0 flex-1 truncate font-semibold">
          {head.name || "Chưa rõ tên"}
          {paper.checked && (
            <span className="ml-2 text-sm font-normal text-green-700">
              {exam ? "đã duyệt" : "đã xem"}
            </span>
          )}
        </span>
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
          disabled={saving}
          onClick={async () => {
            // marked by hand: from now on it counts as marked
            setNotice("");
            if (exam && !paper.studentId)
              return setNotice("Chưa duyệt được: hãy chọn học sinh cho bài này trước.");
            if (exam && paper.status !== "done" && !byHand(paper) && !paper.results.length)
              return setNotice("Chưa duyệt được: bài này chưa có điểm.");
            if (paper.status === "done" || byHand(paper) || paper.results.length) {
              // the corrected lines first: approving the paper approves the lines kept
              setSaving(true);
              try {
                await saveLines.current?.();
              } catch (e) {
                setSaving(false);
                return setNotice(
                  `Chưa lưu được chữ đã sửa: ${e instanceof Error ? e.message : String(e)}`,
                );
              }
              setSaving(false);
              const next: Paper = { ...latest(), checked: true, status: "done", error: "" };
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
        {(notice || problem) && (
          <p className="error-note basis-full" role="alert">
            {notice || problem}
          </p>
        )}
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
              <div className="mb-1 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                {drawn.length > 1 ? `Trang ${n + 1}` : "Ảnh bài làm"}
                {n === 0 && (
                  <Button
                    size="sm"
                    className="ml-2 h-8"
                    variant={lineCount ? "default" : "outline"}
                    onClick={openInk}
                  >
                    Sửa chữ AI đọc{lineCount ? ` (${lineCount} dòng)` : ""}
                  </Button>
                )}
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
                  const at = { x: Math.max(0, (x - 20) / PHOTO), y: y / s.photoH };
                  const m: Mark = {
                    id,
                    item: tool.item ?? "",
                    page: n,
                    kind: tool.kind,
                    x0: at.x,
                    x1: at.x,
                    y0: at.y,
                    y1: at.y,
                    ...(tool.points ? { points: tool.points } : {}),
                    ...(tool.step === undefined ? {} : { step: tool.step }),
                  };
                  pen.change({
                    marks: [
                      // a step has one sign: put down again, it moves here
                      ...latest().marks.filter(
                        (k) =>
                          tool.step === undefined || k.item !== tool.item || k.step !== tool.step,
                      ),
                      m,
                    ],
                  });
                  // pulled along before it is let go: the place is underlined
                  if (!tool.points) {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current = {
                      id,
                      x: e.clientX,
                      y: e.clientY,
                      from: { ...m, x0: x / PHOTO, x1: x / PHOTO },
                      end: "new",
                    };
                  }
                  setPicked(id);
                  // a sign can carry a remark at once; points stamped one after another do not ask
                  if (!tool.item) write({ mark: id }, false);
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
                  const { from } = d;
                  const on = (v: number) => Math.min(1, Math.max(0, v));
                  let to: Partial<Mark>;
                  if (d.end) {
                    // one end stays, the other follows the finger, also past the first
                    const [stay, go] =
                      d.end === "x0" ? [from.x1, from.x0 + dx] : [from.x0, from.x1 + dx];
                    to = {
                      x0: on(Math.min(stay, go)),
                      x1: on(Math.max(stay, go)),
                      line: true,
                    };
                  } else {
                    to = movedMark(from, dx, dy);
                  }
                  change({
                    marks: latest().marks.map((m) => (m.id === d.id ? { ...m, ...to } : m)),
                  });
                }}
                onPointerUp={(e) => {
                  const d = drag.current;
                  drag.current = null;
                  // a tap on a sign: what it says
                  if (d && !d.moved && !d.end) write(aboutMark(paper, d.from));
                  pen.up(e);
                }}
                onPointerCancel={(e) => {
                  drag.current = null;
                  pen.up(e);
                }}
              >
                <Photo
                  href={urls[paper.pages[n]!.path]}
                  turns={spun(paper.pages[n]!.path)}
                  y={s.head}
                  h={s.photoH}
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
                {paper.marks
                  .filter((m) => m.id === picked && m.page === n && underlined(m))
                  .flatMap((m) =>
                    (["x0", "x1"] as const).map((end) => (
                      <circle
                        key={end}
                        className="line-end"
                        aria-label={end === "x0" ? "Đầu gạch chân" : "Cuối gạch chân"}
                        cx={m[end] * PHOTO}
                        cy={s.head + m.y1 * s.photoH + 5}
                        r={11}
                        // the box being written in stays the one written in
                        onMouseDown={(e) => e.preventDefault()}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                          drag.current = { id: m.id, x: e.clientX, y: e.clientY, from: m, end };
                        }}
                      />
                    )),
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
        <aside className="review-side grid content-start gap-3 p-3 text-sm">
          <details
            ref={inkBox}
            id="rv-ink"
            open={inkOpen}
            onToggle={(e) => setInkOpen(e.currentTarget.open)}
            className="scroll-mt-16 rounded-md border border-blue-300 bg-blue-50 p-2 dark:bg-blue-950/30"
            aria-label="Chữ AI đọc trên bài"
          >
            <summary className="cursor-pointer font-semibold text-blue-900 dark:text-blue-200">
              Chữ AI đọc trên bài
              {ink.shots === null
                ? " (đang tải…)"
                : lineCount
                  ? ` · ${lineCount} dòng, bấm để sửa`
                  : " · chưa có"}
            </summary>
            <div className="mt-2 grid gap-2">
              <InkView
                ink={ink}
                none={
                  shots.length < paper.pages.length && !shots.length
                    ? "Ảnh đang được xoay; chữ AI đọc hiện lại sau khi lưu xong ảnh mới."
                    : "Bài này chưa có chữ AI chép từng dòng. Chữ ở “Em viết” là tóm tắt từng bước, không phải chép nguyên văn từng dòng, nên không dùng để dạy mô hình."
                }
              />
              <p className="text-xs text-muted-foreground">
                Các dòng nằm gần bước nào cũng hiện ngay dưới “Em viết” của bước đó.
              </p>
            </div>
          </details>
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
                  if (next) onChange(recheck({ ...latest(), code: next.code }, next.items));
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
              id="rv-comment"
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
            để tới ô ghi chú của chỗ đó. Dấu đỏ kéo được bằng công cụ bàn tay; bấm vào dấu có gạch
            chân thì hiện hai chấm xanh, kéo để gạch dài hay ngắn.
          </p>
          {loose.length > 0 && (
            <section className="grid gap-2">
              <b>Dấu thầy cô đặt thêm</b>
              <ul className="grid gap-2">
                {loose.map((m) => (
                  <SignRow
                    key={m.id}
                    mark={m}
                    picked={m.id === picked}
                    onPick={() => setPicked(m.id)}
                    onChange={setMark}
                    onDrop={() => drop(m.id)}
                  />
                ))}
              </ul>
            </section>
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
                              const sign = paper.marks.find((m) => m.item === i.id && m.step === n);
                              const placing =
                                tool.t === "sign" && tool.item === i.id && tool.step === n;
                              return (
                                <li key={n} className="grid gap-1 rounded-md bg-background p-2">
                                  <div className="flex flex-wrap items-baseline gap-x-1">
                                    <b>Bước {n + 1}.</b>
                                    <ExamMath className="min-w-0" text={asFormula(s.text)} />
                                  </div>
                                  <label className="grid gap-1 text-xs text-muted-foreground">
                                    <span>Em viết (AI đọc, sửa được; không đổi điểm)</span>
                                    <Input
                                      className="h-8 font-mono text-xs"
                                      aria-label={`Em viết bước ${n + 1} câu ${i.id}`}
                                      placeholder="Không thấy em viết bước này"
                                      value={x.got}
                                      disabled={!r?.steps?.[n]}
                                      onChange={(e) => setGot(i.id, n, e.target.value)}
                                    />
                                    {x.got && asFormula(x.got) !== x.got && (
                                      <ExamMath className="min-w-0" text={asFormula(x.got)} />
                                    )}
                                  </label>
                                  {(() => {
                                    const near = nearStep(i.id, n);
                                    const has =
                                      near &&
                                      (ink.shots ?? []).some((sh) =>
                                        sh.rows.some((l) => near(sh, l)),
                                      );
                                    return has ? (
                                      <div className="grid gap-1 rounded-md border border-blue-200 bg-blue-50/50 p-1.5 dark:bg-blue-950/20">
                                        <span className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                                          Chữ trên ảnh ở chỗ bước này (sửa nếu AI đọc sai; dùng dạy
                                          mô hình)
                                        </span>
                                        <InkRows ink={ink} only={near} compact />
                                      </div>
                                    ) : null;
                                  })()}
                                  <div className="flex items-center gap-1">
                                    <NumberInput
                                      className="h-8 w-20"
                                      label={`Điểm bước ${n + 1} câu ${i.id}`}
                                      min={0}
                                      max={s.points}
                                      step={0.05}
                                      value={x.score}
                                      onChange={(score) =>
                                        onChange(setStep(latest(), i, n, { score }))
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
                                        onChange(setStep(latest(), i, n, { score: s.points }))
                                      }
                                    >
                                      Đúng
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant={!x.score ? "default" : "outline"}
                                      className="h-8"
                                      onClick={() =>
                                        onChange(setStep(latest(), i, n, { score: 0 }))
                                      }
                                    >
                                      Sai
                                    </Button>
                                  </div>
                                  <Textarea
                                    id={`rv-${i.id}-${n}`}
                                    rows={2}
                                    aria-label={`Ghi chú bước ${n + 1} câu ${i.id}`}
                                    placeholder="Ghi chú cho bước này (không bắt buộc)"
                                    maxLength={600}
                                    value={x.note}
                                    onChange={(e) =>
                                      onChange(setStep(latest(), i, n, { note: e.target.value }))
                                    }
                                  />
                                  <PhrasePicker
                                    value={x.note}
                                    maxLength={600}
                                    onChange={(note) => onChange(setStep(latest(), i, n, { note }))}
                                  />
                                  <div className="flex flex-wrap items-center gap-1">
                                    <Button
                                      size="sm"
                                      variant={placing ? "default" : "outline"}
                                      className="h-8"
                                      onClick={() =>
                                        setTool(
                                          placing
                                            ? { t: "move" }
                                            : {
                                                t: "sign",
                                                kind: full ? "check" : "cross",
                                                item: i.id,
                                                step: n,
                                              },
                                        )
                                      }
                                    >
                                      <MapPin /> {sign ? "Đặt lại dấu" : "Đặt dấu"}
                                    </Button>
                                    {sign && (
                                      <>
                                        <LineButton
                                          mark={sign}
                                          onChange={(m) => {
                                            setMark(m);
                                            setPicked(m.id);
                                          }}
                                        />
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-8"
                                          onClick={() => drop(sign.id)}
                                        >
                                          Xóa dấu
                                        </Button>
                                      </>
                                    )}
                                  </div>
                                  {placing && (
                                    <p className="text-primary">
                                      Chạm vào bài để đặt dấu, hoặc kéo ngang để gạch chân luôn.
                                    </p>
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
                          {!i.steps?.length &&
                            SIGNS.map((t) => (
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
                        {tool.t === "sign" && tool.item === i.id && tool.step === undefined && (
                          <p className="text-primary">Chạm vào bài để đặt dấu.</p>
                        )}
                        {paper.marks
                          .filter(
                            (m) => m.item === i.id && m.step === undefined && !loose.includes(m),
                          )
                          .map((m) => (
                            <LineButton
                              key={m.id}
                              mark={m}
                              onChange={(k) => {
                                setMark(k);
                                setPicked(k.id);
                              }}
                            />
                          ))}
                        <Textarea
                          id={`rv-${i.id}-all`}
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

/** The photo in its place; one just turned is drawn turned until its new file is there. */
function Photo({
  href,
  turns,
  y,
  h,
}: {
  href: string | undefined;
  turns: number;
  y: number;
  h: number;
}) {
  const [w0, h0] = turns % 2 ? [h, PHOTO] : [PHOTO, h];
  return (
    <image
      href={href}
      x={-w0 / 2}
      y={-h0 / 2}
      width={w0}
      height={h0}
      preserveAspectRatio="none"
      transform={`translate(${PHOTO / 2} ${y + h / 2}) rotate(${turns * 90})`}
    />
  );
}
