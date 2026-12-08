// Thi trên giấy: print every student's own exam with its answer card, and scan the filled-in
// cards with the phone camera. The card geometry comes from pure paper.ts, reading it from
// pure omr.ts; this file only draws and runs the camera.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useServerFn } from "@tanstack/react-start";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { Camera, Check, Printer, RefreshCw, SkipForward, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { paperSheets, redrawPaperSheets, savePaperScan } from "@/lib/exam/paper.functions";
import type { PaperBundle, PaperSheetView, SavedScan } from "@/lib/exam/paper.server";
import {
  PART_TITLE,
  answersFromMarks,
  cardLayout,
  optionColumns,
  parseQrText,
  shortTextFits,
  withItemAnswer,
  type CardLayout,
  type SheetIssue,
} from "@/lib/exam/paper";
import {
  mergeReadings,
  readAnyCard,
  toGray,
  warpCard,
  type CardReading,
  type Point,
} from "@/lib/exam/omr";
import { printedCardLayouts } from "@/lib/exam/paper-layout-v1";
import { scoreAttempt, studentQuestion, type StudentQuestion } from "@/lib/exam/assignment";
import { OPTION_LETTERS, STATEMENT_LETTERS, type QuestionKind } from "@/lib/exam/questions";
import type { StudentAnswer } from "@/lib/exam/grading";
import { ExamMath } from "./ExamMath";

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

const fmt = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

// ---------- the answer card ----------

function QrPath({ text, x, y, size }: { text: string; x: number; y: number; size: number }) {
  const d = useMemo(() => {
    const q = QRCode.create(text, { errorCorrectionLevel: "Q" }); // the text is always 47 characters: version 3, as "M" would be
    const n = q.modules.size;
    const m = size / n;
    let path = "";
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        if (q.modules.data[r * n + c])
          path += `M${(x + c * m).toFixed(3)} ${(y + r * m).toFixed(3)}h${m.toFixed(3)}v${m.toFixed(3)}h${(-m).toFixed(3)}z`;
    return path;
  }, [text, x, y, size]);
  return <path d={d} fill="#000" />;
}

/**
 * The answer card as an SVG in millimetres. With `marks` the bubbles show what was read
 * (blue = filled, amber ring = unsure) and can be tapped to change.
 */
