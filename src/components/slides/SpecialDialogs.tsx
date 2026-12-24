// Windows for the lesson parts that are filled in rather than typed: films and GeoGebra, bảng
// biến thiên / xét dấu, the unit circle, worked solutions.
import { useState, type ReactNode } from "react";
import { Minus, Plus, Redo2, Undo2 } from "lucide-react";
import {
  geogebraAddress,
  parseTime,
  readGeoGebra,
  readVideo,
  showTime,
  videoAddress,
} from "@/lib/slides/embeds";
import type { ElementPatch } from "@/lib/slides/model";
import { TRIG_FNS, newTrig, snapAngle } from "@/lib/slides/trig";
import {
  MARKS,
  MAX_XS,
  SIGNS,
  addX,
  newSignRow,
  newVarTable,
  removeX,
  type VarTable,
} from "@/lib/slides/var-table";
import type { ElementType, SlideElement } from "@/lib/slides/types";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { NumberInput } from "../exam/NumberInput";
import { ElementView } from "./SlideCanvas";

export type SpecialKind = "video" | "geogebra" | "vartable" | "signtable" | "trig" | "steps";
export interface SpecialResult {
  type: ElementType;
  patch: ElementPatch;
}

/** Part of a slide drawn as the lesson will show it. */
function Preview({ el, live = false }: { el: SlideElement; live?: boolean }) {
  return (
    <div
      className="relative w-full overflow-hidden rounded-md border bg-white"
      style={{ aspectRatio: `${el.w * 16} / ${el.h * 9}` }}
    >
      <div
        className="absolute left-0 top-0"
        style={{ width: `${10_000 / el.w}%`, containerType: "inline-size" }}
      >
        <div style={{ position: "relative", width: "100cqw", aspectRatio: "16 / 9" }}>
          <ElementView el={{ ...el, x: 0, y: 0 }} visible edit={!live} />
        </div>
      </div>
    </div>
  );
}
const sample = (type: ElementType, w: number, h: number, patch: ElementPatch): SlideElement => ({
  id: "xem-thu",
  text: "",
  anim: "immediate",
  x: 0,
  y: 0,
  w,
  h,
  type,
  ...patch,
});

