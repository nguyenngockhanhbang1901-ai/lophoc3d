// The key and the points a class's papers are marked with: read from the teacher's files by the
// AI, then looked through and corrected here before any paper is marked.
import { useState } from "react";
import { CircleCheck, Copy, FileUp, Plus, Sparkles, Trash2, X } from "lucide-react";
import {
  KIND_NAME,
  KINDS,
  confirmKey,
  keyProblem,
  sheetProblem,
  vn,
  type Item,
  type ItemKind,
  type Job,
  type Sheet,
  type Step,
  withSteps,
} from "@/lib/marking/marking";
import { NumberInput } from "../exam/NumberInput";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";

const HINT: Record<ItemKind, string> = {
  mcq: "D",
  tf: "ĐSĐĐ",
  short: "43,2",
  essay: "Kết quả cuối",
};
const nextId = (items: Item[]) => {
  const last = items[items.length - 1];
  const m = last && /^(.*?)(\d+)$/.exec(last.id);
  return m ? `${m[1]}${Number(m[2]) + 1}` : "I.1";
};

export function KeyEditor({
  job,
  busy,
  onRead,
  onChange,
}: {
  job: Job;
  busy: string;
  /** reads files and pasted text into sheets */
  onRead: (files: File[], text: string, solve: boolean) => Promise<void>;
  onChange: (job: Job) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const n = Math.min(at, Math.max(0, job.sheets.length - 1));
  const sheet = job.sheets[n];
  const setSheets = (sheets: Sheet[]) => onChange({ ...job, sheets });
  const setSheet = (s: Sheet) => setSheets(job.sheets.map((x, i) => (i === n ? s : x)));
  const setItem = (i: number, v: { [K in keyof Item]?: Item[K] | undefined }) =>
    sheet &&
    setSheet({
      ...sheet,
      items: sheet.items.map((x, k) => (k === i ? ({ ...x, ...v } as Item) : x)),
    });
  const replace = (i: number, it: Item) =>
    sheet && setSheet({ ...sheet, items: sheet.items.map((x, k) => (k === i ? it : x)) });
  const rows = { essay: [] as { it: Item; i: number }[], other: [] as { it: Item; i: number }[] };
  sheet?.items.forEach((it, i) => rows[it.kind === "essay" ? "essay" : "other"].push({ it, i }));
  const add = (kind: "essay" | "mcq") => {
    if (!sheet) return;
    const own = sheet.items.filter((x) => (x.kind === "essay") === (kind === "essay"));
    const last = own[own.length - 1];
    let id = last ? nextId(own) : kind === "mcq" ? "I.1" : sheet.items.length ? "IV.1" : "1";
    while (sheet.items.some((x) => x.id === id)) id = nextId([{ ...sheet.items[0]!, id }]);
    const blank: Item = {
      id,
      kind: last?.kind ?? kind,
      max: last?.max ?? 0.25,
      key: "",
      guide: "",
    };
    setSheet({
      ...sheet,
      items: [
        ...sheet.items,
        kind === "essay" ? withSteps(blank, [{ text: "", points: 0.25 }]) : blank,
      ],
    });
  };
  const idBox = (it: Item, i: number) => (
    <Input
      className="h-8 w-16"
      aria-label="Tên câu"
      value={it.id}
      maxLength={20}
      onChange={(e) => setItem(i, { id: e.target.value.trim() })}
    />
  );
  const kindBox = (it: Item, i: number) => (
    <select
      className="h-8 rounded-md border bg-background px-1"
      aria-label={`Loại câu ${it.id}`}
      value={it.kind}
      onChange={(e) =>
        setItem(i, {
          kind: e.target.value as ItemKind,
          // what the AI worked out for a short answer is the first step of a written one
          steps:
            e.target.value === "essay"
              ? (it.steps ?? [{ text: it.solution ?? "", points: it.max }])
              : undefined,
        })
      }
    >
      {KINDS.map((k) => (
        <option key={k} value={k}>
          {KIND_NAME[k]}
        </option>
      ))}
    </select>
  );
  const keyBox = (it: Item, i: number) => (
    <Input
      className="h-8 min-w-24 flex-1"
      aria-label={`Đáp án câu ${it.id}`}
      placeholder={HINT[it.kind]}
      value={it.key}
      maxLength={400}
      onChange={(e) => setItem(i, { key: e.target.value })}
    />
  );
  const pointBox = (it: Item, i: number) => (
    <NumberInput
      className="h-8 w-20"
      label={`Điểm câu ${it.id}`}
      min={0}
      max={100}
      step={0.05}
      value={it.max}
      onChange={(max) => setItem(i, { max })}
    />
  );
  const dropBox = (it: Item, i: number) => (
    <Button
      size="icon"
      variant="ghost"
      className="size-8"
      aria-label={`Xóa câu ${it.id}`}
      onClick={() => sheet && setSheet({ ...sheet, items: sheet.items.filter((_, k) => k !== i) })}
    >
      <Trash2 />
    </Button>
  );
  const flags = (it: Item, i: number) =>
    (it.other || (it.from === "ai" && !job.confirmed)) && (
      <p className="flex flex-wrap items-center gap-2 text-xs text-amber-900">
        <span className="rounded bg-amber-100 px-1.5 py-0.5">
          {it.other ? `AI giải ra ${it.other}, khác đáp án trong file` : "AI tự giải, cần kiểm tra"}
        </span>
        {it.other && (
          <>
            <button
              type="button"
              className="underline"
              onClick={() => setItem(i, { key: it.other!, other: undefined })}
            >
              Lấy {it.other}
            </button>
            <button
              type="button"
              className="underline"
              onClick={() => setItem(i, { other: undefined })}
            >
              Giữ {it.key}
            </button>
          </>
        )}
      </p>
    );
  const total = sheet?.items.reduce((s, i) => s + i.max, 0) ?? 0;
  const problem = sheet ? sheetProblem(sheet) : "";
  const all = job.sheets.flatMap((s) => s.items);
  const solved = all.filter((i) => i.from === "ai").length;
  const clash = all.filter((i) => i.other).length;
  /** what stands in the way of confirming */
  const waiting = keyProblem({ ...job, confirmed: true });

  return (
    <div className="grid gap-4">
      <section className="grid gap-3 rounded-lg border bg-card p-4">
        <div>
          <h3 className="font-semibold">Gửi đề (có đáp án, thang điểm thì gửi kèm)</h3>
          <p className="text-sm text-muted-foreground">
            Câu tự luận được AI giải từng bước như bài mẫu và chia điểm cho từng bước. Đề chỉ có tự
            luận cũng được.
          </p>
        </div>
        <label
          className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed p-4 text-sm hover:bg-muted"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            setFiles((l) => [...l, ...Array.from(e.dataTransfer.files)]);
          }}
        >
          <FileUp className="size-6 shrink-0 text-primary" />
          <span>
            Chọn file Word, PDF hoặc ảnh. Có nhiều mã đề thì gửi file đáp án của tất cả các mã.
          </span>
          <input
            type="file"
            multiple
            accept=".docx,.pdf,image/*"
            className="sr-only"
            onChange={(e) => {
              const l = Array.from(e.target.files ?? []);
              setFiles((had) => [...had, ...l]);
              e.target.value = "";
            }}
          />
        </label>
        {files.map((f, i) => (
          <p key={`${f.name}${i}`} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            <button
              type="button"
              aria-label={`Bỏ ${f.name}`}
              onClick={() => setFiles(files.filter((x) => x !== f))}
            >
              <X size={16} />
            </button>
          </p>
        ))}
        <Textarea
          rows={2}
          value={text}
          maxLength={20000}
          placeholder="Hoặc gõ, dán đề, đáp án vào đây. Ví dụ: Câu 1 (1 điểm): giải phương trình…"
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            disabled={!!busy || (!files.length && !text.trim())}
            onClick={() => void onRead(files, text, true)}
          >
            <Sparkles />
            {busy || "AI giải chi tiết và chia điểm"}
          </Button>
          <Button
            variant="outline"
            disabled={!!busy || (!files.length && !text.trim())}
            title="Nhanh hơn: chỉ chép đáp án có sẵn, câu nào thiếu AI mới giải"
            onClick={() => void onRead(files, text, false)}
          >
            Chỉ lấy đáp án có trong file
          </Button>
          {!sheet && (
            <Button
              variant="outline"
              onClick={() =>
                setSheets([
                  {
                    code: "",
                    items: [
                      withSteps({ id: "1", kind: "essay", max: 0.25, key: "", guide: "" }, [
                        { text: "", points: 0.25 },
                      ]),
                    ],
                  },
                ])
              }
            >
              Tự nhập
            </Button>
          )}
        </div>
      </section>

      {sheet && (
        <section className="grid gap-3 rounded-lg border bg-card p-4">
          <div>
            <h3 className="font-semibold">Lời giải và thang điểm</h3>
            <p className="text-sm text-muted-foreground">
              {job.confirmed
                ? "Đã xác nhận. Bài của cả lớp được chấm theo bảng này."
                : "Đây mới là gợi ý. Hãy kiểm tra, sửa chỗ sai rồi bấm Xác nhận ở cuối bảng."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {job.sheets.map((s, i) => (
              <Button
                key={i}
                size="sm"
                variant={i === n ? "default" : "outline"}
                onClick={() => setAt(i)}
              >
                {s.code ? `Mã ${s.code}` : "Chung"}
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              title="Thêm một mã đề, chép từ mã đang xem"
              onClick={() => {
                setSheets([...job.sheets, { code: "", items: sheet.items.map((x) => ({ ...x })) }]);
                setAt(job.sheets.length);
              }}
            >
              <Copy />
              Thêm mã đề
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              Mã đề
              <Input
                className="h-8 w-28"
                value={sheet.code}
                maxLength={20}
                placeholder="Không có"
                onChange={(e) => setSheet({ ...sheet, code: e.target.value })}
              />
            </label>
            <span className={Math.abs(total - 10) < 0.001 ? "text-green-800" : "text-amber-800"}>
              Tổng {vn(total)} điểm
              {Math.abs(total - 10) >= 0.001 && " (khác 10, điểm trả bài sẽ quy về thang 10)"}
            </span>
            {job.sheets.length > 1 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSheets(job.sheets.filter((_, i) => i !== n));
                  setAt(0);
                }}
              >
                <Trash2 />
                Xóa mã này
              </Button>
            )}
          </div>
          {problem && <p className="text-sm text-destructive">{problem}</p>}
          {job.sheets.length > 1 && job.sheets.some((s) => !s.code.trim()) && (
            <p className="text-sm text-destructive">Có nhiều đề thì đề nào cũng cần mã.</p>
          )}
          {rows.essay.length > 0 && (
            <h4 className="font-semibold">Tự luận: lời giải và điểm từng bước</h4>
          )}
          <ul className="grid gap-4" aria-label="Các câu tự luận">
            {rows.essay.map(({ it, i }) => {
              const steps = it.steps ?? [];
              const set = (l: Step[]) => replace(i, withSteps(it, l));
              return (
                <li key={i} className="grid gap-2 rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">Câu</span>
                    {idBox(it, i)}
                    {kindBox(it, i)}
                    {steps.length ? (
                      <b className="text-primary">{vn(it.max)} điểm</b>
                    ) : (
                      <>
                        {pointBox(it, i)}
                        <span className="text-muted-foreground">điểm</span>
                      </>
                    )}
                    <span className="ml-auto">{dropBox(it, i)}</span>
                  </div>
                  {flags(it, i)}
                  <ol className="grid gap-1.5" aria-label={`Các bước câu ${it.id}`}>
                    {steps.map((x, k) => (
                      <li key={k} className="flex items-start gap-1.5">
                        <span className="w-5 shrink-0 pt-2 text-right text-muted-foreground">
                          {k + 1}.
                        </span>
                        <Textarea
                          rows={Math.min(8, Math.max(2, Math.ceil(x.text.length / 80)))}
                          className="min-h-0 flex-1 [field-sizing:content]"
                          aria-label={`Bước ${k + 1} câu ${it.id}`}
                          value={x.text}
                          maxLength={1500}
                          onChange={(e) =>
                            set(steps.map((y, m) => (m === k ? { ...y, text: e.target.value } : y)))
                          }
                        />
                        <span className="grid shrink-0 gap-1">
                          <NumberInput
                            className="h-8 w-20"
                            label={`Điểm bước ${k + 1} câu ${it.id}`}
                            min={0}
                            max={100}
                            step={0.05}
                            value={x.points}
                            onChange={(points) =>
                              set(steps.map((y, m) => (m === k ? { ...y, points } : y)))
                            }
                          />
                          <button
                            type="button"
                            className="text-xs text-muted-foreground underline"
                            aria-label={`Bỏ bước ${k + 1} câu ${it.id}`}
                            onClick={() => set(steps.filter((_, m) => m !== k))}
                          >
                            Bỏ
                          </button>
                        </span>
                      </li>
                    ))}
                  </ol>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="justify-self-start"
                    disabled={steps.length >= 20}
                    onClick={() => set([...steps, { text: "", points: 0.25 }])}
                  >
                    <Plus />
                    Thêm bước
                  </Button>
                  <label className="grid gap-1 sm:grid-cols-[8rem_1fr] sm:items-center">
                    Kết quả cuối
                    {keyBox(it, i)}
                  </label>
                  <label className="grid gap-1 sm:grid-cols-[8rem_1fr]">
                    Lưu ý khi chấm
                    <Textarea
                      rows={2}
                      placeholder="Cách giải khác, lỗi cần trừ điểm"
                      value={it.guide}
                      maxLength={4000}
                      onChange={(e) => setItem(i, { guide: e.target.value })}
                    />
                  </label>
                </li>
              );
            })}
          </ul>
          {rows.other.length > 0 && (
            <details open={!rows.essay.length || undefined} className="rounded-lg border p-3">
              <summary className="cursor-pointer font-semibold">
                Trắc nghiệm, đúng/sai, trả lời ngắn ({rows.other.length} câu)
              </summary>
              <ul className="mt-3 grid gap-2" aria-label="Các câu có đáp án ngắn">
                {rows.other.map(({ it, i }) => (
                  <li key={i} className="grid gap-1 border-b pb-2 text-sm">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {idBox(it, i)}
                      {kindBox(it, i)}
                      {keyBox(it, i)}
                      {pointBox(it, i)}
                      <span className="text-muted-foreground">đ</span>
                      {dropBox(it, i)}
                    </div>
                    {flags(it, i)}
                    {it.solution && (
                      <details className="text-sm">
                        <summary className="cursor-pointer text-primary">Lời giải của AI</summary>
                        <p className="mt-1 whitespace-pre-line rounded-md bg-muted p-2">
                          {it.solution}
                        </p>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="flex flex-wrap gap-2">
            {(["essay", "mcq"] as const).map((kind) => (
              <Button
                key={kind}
                size="sm"
                variant="outline"
                disabled={sheet.items.length >= 80}
                onClick={() => add(kind)}
              >
                <Plus />
                {kind === "essay" ? "Thêm câu tự luận" : "Thêm câu trắc nghiệm"}
              </Button>
            ))}
          </div>
          {!job.confirmed && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="min-w-52 flex-1">
                {solved > 0
                  ? `${solved} câu do AI tự giải${clash ? `, ${clash} câu AI ra khác đáp án trong file` : ""}. AI có thể giải sai, hãy xem lời giải trước khi xác nhận.`
                  : clash
                    ? `${clash} câu AI ra khác đáp án trong file, hãy xem lại.`
                    : "Xem lại một lượt rồi xác nhận."}
                {waiting && ` ${waiting}.`}
              </p>
              <Button disabled={!!waiting} onClick={() => onChange(confirmKey(job))}>
                <CircleCheck />
                Xác nhận đáp án
              </Button>
            </div>
          )}
        </section>
      )}

      <section className="grid gap-3 rounded-lg border bg-card p-4 text-sm">
        <label className="grid gap-1">
          <span className="font-medium">Yêu cầu thêm khi chấm (không bắt buộc)</span>
          <Textarea
            rows={2}
            value={job.wishes}
            maxLength={1500}
            placeholder="Ví dụ: thiếu đơn vị trừ 0,25; không ghi điều kiện vẫn cho điểm"
            onChange={(e) => onChange({ ...job, wishes: e.target.value })}
          />
        </label>
        <label className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Cách chấm</span>
          <select
            className="h-9 rounded-md border bg-background px-2"
            value={job.model}
            onChange={(e) => onChange({ ...job, model: e.target.value as Job["model"] })}
          >
            <option value="careful">Kỹ (nên dùng khi có tự luận)</option>
            <option value="quick">Nhanh, ít tốn lượt hơn</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={job.praise !== false}
            onChange={(e) => onChange({ ...job, praise: e.target.checked })}
          />
          AI ghi chú cả ở bước làm đúng (câu tự luận), không chỉ chỗ sai
        </label>
      </section>
    </div>
  );
}
