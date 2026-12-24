// One marked paper full screen: the paper as the student will get it, and every point, remark and
// red sign open to the teacher's correction.
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, CircleHelp, RefreshCw, X } from "lucide-react";
import {
  clampScore,
  recheck,
  setStep,
  sheetFor,
  totalOf,
  vn,
  type Job,
  type Mark,
  type Paper,
} from "@/lib/marking/marking";
import { HAND, PHOTO, PRINT, WIDTH, layoutPaper, type Heading } from "@/lib/marking/layout";
import { NumberInput } from "../exam/NumberInput";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { fontsReady, measure } from "./paint";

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
  onClose: () => void;
}) {
  const [ready, setReady] = useState(false);
  const [item, setItem] = useState<string | null>(null);
  const [tool, setTool] = useState<Mark["kind"] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const drag = useRef<{ id: string; x: number; y: number; from: Mark } | null>(null);
  useEffect(() => void fontsReady().then(() => setReady(true)), []);
  useEffect(() => {
    setItem(null);
    setPicked(null);
    setTool(null);
  }, [paper.id]);

  const sheet = sheetFor(job.sheets, paper.code);
  const items = useMemo(() => sheet?.items ?? [], [sheet]);
  const drawn = useMemo(
    () => (ready ? layoutPaper(paper, items, head, measure) : []),
    [ready, paper, items, head],
  );
  const total = totalOf(paper.results, items);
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
    change({ marks: paper.marks.filter((m) => m.id !== id) });
    setPicked(null);
  };

  const step = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input,textarea,select")) return;
    if (e.key === "Escape") onClose();
    else if ((e.key === "Delete" || e.key === "Backspace") && picked) drop(picked);
    else if (e.key === "ArrowRight") onMove(1);
    else if (e.key === "ArrowLeft") onMove(-1);
    else return;
    e.preventDefault();
  };
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus(), []);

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
            change({ checked: true });
            if (position.at < position.of) onMove(1);
            else onClose();
          }}
        >
          <Check />
          Đã xem
        </Button>
      </header>
      <div className="review-body">
        <div className="review-paper space-y-4 p-3 sm:p-5">
          {drawn.map((s, n) => (
            <svg
              key={paper.pages[n]!.path}
              className="marked-paper"
              viewBox={`0 0 ${WIDTH} ${s.h}`}
              style={tool && item ? { cursor: "crosshair" } : undefined}
              onPointerDown={(e) => {
                if (!tool || !item) return setPicked(null);
                const r = e.currentTarget.getBoundingClientRect();
                const x = ((e.clientX - r.left) / r.width) * WIDTH;
                const y = ((e.clientY - r.top) / r.height) * s.h - s.head;
                if (x > PHOTO || y < 0 || y > s.photoH) return;
                const id = `m-${crypto.randomUUID().slice(0, 8)}`;
                const at = { x: (x - 20) / PHOTO, y: y / s.photoH };
                change({
                  marks: [
                    ...paper.marks,
                    { id, item, page: n, kind: tool, x0: at.x, x1: at.x, y0: at.y, y1: at.y },
                  ],
                });
                setPicked(id);
                setTool(null);
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d) return;
                const r = e.currentTarget.getBoundingClientRect();
                const dx = (((e.clientX - d.x) / r.width) * WIDTH) / PHOTO;
                const dy = (((e.clientY - d.y) / r.height) * s.h) / s.photoH;
                if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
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
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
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
                  >
                    {x.s}
                  </text>
                ) : (
                  <g
                    key={i}
                    className={x.mark ? "mark" : undefined}
                    onPointerDown={
                      x.mark && !tool
                        ? (e) => {
                            e.stopPropagation();
                            const m = paper.marks.find((k) => k.id === x.mark)!;
                            e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                            drag.current = { id: m.id, x: e.clientX, y: e.clientY, from: m };
                            setPicked(m.id);
                            setItem(m.item);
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
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                ),
              )}
            </svg>
          ))}
        </div>
        <aside className="review-side grid content-start gap-3 p-3 text-sm">
          <div className="flex items-end gap-3">
            <p className="text-3xl font-bold text-red-700">
              {vn(total.got)}
              <span className="text-base font-normal">/{vn(total.max)}</span>
            </p>
            <Button className="ml-auto" size="sm" variant="ghost" disabled={busy} onClick={onAgain}>
              <RefreshCw />
              {busy ? "Đang chấm…" : "AI chấm lại"}
            </Button>
          </div>
          {paper.status === "error" && <p className="error-note">{paper.error}</p>}
          <label className="grid gap-1">
            Học sinh {paper.name && `(trên giấy: ${paper.name})`}
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={paper.studentId ?? ""}
              onChange={(e) => change({ studentId: e.target.value || null })}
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
          <p className="text-muted-foreground">
            Bấm một câu để sửa điểm, lời nhận xét hoặc thêm dấu. Dấu đỏ trên bài kéo để di chuyển.
          </p>
          {picked && (
            <Button size="sm" variant="outline" onClick={() => drop(picked)}>
              Xóa dấu đang chọn
            </Button>
          )}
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
                      setTool(null);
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
                                    onChange={(score) => onChange(setStep(paper, i, n, { score }))}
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
                            variant={tool === t.kind ? "default" : "outline"}
                            title={`${t.label}: bấm rồi chạm vào chỗ cần đánh dấu`}
                            aria-label={t.label}
                            onClick={() => setTool(tool === t.kind ? null : t.kind)}
                          >
                            <t.icon />
                          </Button>
                        ))}
                      </div>
                      {tool && <p className="text-primary">Chạm vào bài để đặt dấu.</p>}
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
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}