function Shell({
  title,
  about,
  children,
  ok,
  editing,
  onSave,
  onClose,
  actions,
}: {
  title: string;
  about: string;
  children: ReactNode;
  ok: boolean;
  editing: boolean;
  onSave: () => void;
  onClose: () => void;
  /** instead of "Chèn vào slide" */
  actions?: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{about}</DialogDescription>
        {children}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Hủy
          </Button>
          {actions ?? (
            <Button disabled={!ok} onClick={onSave}>
              {editing ? "Cập nhật" : "Chèn vào slide"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SpecialDialog({
  kind,
  el,
  onSave,
  onClose,
}: {
  kind: SpecialKind;
  /** the element being changed; null = a new one */
  el: SlideElement | null;
  onSave: (r: SpecialResult) => void;
  onClose: () => void;
}) {
  const p = { el, onSave, onClose };
  if (kind === "video") return <VideoForm {...p} />;
  if (kind === "geogebra") return <GeoGebraForm {...p} />;
  if (kind === "trig") return <TrigForm {...p} />;
  if (kind === "steps") return <StepsForm {...p} />;
  return <TableForm {...p} kind={kind} />;
}
interface Form {
  el: SlideElement | null;
  onSave: (r: SpecialResult) => void;
  onClose: () => void;
}

function VideoForm({ el, onSave, onClose }: Form) {
  const [url, setUrl] = useState(el?.video ? videoAddress(el.video) : "");
  const [from, setFrom] = useState(showTime(el?.video?.start));
  const [to, setTo] = useState(showTime(el?.video?.end));
  const read = readVideo(url);
  const start = from.trim() ? parseTime(from) : (read?.start ?? 0);
  const end = to.trim() ? parseTime(to) : 0;
  const timesOk = start !== null && end !== null && (!end || end > start);
  const video = read &&
    timesOk && { id: read.id, ...(start ? { start } : {}), ...(end ? { end } : {}) };
  return (
    <Shell
      title="Video YouTube"
      about="Mở video trên YouTube, bấm Chia sẻ, chép đường link rồi dán vào đây. Khi giảng cần có mạng."
      ok={!!video}
      editing={!!el}
      onSave={() => video && onSave({ type: "video", patch: { video } })}
      onClose={onClose}
    >
      <Input
        autoFocus
        aria-label="Đường link video"
        placeholder="https://youtu.be/…"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      {url.trim() && !read && (
        <p className="text-sm text-red-700">Đây không phải link video YouTube.</p>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Phát từ
          <Input
            className="w-24"
            placeholder="0:00"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2">
          đến
          <Input
            className="w-24"
            placeholder="hết"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <span className="text-muted-foreground">Ví dụ 1:30</span>
      </div>
      {!timesOk && (
        <p className="text-sm text-red-700">Giờ chưa đúng: ghi như 1:30, và “đến” sau “từ”.</p>
      )}
      {video && (
        <div className="max-w-md">
          <Preview el={sample("video", 60, 60, { video })} />
        </div>
      )}
    </Shell>
  );
}

function GeoGebraForm({ el, onSave, onClose }: Form) {
  const [url, setUrl] = useState(el?.geogebra ? geogebraAddress(el.geogebra) : "");
  const g = readGeoGebra(url);
  return (
    <Shell
      title="Hình GeoGebra"
      about="Mở hình trên geogebra.org, chép đường link rồi dán vào đây. Hình phải để chế độ công khai hoặc chia sẻ bằng link. Khi giảng cần có mạng."
      ok={!!g}
      editing={!!el}
      onSave={() => g && onSave({ type: "geogebra", patch: { geogebra: g } })}
      onClose={onClose}
    >
      <Input
        autoFocus
        aria-label="Đường link GeoGebra"
        placeholder="https://www.geogebra.org/m/…"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      {url.trim() && !g && (
        <p className="text-sm text-red-700">Đây không phải link hình trên geogebra.org.</p>
      )}
      {g && (
        <div className="max-w-lg">
          <Preview el={sample("geogebra", 76, 76, { geogebra: g })} live />
        </div>
      )}
    </Shell>
  );
}

function TrigForm({ el, onSave, onClose }: Form) {
  const [t, setT] = useState(el?.trig ?? newTrig());
  return (
    <Shell
      title="Đường tròn lượng giác"
      about="Khi giảng, kéo điểm M quanh đường tròn để thấy các giá trị thay đổi."
      ok
      editing={!!el}
      onSave={() => onSave({ type: "trig", patch: { trig: t } })}
      onClose={onClose}
    >
      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <div className="grid content-start gap-3 text-sm">
          <label className="flex items-center gap-2">
            Góc lúc đầu
            <NumberInput
              integer
              className="h-8 w-20"
              label="Góc lúc đầu (độ)"
              min={-360}
              max={360}
              value={t.deg}
              onChange={(deg) => setT({ ...t, deg })}
            />
            độ
          </label>
          <div className="flex flex-wrap gap-1">
            {[30, 45, 60, 90, 120, 135, 150, 180, 270].map((d) => (
              <Button
                key={d}
                size="sm"
                variant={snapAngle(t.deg) === d ? "secondary" : "outline"}
                className="h-7 px-2"
                onClick={() => setT({ ...t, deg: d })}
              >
                {d}°
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            {TRIG_FNS.map((f) => (
              <label key={f} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={t.show.includes(f)}
                  onChange={(e) =>
                    setT({
                      ...t,
                      show: TRIG_FNS.filter((x) =>
                        x === f ? e.target.checked : t.show.includes(x),
                      ),
                    })
                  }
                />
                {f}
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={!!t.rad}
              onChange={(e) => setT({ ...t, rad: e.target.checked })}
            />
            Ghi số đo rađian
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={t.snap !== false}
              onChange={(e) => setT({ ...t, snap: e.target.checked })}
            />
            Tự dừng ở góc đặc biệt
          </label>
        </div>
        <Preview el={sample("trig", el?.w ?? 68, el?.h ?? 72, { trig: t, fontSize: 20 })} live />
      </div>
    </Shell>
  );
}

function StepsForm({ el, onSave, onClose }: Form) {
  const [text, setText] = useState(el?.text ?? "");
  const size = el?.fontSize ?? 28;
  return (
    <Shell
      title="Lời giải từng dòng"
      about="Mỗi dòng một bước. Dấu =, ≤, => , <=> của các dòng tự thẳng hàng. Khi giảng, mỗi lần Enter hiện một dòng."
      ok={!!text.trim()}
      editing={!!el}
      onSave={() =>
        onSave({
          type: "text",
          patch: { text: text.trimEnd(), aligned: true, byParagraph: true, fontSize: size },
        })
      }
      onClose={onClose}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid content-start gap-2">
          <Textarea
            autoFocus
            aria-label="Các dòng của lời giải"
            rows={11}
            className="font-mono text-sm"
            placeholder={
              "x^2 - 4x + 3 = 0\n<=> (x-1)(x-3) = 0 // đưa về tích\n<=> x = 1 hoặc $x = 3$\nVậy phương trình có hai nghiệm."
            }
            value={text}
            maxLength={5000}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Gõ như trên máy tính: x^2, (x+1)/(x-2), sqrt(x). Gõ được cả lệnh TeX như \lim. Ghi chú
            sau hai dấu //. Dòng có chữ tiếng Việt là dòng lời văn, công thức trong đó đặt giữa hai
            dấu $.
          </p>
        </div>
        <Preview
          el={sample("text", 80, 70, { text: text || " ", aligned: true, fontSize: size })}
        />
      </div>
    </Shell>
  );
}

const next = <T,>(list: readonly T[], v: T): T => list[(list.indexOf(v) + 1) % list.length]!;
const SIGN_FACE = { "+": "+", "-": "−", "": "trống", x: "không xđ" } as const;
const MARK_FACE = { "": "·", "0": "0", "|": "|", "||": "||" } as const;

export function TableForm({
  el,
  onSave,
  onClose,
  kind,
  onBoard,
  start,
  again,
}: Form & {
  kind: "vartable" | "signtable";
  /** for the whiteboard: filled in, or only the frame to write in by hand */
  /** the table to begin with, and the one put on the board before, to go on from */
  start?: VarTable | undefined;
  again?: VarTable | undefined;
  onBoard?: (t: VarTable, blank: boolean) => void;
}) {
  const [past, setPast] = useState(() => {
    const t = start ?? el?.vartable ?? newVarTable(kind === "signtable" ? "sign" : "variation");
    return { list: [t], at: 0, box: "" };
  });
  const t = past.list[past.at]!;
  /** `box`: letters typed one after another in the same box are one step back */
  const setT = (next: VarTable, box = "") =>
    setPast((h) => {
      const same = !!box && box === h.box && h.at > 0;
      const list = [...h.list.slice(0, same ? h.at : h.at + 1), next].slice(-200);
      return { list, at: list.length - 1, box };
    });
  const step = (by: number) =>
    setPast((h) => ({ ...h, at: Math.max(0, Math.min(h.list.length - 1, h.at + by)), box: "" }));
  const [at, setAt] = useState(0);
  const isFn = !!t.fn;
  const row = (k: number, patch: Partial<VarTable["rows"][number]>, box = "") =>
    setT({ ...t, rows: t.rows.map((r, i) => (i === k ? { ...r, ...patch } : r)) }, box);
  const value = (i: number, patch: { v?: string; r?: string }) =>
    t.fn &&
    setT(
      {
        ...t,
        fn: { ...t.fn, values: t.fn.values.map((v, k) => (k === i ? { ...v, ...patch } : v)) },
      },
      `value ${i} ${Object.keys(patch).join()}`,
    );
  const last = t.rows[t.rows.length - 1]!;
  const box = "h-8 w-16 px-1 text-center text-sm";
  const tap = "h-8 min-w-9 rounded border bg-background px-1 text-sm hover:bg-muted";
  return (
    <Shell
      title={isFn ? "Bảng biến thiên" : "Bảng xét dấu"}
      about={
        isFn
          ? "Bấm vào dấu và mốc để đổi. Mũi tên tự vẽ theo dấu của hàng cuối. Vô cực gõ oo."
          : "Bấm vào dấu và mốc để đổi. Vô cực gõ oo, phân số gõ 1/2, căn gõ sqrt(2)."
      }
      ok={t.xs.some((x) => x.trim())}
      editing={!!el}
      onSave={() => onSave({ type: "vartable", patch: { vartable: t } })}
      onClose={onClose}
      actions={
        onBoard && (
          <>
            <Button variant="outline" onClick={() => onBoard(t, true)}>
              Chỉ lấy khung để viết tay
            </Button>
            <Button onClick={() => onBoard(t, false)}>Đặt lên bảng</Button>
          </>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={!past.at} onClick={() => step(-1)}>
          <Undo2 />
          Hoàn tác
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={past.at + 1 >= past.list.length}
          onClick={() => step(1)}
        >
          <Redo2 />
          Làm lại
        </Button>
        {again && (
          <Button size="sm" variant="outline" onClick={() => setT(again)}>
            Mở lại bảng vừa đặt để sửa
          </Button>
        )}
        <span className="text-xs text-muted-foreground">Ctrl + Z cũng hoàn tác được.</span>
      </div>
      <div
        className="overflow-x-auto rounded-md border p-3"
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey) || !/^[zy]$/i.test(e.key)) return;
          e.preventDefault();
          e.stopPropagation();
          step(e.key.toLowerCase() === "y" || e.shiftKey ? 1 : -1);
        }}
      >
        <table className="text-sm">
          <tbody>
            <tr>
              <th className="pr-3 text-left font-medium">x</th>
              {t.xs.map((x, i) => (
                <td key={i} className="p-0.5" colSpan={i < t.xs.length - 1 ? 2 : 1}>
                  <Input
                    aria-label={`Mốc x thứ ${i + 1}`}
                    className={`${box} ${at === i ? "border-primary" : ""}`}
                    value={x}
                    maxLength={60}
                    onFocus={() => setAt(i)}
                    onChange={(e) =>
                      setT(
                        { ...t, xs: t.xs.map((v, k) => (k === i ? e.target.value : v)) },
                        `x ${i}`,
                      )
                    }
                  />
                </td>
              ))}
            </tr>
            {t.rows.map((r, k) => (
              <tr key={k}>
                <th className="py-1 pr-3">
                  <span className="flex items-center gap-1">
                    <Input
                      aria-label={`Tên hàng ${k + 1}`}
                      className="h-8 w-20 px-1 text-sm"
                      value={r.label}
                      maxLength={60}
                      onChange={(e) => row(k, { label: e.target.value }, `name ${k}`)}
                    />
                    {t.rows.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Bỏ hàng ${k + 1}`}
                        className="rounded p-1 hover:bg-muted"
                        onClick={() => setT({ ...t, rows: t.rows.filter((_, i) => i !== k) })}
                      >
                        <Minus size={14} />
                      </button>
                    )}
                  </span>
                </th>
                {t.xs.map((_, i) => [
                  <td key={`m${i}`} className="p-0.5 text-center">
                    <button
                      type="button"
                      className={tap}
                      aria-label={`Hàng ${k + 1}, tại mốc ${i + 1}: ${r.marks[i] || "không ghi"}`}
                      onClick={() =>
                        row(k, {
                          marks: r.marks.map((m, j) => (j === i ? next(MARKS, m) : m)),
                        })
                      }
                    >
                      {MARK_FACE[r.marks[i] ?? ""]}
                    </button>
                  </td>,
                  i < t.xs.length - 1 && (
                    <td key={`s${i}`} className="p-0.5 text-center">
                      <button
                        type="button"
                        className={`${tap} ${r.signs[i] === "+" ? "text-blue-700" : r.signs[i] === "-" ? "text-red-700" : "text-muted-foreground"} font-semibold`}
                        aria-label={`Hàng ${k + 1}, khoảng ${i + 1}: ${SIGN_FACE[r.signs[i] ?? ""]}`}
                        onClick={() =>
                          row(k, {
                            signs: r.signs.map((s, j) => (j === i ? next(SIGNS, s) : s)),
                          })
                        }
                      >
                        {SIGN_FACE[r.signs[i] ?? ""]}
                      </button>
                    </td>
                  ),
                ])}
              </tr>
            ))}
            {t.fn && (
              <tr>
                <th className="pr-3">
                  <Input
                    aria-label="Tên hàm số"
                    className="h-8 w-20 px-1 text-sm"
                    value={t.fn.label}
                    maxLength={60}
                    onChange={(e) =>
                      setT({ ...t, fn: { ...t.fn!, label: e.target.value } }, "name fn")
                    }
                  />
                </th>
                {t.xs.map((_, i) => {
                  const v = t.fn!.values[i] ?? { v: "" };
                  const two = last.marks[i] === "||";
                  return (
                    <td key={i} className="p-0.5" colSpan={i < t.xs.length - 1 ? 2 : 1}>
                      <span className="flex gap-0.5">
                        <Input
                          aria-label={
                            two ? `Giới hạn trái tại mốc ${i + 1}` : `Giá trị tại mốc ${i + 1}`
                          }
                          className={two ? "h-8 w-12 px-1 text-center text-sm" : box}
                          placeholder={two ? "trái" : ""}
                          value={v.v}
                          maxLength={60}
                          onChange={(e) => value(i, { v: e.target.value })}
                        />
                        {two && (
                          <Input
                            aria-label={`Giới hạn phải tại mốc ${i + 1}`}
                            className="h-8 w-12 px-1 text-center text-sm"
                            placeholder="phải"
                            value={v.r ?? ""}
                            maxLength={60}
                            onChange={(e) => value(i, { r: e.target.value })}
                          />
                        )}
                      </span>
                    </td>
                  );
                })}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={t.xs.length >= MAX_XS}
          onClick={() => setT(addX(t, Math.min(at, t.xs.length - 2)))}
        >
          <Plus />
          Thêm mốc x
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={t.xs.length <= 2}
          onClick={() => {
            setT(removeX(t, Math.min(at, t.xs.length - 1)));
            setAt(0);
          }}
        >
          <Minus />
          Bỏ mốc đang chọn
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={t.rows.length >= 8}
          onClick={() => setT({ ...t, rows: [newSignRow(isFn ? "" : "", t.xs.length), ...t.rows] })}
        >
          <Plus />
          Thêm hàng dấu
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={isFn}
            onChange={(e) => {
              const { fn: _fn, ...rest } = t;
              void _fn;
              setT(
                e.target.checked
                  ? { ...rest, fn: { label: "y", values: t.xs.map(() => ({ v: "" })) } }
                  : rest,
              );
            }}
          />
          Có hàng hàm số với mũi tên
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Tại mốc: · không ghi, 0 là nghiệm, | là vạch, || là không xác định. Khoảng: “không xđ” để
        gạch chéo.
      </p>
      <Preview
        el={sample("vartable", el?.w ?? 76, el?.h ?? (isFn ? 44 : 10 + 9 * t.rows.length), {
          vartable: t,
          fontSize: el?.fontSize ?? 24,
        })}
      />
    </Shell>
  );
}