export function AnswerCard({
  layout,
  qr,
  lines,
  marks,
  unsure,
  onToggle,
  className,
}: {
  layout: CardLayout;
  qr: string;
  lines: string[];
  marks?: boolean[];
  unsure?: boolean[];
  onToggle?: (i: number) => void;
  className?: string;
}) {
  const f = 5;
  return (
    <svg
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      width={marks ? "100%" : `${layout.width}mm`}
      height={marks ? undefined : `${layout.height}mm`}
      className={className}
      style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
      role="img"
      aria-label="Phiếu tô đáp án"
    >
      <rect x="0" y="0" width={layout.width} height={layout.height} fill="#fff" />
      <rect
        x={f / 2}
        y={f / 2}
        width={layout.width - f}
        height={layout.height - f}
        fill="none"
        stroke="#bbb"
        strokeWidth="0.2"
      />
      {layout.fiducials.map(([cx, cy], i) => (
        <rect key={i} x={cx - f / 2} y={cy - f / 2} width={f} height={f} fill="#000" />
      ))}
      <QrPath text={qr} x={layout.qr.x} y={layout.qr.y} size={layout.qr.size} />
      {layout.header.compact ? (
        // two lines across the card: name + class and code, then the instruction
        <>
          <text x={layout.header.x} y={layout.header.y} fontSize={3.6} fill="#000">
            <tspan fontWeight={700}>{lines[0]}</tspan>
            <tspan fontSize={3} dx={6}>
              {lines[1]}
            </tspan>
          </text>
          <text x={layout.header.x} y={layout.header.y + 4.6} fontSize={2.9} fill="#000">
            {lines[3]}
          </text>
        </>
      ) : (
        lines.map((t, i) => (
          <text
            key={i}
            x={layout.header.x}
            y={layout.header.y + i * 4.6}
            fontSize={i === 0 ? 3.6 : 3}
            fontWeight={i === 0 ? 700 : 400}
            fill="#000"
          >
            {t}
          </text>
        ))
      )}
      {layout.texts.map((t, i) => (
        <text
          key={i}
          x={t.x}
          y={t.y}
          fontSize={t.size}
          fontWeight={t.bold ? 700 : 400}
          textAnchor={t.anchor ?? "start"}
          fill="#000"
        >
          {t.text}
        </text>
      ))}
      {layout.bubbles.map((b, i) => {
        const on = marks?.[i] ?? false;
        const doubt = unsure?.[i] ?? false;
        return (
          <g
            key={i}
            onClick={onToggle ? () => onToggle(i) : undefined}
            style={onToggle ? { cursor: "pointer" } : undefined}
          >
            {onToggle && <circle cx={b.x} cy={b.y} r={b.r + 0.9} fill="transparent" />}
            <circle
              cx={b.x}
              cy={b.y}
              r={b.r}
              fill={on ? "#2563eb" : "#fff"}
              stroke={doubt ? "#f59e0b" : "#000"}
              strokeWidth={doubt ? 0.6 : 0.22}
            />
            <text
              x={b.x}
              y={b.y + b.r * 0.42}
              fontSize={b.r * 1.15}
              textAnchor="middle"
              fill={on ? "#fff" : "#a3a3a3"}
              style={{ pointerEvents: "none" }}
            >
              {b.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function cardLines(sheet: PaperSheetView, bundle: PaperBundle): string[] {
  return [
    `Họ tên: ${sheet.fullName}`,
    `Lớp: ${bundle.assignment.className} · Mã phiếu: ${sheet.code}`,
    bundle.assignment.title.slice(0, 70),
    "Tô kín một ô cho mỗi câu bằng bút chì hoặc bút bi đen. Không gấp, không làm bẩn 4 ô vuông đen.",
  ];
}

// ---------- printing ----------

/** A picture on paper: small and never split across pages (3D models cannot be printed). */
function PrintedPicture({
  media,
  kind,
}: {
  media: StudentQuestion["media"] | null | undefined;
  kind: "stem" | "option";
}) {
  if (!media) return null;
  if (media.kind !== "image")
    return <p className="text-[9pt] italic">(hình 3D: xem trên bảng hoặc trên máy)</p>;
  return (
    <img
      src={media.src}
      alt={media.alt ?? "Hình"}
      className={kind === "stem" ? "paper-figure" : "paper-figure paper-figure-small"}
      draggable={false}
    />
  );
}

/**
 * A question laid out like a printed exam: pictures small; the four pictures of options or
 * đúng/sai statements side by side under the text instead of one under each line.
 */
function PrintedQuestion({ n, q }: { n: number; q: StudentQuestion }) {
  const lines = q.kind === "mcq" ? q.options : q.kind === "tf" ? q.statements : [];
  const labels =
    q.kind === "mcq" ? OPTION_LETTERS.map((l) => `${l}.`) : STATEMENT_LETTERS.map((l) => `${l})`);
  const media = q.kind === "short" ? undefined : q.optionMedia;
  const pictures = media?.some(Boolean) ? media : null;
  // a figure goes to the right of the question's text, as in a printed exam, not under it
  const beside = q.media?.kind === "image";
  const columns =
    q.kind === "short" || !lines.length ? 1 : optionColumns(lines, false, beside ? 0.6 : 1, q.kind);
  const text = (
    <>
      <div className="paper-stem flex gap-1.5">
        <b className="shrink-0">Câu {n}.</b>
        <div className="min-w-0 flex-1">
          <ExamMath text={q.stem} />
          {!beside && <PrintedPicture media={q.media} kind="stem" />}
        </div>
      </div>
      {lines.length > 0 && (
        <div
          className={`paper-lines grid gap-x-4 pl-6 ${
            { 1: "grid-cols-1", 2: "grid-cols-2", 4: "grid-cols-4" }[columns]
          }`}
        >
          {lines.map((t, i) => (
            <div key={i} className="flex gap-1">
              <b className="shrink-0">{labels[i]}</b>
              <div className="min-w-0">
                <ExamMath text={t} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
  return (
    <div className="paper-question">
      {beside ? (
        <div className="paper-beside">
          <div className="min-w-0">{text}</div>
          <PrintedPicture media={q.media} kind="stem" />
        </div>
      ) : (
        text
      )}
      {pictures && (
        <div className="paper-pictures grid grid-cols-4 gap-2 pl-6">
          {pictures.map((m, i) =>
            m ? (
              <figure key={i} className="m-0 text-center">
                <PrintedPicture media={m} kind="option" />
                <figcaption className="text-[9.5pt] font-bold leading-tight">
                  {q.kind === "mcq"
                    ? `Hình ${OPTION_LETTERS[i]}`
                    : `Hình ý ${STATEMENT_LETTERS[i]})`}
                </figcaption>
              </figure>
            ) : (
              <div key={i} />
            ),
          )}
        </div>
      )}
    </div>
  );
}

export function PrintedSheet({ sheet, bundle }: { sheet: PaperSheetView; bundle: PaperBundle }) {
  const kinds = sheet.items.map((i) => i.kind) as QuestionKind[];
  const layout = useMemo(() => cardLayout(kinds), [kinds.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const questions = sheet.items.map((item) => {
    const body = bundle.bodies[item.questionId];
    return body ? studentQuestion(body, item) : null;
  });
  let part: QuestionKind | null = null;
  return (
    <section className="paper-sheet">
      {/* a table so the browser repeats the name line at the top of every printed page:
          a page that comes loose from the stapled sheet still says whose it is */}
      <table className="paper-flow">
        <thead>
          <tr>
            <td className="paper-runhead">
              {sheet.fullName} · Lớp {bundle.assignment.className} · Mã phiếu {sheet.code}
            </td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <AnswerCard layout={layout} qr={sheet.qr} lines={cardLines(sheet, bundle)} />
              {/* one line: class and sheet code are on the card already */}
              <h2 className="paper-title">
                <span className="uppercase">{bundle.assignment.title}</span>
                <span className="paper-title-time">
                  {" "}
                  · Thời gian làm bài: {bundle.assignment.durationMinutes} phút
                </span>
              </h2>
            </td>
          </tr>
          {questions.map((q, i) => {
            const kind = sheet.items[i]!.kind as QuestionKind;
            const heading = kind !== part ? PART_TITLE[kind] : null;
            part = kind;
            return (
              <tr key={i}>
                <td>
                  {heading && <h3 className="paper-part">{heading}</h3>}
                  {q ? (
                    <PrintedQuestion n={i + 1} q={q} />
                  ) : (
                    <p className="paper-question italic">Câu {i + 1}. (Câu hỏi đã bị xóa)</p>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** Full-screen print view of the sheets: the browser's print turns it into paper or a PDF. */
export function PaperPrint({
  assignmentId,
  onClose,
}: {
  assignmentId: string;
  onClose: () => void;
}) {
  const load = useServerFn(paperSheets);
  const redraw = useServerFn(redrawPaperSheets);
  const [bundle, setBundle] = useState<(PaperBundle & { made: number }) | null>(null);
  const [error, setError] = useState("");
  const [only, setOnly] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setError("");
    try {
      setBundle(await load({ data: { assignmentId, prepare: true } }));
    } catch (e) {
      setError(message(e));
    }
  }, [load, assignmentId]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const shown = bundle ? bundle.sheets.filter((s) => !only || s.id === only) : [];

  async function print() {
    // every picture must be loaded before the browser lays the pages out
    await Promise.all(
      Array.from(document.querySelectorAll<HTMLImageElement>(".paper-print-root img")).map((img) =>
        img.complete ? Promise.resolve() : img.decode().catch(() => undefined),
      ),
    );
    window.print();
  }

  return createPortal(
    <div className="paper-print-root fixed inset-0 z-[60] overflow-auto bg-neutral-100">
      <div className="paper-print-toolbar sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-white p-3 shadow-sm">
        <b className="mr-2">In đề giấy{bundle ? ` · ${bundle.assignment.title}` : ""}</b>
        {bundle && (
          <>
            <select
              className="entry-select"
              aria-label="Học sinh"
              value={only}
              onChange={(e) => setOnly(e.target.value)}
            >
              <option value="">Cả lớp ({bundle.sheets.length} đề)</option>
              {bundle.sheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} · {s.code}
                  {s.scannedAt ? " (đã chấm)" : ""}
                </option>
              ))}
            </select>
            <Button onClick={() => void print()} disabled={!shown.length}>
              <Printer /> In / Lưu PDF
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              title="Bốc đề mới cho các em chưa được chấm (đề đã in trước đó sẽ không quét được nữa)"
              onClick={() => {
                if (
                  !window.confirm(
                    "Bốc lại đề mới cho mọi em CHƯA được chấm? Các tờ đề đã in trước đó của các em này sẽ không quét được nữa.",
                  )
                )
                  return;
                setBusy(true);
                void redraw({ data: { assignmentId } })
                  .then(refresh)
                  .catch((e) => setError(message(e)))
                  .finally(() => setBusy(false));
              }}
            >
              <RefreshCw /> Bốc lại đề
            </Button>
          </>
        )}
        <Button variant="ghost" className="ml-auto" onClick={onClose}>
          <X /> Đóng
        </Button>
        {bundle && (
          <p className="basis-full text-xs text-muted-foreground">
            Mỗi em một đề riêng, mỗi đề một trang mới. Trong hộp thoại in chọn khổ A4, tỉ lệ 100%
            (không “vừa trang”), bỏ đầu trang/chân trang; chọn “Lưu dưới dạng PDF” để tải file về.
            {bundle.made ? ` Vừa bốc đề cho ${bundle.made} em.` : ""}
          </p>
        )}
      </div>
      {error && <p className="m-4 text-destructive">{error}</p>}
      {!bundle && !error && <p className="m-4 text-muted-foreground">Đang bốc đề cho cả lớp…</p>}
      {bundle && !bundle.sheets.length && (
        <p className="m-4 text-muted-foreground">Lớp chưa có học sinh nào.</p>
      )}
      <div className="paper-pages mx-auto">
        {shown.map((s) => (
          <PrintedSheet key={s.id} sheet={s} bundle={bundle!} />
        ))}
      </div>
    </div>,
    document.body,
  );
}

// ---------- scanning ----------

const DELAY_KEY = "quet-bai.cho";

function readDelay(): number {
  try {
    const v = Number(window.localStorage.getItem(DELAY_KEY));
    return Number.isFinite(v) &&
      v >= 0 &&
      v <= 10 &&
      window.localStorage.getItem(DELAY_KEY) !== null
      ? v
      : 2;
  } catch {
    return 2;
  }
}

export interface Pending {
  sheet: PaperSheetView;
  qr: string;
  layout: CardLayout;
  marks: boolean[];
  unsure: boolean[];
  /** the marks as read, to tell whether the teacher changed something */
  read: boolean[];
  /** questions in the "Sửa câu" list: those with an issue when read, and any the teacher adds */
  rows: number[];
  /** questions the teacher has confirmed or set by hand: their issues are settled */
  confirmed: number[];
  /** the straightened card as a JPEG data URL, kept with the paper */
  photo: string | null;
}

export function issuesOf(
  p: Pick<Pending, "sheet" | "layout" | "marks" | "unsure" | "read"> & {
    confirmed?: number[];
  },
): SheetIssue[] {
  const kinds = p.sheet.items.map((i) => i.kind) as QuestionKind[];
  const { issues } = answersFromMarks(kinds, p.layout.bubbles, p.marks);
  const doubtful = new Set(
    p.layout.bubbles.flatMap((b, i) => (p.unsure[i] && p.marks[i] === p.read[i] ? [b.item] : [])),
  );
  return [
    ...issues,
    ...[...doubtful]
      .filter((item) => !issues.some((x) => x.item === item))
      .map((item) => ({ item, text: "có ô tô mờ, cần xem lại" })),
  ]
    .filter((x) => !p.confirmed?.includes(x.item))
    .sort((a, b) => a.item - b.item);
}

/** The card straightened out of the camera picture, as a JPEG for keeping with the paper. */
function cardPhoto(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  toImage: number[],
  layout: CardLayout,
): string | null {
  try {
    const img = warpCard(rgba, width, height, toImage, layout, 6, 4);
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
    for (const q of [0.82, 0.7, 0.55]) {
      const url = c.toDataURL("image/jpeg", q);
      if (url.length < 1_000_000) return url;
    }
  } catch {
    // no photo: the paper is saved all the same
  }
  return null;
}

const answerText = (a: StudentAnswer | null | undefined): string => {
  if (!a) return "bỏ trống";
  if (a.kind === "mcq") return a.choice === null ? "bỏ trống" : OPTION_LETTERS[a.choice]!;
  if (a.kind === "tf")
    return a.choices
      .map((c, i) => `${STATEMENT_LETTERS[i]}) ${c === null ? "–" : c ? "Đ" : "S"}`)
      .join("  ");
  return a.text || "bỏ trống";
};

/** One question of the "Sửa câu" list: what the machine read, and buttons to set the answer. */
function ItemEditor({
  item,
  kind,
  answer,
  issue,
  confirmed,
  onSet,
  onConfirm,
}: {
  item: number;
  kind: QuestionKind;
  answer: StudentAnswer | null;
  issue: string | null;
  confirmed: boolean;
  onSet: (a: StudentAnswer | null) => void;
  onConfirm: () => void;
}) {
  const [text, setText] = useState(answer?.kind === "short" ? answer.text : "");
  useEffect(() => setText(answer?.kind === "short" ? answer.text : ""), [answer]);
  const pick = "h-8 min-w-8 rounded border px-2 text-sm font-semibold";
  const on = "border-blue-700 bg-blue-700 text-white";
  const off = "border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100";
  return (
    <li className="rounded border border-neutral-200 p-2">
      <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <b>Câu {item + 1}</b>
        <span>
          Đang lấy: <b>{answerText(answer)}</b>
        </span>
        {issue && <span className="text-amber-800">({issue})</span>}
        {confirmed && !issue && <span className="text-green-700">✓ đã xác nhận</span>}
        {issue && (
          <Button size="sm" variant="outline" className="ml-auto h-7" onClick={onConfirm}>
            <Check /> Đúng như vậy
          </Button>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {kind === "mcq" && (
          <>
            {OPTION_LETTERS.slice(0, 4).map((l, c) => (
              <button
                key={l}
                type="button"
                className={`${pick} ${answer?.kind === "mcq" && answer.choice === c ? on : off}`}
                onClick={() => onSet({ kind: "mcq", choice: c })}
              >
                {l}
              </button>
            ))}
            <button
              type="button"
              className={`${pick} ${!answer || (answer.kind === "mcq" && answer.choice === null) ? on : off}`}
              onClick={() => onSet(null)}
            >
              Bỏ trống
            </button>
          </>
        )}
        {kind === "tf" &&
          STATEMENT_LETTERS.slice(0, 4).map((l, st) => {
            const cur = answer?.kind === "tf" ? (answer.choices[st] ?? null) : null;
            const set = (v: boolean | null) => {
              const choices = [0, 1, 2, 3].map((k) =>
                k === st ? v : answer?.kind === "tf" ? (answer.choices[k] ?? null) : null,
              );
              onSet(choices.some((x) => x !== null) ? { kind: "tf", choices } : null);
            };
            return (
              <span key={l} className="mr-2 inline-flex items-center gap-1 text-sm">
                {l})
                <button
                  type="button"
                  className={`${pick} ${cur === true ? on : off}`}
                  onClick={() => set(true)}
                >
                  Đ
                </button>
                <button
                  type="button"
                  className={`${pick} ${cur === false ? on : off}`}
                  onClick={() => set(false)}
                >
                  S
                </button>
                <button
                  type="button"
                  className={`${pick} ${cur === null ? on : off}`}
                  onClick={() => set(null)}
                >
                  –
                </button>
              </span>
            );
          })}
        {kind === "short" && (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const t = text.trim().replace(".", ",");
              if (shortTextFits(t)) onSet(t ? { kind: "short", text: t } : null);
            }}
          >
            <input
              className="h-8 w-28 rounded border border-neutral-300 px-2 font-mono"
              aria-label={`Đáp án câu ${item + 1}`}
              inputMode="decimal"
              value={text}
              maxLength={4}
              onChange={(e) => setText(e.target.value)}
            />
            <Button
              size="sm"
              type="submit"
              className="h-8"
              disabled={!shortTextFits(text.trim().replace(".", ","))}
            >
              Đặt
            </Button>
            <span className="text-xs text-neutral-500">
              tối đa 4 ký tự: dấu - đầu, dấu phẩy, chữ số
            </span>
          </form>
        )}
      </div>
    </li>
  );
}

/**
 * "Sửa câu": the questions the machine was unsure of (and any the teacher adds), each with the
 * answer being taken and buttons to confirm it or set another — no need to scan again.
 */
export function EditList({
  pending,
  answers,
  issues,
  onChange,
}: {
  pending: Pending;
  answers: (StudentAnswer | null)[];
  issues: SheetIssue[];
  onChange: (f: (p: Pending) => Pending) => void;
}) {
  const n = pending.sheet.items.length;
  const confirm = (item: number) => (p: Pending) =>
    p.confirmed.includes(item) ? p : { ...p, confirmed: [...p.confirmed, item] };
  return (
    <div className="mt-2 rounded border border-amber-300 bg-amber-50 p-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <b>
          {issues.length
            ? `Cần xem lại ${new Set(issues.map((x) => x.item)).size} câu`
            : pending.rows.length
              ? "Đã xác nhận hết, bấm Lưu"
              : "Máy đọc rõ cả phiếu"}
        </b>
        <label className="ml-auto flex items-center gap-1">
          Sửa câu
          <select
            className="rounded border border-neutral-300 bg-white px-1 py-0.5"
            aria-label="Sửa câu"
            value=""
            onChange={(e) => {
              const item = Number(e.target.value);
              onChange((p) =>
                p.rows.includes(item) ? p : { ...p, rows: [...p.rows, item].sort((a, b) => a - b) },
              );
            }}
          >
            <option value="">chọn…</option>
            {Array.from({ length: n }, (_, i) => (
              <option key={i} value={i}>
                Câu {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      {pending.rows.length > 0 && (
        <ul className="mt-1 grid gap-1">
          {pending.rows.map((item) => (
            <ItemEditor
              key={item}
              item={item}
              kind={pending.sheet.items[item]!.kind as QuestionKind}
              answer={answers[item] ?? null}
              issue={
                issues
                  .filter((x) => x.item === item)
                  .map((x) => x.text)
                  .join("; ") || null
              }
              confirmed={pending.confirmed.includes(item)}
              onConfirm={() => onChange(confirm(item))}
              onSet={(a) =>
                onChange((p) =>
                  confirm(item)({
                    ...p,
                    marks: withItemAnswer(p.layout.bubbles, p.marks, item, a),
                  }),
                )
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Full-screen camera that reads the cards one after another. */
export function PaperScanner({
  assignmentId,
  onClose,
  onSaved,
}: {
  assignmentId: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const load = useServerFn(paperSheets);
  const save = useServerFn(savePaperScan);
  const [bundle, setBundle] = useState<PaperBundle | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Đang mở camera…");
  const [pending, setPending] = useState<Pending | null>(null);
  const [delay, setDelay] = useState(readDelay);
  const [left, setLeft] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  /** the teacher touched the result: no automatic save for this sheet */
  const [hold, setHold] = useState(false);
  const [done, setDone] = useState<SavedScan[]>([]);
  const [scanned, setScanned] = useState<Set<string>>(new Set());
  const video = useRef<HTMLVideoElement>(null);
  const pendingRef = useRef<Pending | null>(null);
  pendingRef.current = pending;
  /** sheets saved in this session: ignored while they stay in front of the camera */
  const seen = useRef(new Map<string, number>());
  /** the QR code's text and corners last seen in the picture, and when */
  const lastQr = useRef<{ data: string; corners: Point[]; at: number } | null>(null);
  /** the previous frame's reading of the card in view, and how many frames it has disagreed */
  const last = useRef<{ id: string; layout: number; reading: CardReading; tries: number } | null>(
    null,
  );
  /** picture size the QR code was last found at, and how many ticks found nothing */
  const qrSize = useRef(900);
  const missStreak = useRef(0);

  useEffect(() => {
    load({ data: { assignmentId, prepare: false } })
      .then((b) => {
        setBundle(b);
        setScanned(new Set(b.sheets.filter((s) => s.scannedAt).map((s) => s.id)));
      })
      .catch((e) => setError(message(e)));
  }, [load, assignmentId]);

  const sheets = useMemo(
    () => new Map((bundle?.sheets ?? []).map((s) => [s.id, s] as const)),
    [bundle],
  );
  // every layout the sheet may have been printed with (sheets printed before a layout change)
  const layouts = useMemo(() => new Map<string, CardLayout[]>(), []);
  const layoutsOf = useCallback(
    (s: PaperSheetView) => {
      let l = layouts.get(s.id);
      if (!l) {
        l = printedCardLayouts(s.items.map((i) => i.kind) as QuestionKind[]);
        layouts.set(s.id, l);
      }
      return l;
    },
    [layouts],
  );

  // camera
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    navigator.mediaDevices
      ?.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
        setStatus("Đưa cả phiếu (đủ 4 ô vuông đen) vào khung hình");
      })
      .catch(() =>
        setError(
          "Không mở được camera. Hãy cho phép trang dùng camera (biểu tượng ổ khóa cạnh địa chỉ web) rồi mở lại.",
        ),
      );
    if (!navigator.mediaDevices) setError("Trình duyệt này không cho dùng camera.");
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // reading loop
  useEffect(() => {
    if (!bundle) return;
    const full = document.createElement("canvas");
    const small = document.createElement("canvas");
    let timer = 0;
    let alive = true;
    const tick = () => {
      if (!alive) return;
      timer = window.setTimeout(tick, 220);
      const v = video.current;
      if (pendingRef.current || !v || v.readyState < 2 || !v.videoWidth) return;
      const W = v.videoWidth;
      const H = v.videoHeight;
      // the QR code on a smaller picture first (fast); when the card is far away, a larger one
      // (a part of the picture: dark filled bubbles can hide the code from the whole-picture search)
      const findQr = (side: number, [x0, y0, rw, rh] = [0, 0, W, H]) => {
        const k = Math.min(1, side / Math.max(rw, rh));
        small.width = Math.round(rw * k);
        small.height = Math.round(rh * k);
        const sctx = small.getContext("2d", { willReadFrequently: true });
        if (!sctx) return null;
        sctx.drawImage(v, x0, y0, rw, rh, 0, 0, small.width, small.height);
        const img = sctx.getImageData(0, 0, small.width, small.height);
        const found = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        return found
          ? {
              found,
              toPicture: (p: { x: number; y: number }): Point => [x0 + p.x / k, y0 + p.y / k],
            }
          : null;
      };
      // one size a tick, starting from the one that last worked (a phone stays fast)
      const sides = [900, 1300, 1920];
      const order = [qrSize.current, ...sides.filter((x) => x !== qrSize.current)];
      let hit: ReturnType<typeof findQr> = null;
      for (const side of order.slice(0, missStreak.current > 2 ? 2 : 1)) {
        hit = findQr(side);
        if (hit) {
          qrSize.current = side;
          break;
        }
      }
      if (!hit && missStreak.current > 0) {
        // one corner of the picture a tick (the code sits in the card's top-left corner)
        const q = missStreak.current % 4;
        const rw = Math.round(W * 0.6);
        const rh = Math.round(H * 0.6);
        hit = findQr(qrSize.current, [q % 2 ? W - rw : 0, q > 1 ? H - rh : 0, rw, rh]);
      }
      if (!hit) {
        missStreak.current++;
        // try the next size on the next tick
        if (missStreak.current % 2 === 0)
          qrSize.current = sides[(sides.indexOf(qrSize.current) + 1) % sides.length]!;
      } else missStreak.current = 0;
      // Where the QR code is in the picture. A frame that misses it (dark filled bubbles beside
      // it, a moment's blur) keeps the last place seen for a second, so the frames read so far are
      // not thrown away; if the card has moved, the corner squares no longer fit and it is
      // simply not read.
      const t = Date.now();
      let qrSeen: { data: string; corners: Point[] } | null = null;
      if (hit) {
        const L = hit.found.location;
        qrSeen = {
          data: hit.found.data,
          corners: [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner].map(
            hit.toPicture,
          ),
        };
        lastQr.current = { ...qrSeen, at: t };
      } else if (lastQr.current && t - lastQr.current.at < 1200) qrSeen = lastQr.current;
      if (!qrSeen) {
        last.current = null;
        setStatus("Đưa cả phiếu (đủ 4 ô vuông đen) vào khung hình");
        return;
      }
      const code = qrSeen;
      const parsed = parseQrText(code.data);
      const sheet = parsed ? sheets.get(parsed.sheetId) : undefined;
      if (!sheet) {
        setStatus(parsed ? "Phiếu này thuộc bài giao khác" : "Mã QR không phải phiếu của bài này");
        return;
      }
      const now = Date.now();
      const savedAt = seen.current.get(sheet.id);
      if (savedAt !== undefined && now - savedAt < 1500) {
        seen.current.set(sheet.id, now);
        setStatus(`Đã lưu bài của ${sheet.fullName}. Đưa phiếu tiếp theo vào.`);
        return;
      }
      full.width = W;
      full.height = H;
      const fctx = full.getContext("2d", { willReadFrequently: true });
      if (!fctx) return;
      fctx.drawImage(v, 0, 0, W, H);
      const rgba = fctx.getImageData(0, 0, W, H).data;
      const gray = toGray(rgba, W, H);
      const corners = code.corners;
      const found = readAnyCard(gray, layoutsOf(sheet), corners);
      if (!found) {
        last.current = null;
        setStatus(`Thấy phiếu của ${sheet.fullName}: đưa đủ 4 ô vuông đen vào khung, giữ yên máy`);
        return;
      }
      const { layout } = found;
      // Two frames in a row must agree (the picture is steady). A light or rubbed-out mark right
      // at the threshold flickers between frames: it doesn't block agreement, it is only marked
      // unsure; and after a few frames that still disagree, their average is taken, with every
      // flickering bubble marked unsure for the teacher to look at, so no card waits forever.
      const li = layoutsOf(sheet).indexOf(layout);
      const prev = last.current;
      if (!prev || prev.id !== sheet.id || prev.layout !== li) {
        last.current = { id: sheet.id, layout: li, reading: found.reading, tries: 0 };
        setStatus(`Đang đọc phiếu của ${sheet.fullName}…`);
        return;
      }
      const merged = mergeReadings(prev.reading, found.reading);
      // a few flickering bubbles: a borderline mark; many: the card is still moving
      if (!merged.agree && (prev.tries < 3 || merged.flickering > 4)) {
        last.current = {
          ...prev,
          reading: found.reading,
          tries: merged.flickering > 4 ? 0 : prev.tries + 1,
        };
        setStatus(`Đang đọc phiếu của ${sheet.fullName}… giữ yên máy`);
        return;
      }
      const reading = merged.reading;
      last.current = null;
      const base = {
        sheet,
        qr: code.data,
        layout,
        marks: reading.filled,
        unsure: reading.unsure,
        read: reading.filled,
      };
      setPending({
        ...base,
        rows: [...new Set(issuesOf(base).map((x) => x.item))],
        confirmed: [],
        photo: cardPhoto(rgba, W, H, reading.toImage, layout),
      });
    };
    tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [bundle, sheets, layoutsOf]);

  const issues = pending ? issuesOf(pending) : [];
  const edited = pending ? pending.marks.some((m, i) => m !== pending.read[i]) : false;
  const rescan = pending ? scanned.has(pending.sheet.id) : false;
  const auto = !!pending && delay > 0 && !issues.length && !edited && !rescan && !saving && !hold;
  useEffect(() => setHold(false), [pending?.sheet.id, pending?.read]);
  const preview = useMemo(() => {
    if (!pending || !bundle) return null;
    const kinds = pending.sheet.items.map((i) => i.kind) as QuestionKind[];
    const { answers } = answersFromMarks(kinds, pending.layout.bubbles, pending.marks);
    const graded = scoreAttempt(
      pending.sheet.items,
      pending.sheet.items.map((i) => bundle.bodies[i.questionId] ?? null),
      answers,
      bundle.assignment.scale,
    );
    return { answers, graded };
  }, [pending, bundle]);

  // one save at a time: the countdown and a tap on Lưu can land together
  const savingRef = useRef(false);
  const commit = useCallback(async () => {
    const p = pendingRef.current;
    if (!p || !preview || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      const r = await save({
        data: {
          assignmentId,
          qr: p.qr,
          answers: preview.answers as (StudentAnswer | null)[],
          ...(p.photo ? { photo: p.photo } : {}),
        },
      });
      seen.current.set(p.sheet.id, Date.now());
      setScanned((x) => new Set(x).add(p.sheet.id));
      setDone((d) => [r, ...d.filter((x) => x.sheetId !== r.sheetId)]);
      setPending(null);
      onSaved?.();
    } catch (e) {
      setError(message(e));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [assignmentId, preview, save, onSaved]);

  // automatic save after the chosen delay (only a clean, unchanged, first reading)
  useEffect(() => {
    if (!auto) {
      setLeft(null);
      return;
    }
    const end = Date.now() + delay * 1000;
    setLeft(delay);
    const t = window.setInterval(() => {
      const ms = end - Date.now();
      if (ms <= 0) {
        window.clearInterval(t);
        setLeft(0);
        void commit();
      } else setLeft(Math.ceil(ms / 1000));
    }, 100);
    return () => window.clearInterval(t);
  }, [auto, delay, commit]);

  const total = bundle?.sheets.length ?? 0;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white">
      <div className="flex flex-wrap items-center gap-2 bg-neutral-900 p-2 text-sm">
        <Camera className="size-4" />
        <b className="mr-2">Quét bài{bundle ? ` · ${bundle.assignment.title}` : ""}</b>
        <span className="text-neutral-300">
          Đã chấm {scanned.size}/{total}
        </span>
        <label className="ml-auto flex items-center gap-1">
          Tự lưu sau
          <select
            className="rounded bg-neutral-800 px-1 py-0.5"
            aria-label="Tự lưu sau"
            value={delay}
            onChange={(e) => {
              const v = Number(e.target.value);
              setDelay(v);
              try {
                window.localStorage.setItem(DELAY_KEY, String(v));
              } catch {
                // not remembered
              }
            }}
          >
            <option value={0}>Không tự lưu</option>
            {[1, 2, 3, 5, 8].map((n) => (
              <option key={n} value={n}>
                {n} giây
              </option>
            ))}
          </select>
        </label>
        <Button size="sm" variant="secondary" onClick={onClose}>
          <X /> Đóng
        </Button>
      </div>
      <div className="relative min-h-0 flex-1">
        <video
          ref={video}
          className="h-full w-full object-contain"
          playsInline
          muted
          aria-label="Camera"
        />
        {!pending && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit max-w-[90%] rounded bg-black/70 px-3 py-1.5 text-center text-sm">
            {status}
            <div className="text-xs text-neutral-300">
              Đặt phiếu trên mặt phẳng, đủ sáng, xoay ngang điện thoại nếu phiếu không vừa khung.
            </div>
          </div>
        )}
        {error && (
          <p className="absolute inset-x-2 top-2 rounded bg-red-600 px-3 py-2 text-sm">{error}</p>
        )}
        {pending && preview && (
          <div className="absolute inset-0 overflow-auto bg-black/60 p-2">
            <div
              className="mx-auto max-w-3xl rounded-lg bg-white p-3 text-neutral-900"
              onPointerDown={(e) => {
                // touching the result (not its buttons) stops the automatic save
                if (!(e.target as HTMLElement).closest("button")) setHold(true);
              }}
            >
              <div className="flex flex-wrap items-baseline gap-x-3">
                <b className="text-lg">{pending.sheet.fullName}</b>
                <span className="text-sm text-neutral-600">Mã phiếu {pending.sheet.code}</span>
                <span className="ml-auto text-lg font-bold text-blue-700">
                  {fmt(preview.graded.score)} điểm
                </span>
              </div>
              <p className="text-xs text-neutral-600">
                Đúng {preview.graded.correctCount}/{pending.sheet.items.length} câu (dự kiến). Sửa
                đáp án ở danh sách bên dưới, hoặc chạm vào một ô trên phiếu.
              </p>
              {rescan && (
                <p className="mt-1 rounded bg-amber-100 px-2 py-1 text-sm text-amber-900">
                  Phiếu này đã được chấm trước đó. Bấm Lưu để ghi đè bài cũ.
                </p>
              )}
              <EditList
                pending={pending}
                answers={preview.answers}
                issues={issues}
                onChange={(f) => setPending((p) => (p ? f(p) : p))}
              />
              <AnswerCard
                className="mt-2"
                layout={pending.layout}
                qr={pending.qr}
                lines={[`Họ tên: ${pending.sheet.fullName}`, `Mã phiếu: ${pending.sheet.code}`]}
                marks={pending.marks}
                unsure={pending.unsure}
                onToggle={(i) =>
                  setPending((p) =>
                    p ? { ...p, marks: p.marks.map((m, j) => (j === i ? !m : m)) } : p,
                  )
                }
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button disabled={saving} onClick={() => void commit()}>
                  <Check />{" "}
                  {saving
                    ? "Đang lưu…"
                    : left !== null
                      ? `Lưu (${left})`
                      : issues.length
                        ? `Lưu (còn ${issues.length} câu chưa xác nhận)`
                        : "Lưu và lấy điểm"}
                </Button>
                {edited && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      setPending((p) => (p ? { ...p, marks: p.read, confirmed: [] } : p))
                    }
                  >
                    <Undo2 /> Như máy đọc
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => {
                    if (pending) seen.current.set(pending.sheet.id, Date.now());
                    setPending(null);
                  }}
                >
                  <SkipForward /> Bỏ qua, quét lại
                </Button>
                {left !== null && (
                  <span className="text-xs text-neutral-600">
                    Tự lưu sau {left} giây — chạm vào phiếu để dừng và sửa
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      {done.length > 0 && (
        <ul className="max-h-28 overflow-auto bg-neutral-900 p-2 text-xs">
          {done.map((d) => (
            <li key={d.sheetId}>
              ✓ {d.fullName}: {fmt(d.score)} điểm ({d.correctCount ?? 0}/{d.total} câu đúng)
              {d.replaced ? " · đã ghi đè bài cũ" : ""}
            </li>
          ))}
        </ul>
      )}
    </div>,
    document.body,
  );
}
