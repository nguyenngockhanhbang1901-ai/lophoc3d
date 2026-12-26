// "Trộn đề": a Word exam in, several codes and their key out. Everything happens in this browser.
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, FileArchive, FileUp, Shuffle, TriangleAlert } from "lucide-react";
import { ExamMath } from "@/components/exam/ExamMath";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { carriedPaper } from "@/lib/mix/carry";
import { keyDocx, keyGroups, keyXlsx } from "@/lib/mix/key-doc";
import { checkMix, codeList, keyTable, makePlans, writeMix, type KeyRow } from "@/lib/mix/mix";
import { KIND_NAME, questionsOf, readPaper, type Paper, type Question } from "@/lib/mix/paper";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_CODES = 24;
const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const breathe = () => new Promise((r) => setTimeout(r, 0));

interface Out {
  name: string;
  bytes: Uint8Array;
}
interface Result {
  codes: string[];
  rows: KeyRow[];
  students: Out[];
  teachers: Out[];
  all: Out;
  key: Out;
  sheet: Out;
}
function save(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: name.endsWith(".docx") ? DOCX : "" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export function MixRoom() {
  const [name, setName] = useState("");
  const [paper, setPaper] = useState<Paper | null>(null);
  const [first, setFirst] = useState("101");
  const [count, setCount] = useState(4);
  const [turn, setTurn] = useState({ questions: true, options: true, statements: true });
  const [stay, setStay] = useState<ReadonlySet<number>>(new Set());
  const [keep, setKeep] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  /** answers changed by hand live in the questions themselves */
  const [, redraw] = useState(0);

  function open(file: string, bytes: Uint8Array) {
    setError("");
    setResult(null);
    setPaper(null);
    setStay(new Set());
    setKeep(new Set());
    setName(file);
    try {
      setPaper(readPaper(bytes));
    } catch (e) {
      setError(message(e));
    }
  }
  async function choose(f: File | undefined) {
    if (!f) return;
    if (/\.pdf$/i.test(f.name))
      return setError('File PDF: hãy chuyển sang Word ở mục "PDF sang Word" trước, rồi trộn.');
    open(f.name, new Uint8Array(await f.arrayBuffer()));
  }
  useEffect(() => {
    const c = carriedPaper();
    if (c) open(c.name, c.bytes);
  }, []);

  const questions = useMemo(() => (paper ? questionsOf(paper) : []), [paper]);
  const unsure = questions.filter((q) => q.kind !== "essay" && !answered(q)).length;
  const codes = codeList(first, count);
  const change = () => {
    setResult(null);
    redraw((n) => n + 1);
  };

  async function run() {
    if (!paper) return;
    setError("");
    setResult(null);
    if (codes.length > MAX_CODES) return setError(`Mỗi lần trộn tối đa ${MAX_CODES} mã đề.`);
    if (codes.some((c) => !/^[0-9A-Za-z]{1,8}$/.test(c)))
      return setError("Mã đề chỉ gồm chữ không dấu và số, tối đa 8 kí tự.");
    try {
      setBusy("Đang trộn…");
      await breathe();
      const plans = makePlans(paper, codes, { ...turn, stay, keep });
      const base = name.replace(/\.docx$/i, "");
      const students: Out[] = [];
      const teachers: Out[] = [];
      const wrong: string[] = [];
      for (const [i, p] of plans.entries()) {
        setBusy(`Đang ghi và kiểm tra mã ${p.code} (${i + 1}/${plans.length})…`);
        await breathe();
        const s = writeMix(paper, [p], false);
        const t = writeMix(paper, [p], true);
        wrong.push(...checkMix(paper, p, s, t));
        students.push({ name: `${base} - Ma ${p.code}.docx`, bytes: s });
        teachers.push({ name: `${base} - Ma ${p.code} - Dap an.docx`, bytes: t });
      }
      if (wrong.length)
        throw new Error(
          `Đọc lại file đã trộn thấy chỗ chưa khớp nên không cho tải, để tránh phát đề sai. ${wrong.slice(0, 4).join(". ")}. Hãy bật "Không đảo phương án" cho câu đó rồi trộn lại.`,
        );
      setBusy("Đang gộp các mã…");
      await breathe();
      const rows = keyTable(paper, plans);
      setResult({
        codes,
        rows,
        students,
        teachers,
        all: { name: `${base} - Tat ca ma de.docx`, bytes: writeMix(paper, plans, false) },
        key: { name: `${base} - Bang dap an.docx`, bytes: keyDocx(base, codes, rows) },
        sheet: { name: `${base} - Bang dap an.xlsx`, bytes: await keyXlsx(codes, rows) },
      });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }
  async function zip() {
    if (!result) return;
    const { zipSync } = await import("fflate");
    const list = [...result.students, ...result.teachers, result.all, result.key, result.sheet];
    save(
      `${name.replace(/\.docx$/i, "")} - Tron de.zip`,
      // Word files are packed already
      zipSync(Object.fromEntries(list.map((f) => [f.name, f.bytes])), { level: 0 }),
    );
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-4">
      <div>
        <h1 className="text-2xl font-bold text-[color:var(--site-navy)]">Trộn đề</h1>
        <p className="text-sm text-muted-foreground">
          Đưa một đề Word vào, nhận nhiều mã đề và bảng đáp án. Trộn được trắc nghiệm, đúng sai, trả
          lời ngắn và tự luận; công thức, MathType, hình và bảng giữ nguyên.
        </p>
      </div>
      <label
        className="grid cursor-pointer justify-items-center gap-2 rounded-lg border-2 border-dashed bg-card p-6 text-center hover:bg-muted"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void choose(e.dataTransfer.files[0]);
        }}
      >
        <FileUp className="h-7 w-7 text-primary" />
        <b className="break-all">{name || "Chọn đề gốc (.docx) hoặc thả vào đây"}</b>
        <span className="text-sm text-muted-foreground">
          {paper
            ? "Bấm để chọn đề khác"
            : "Câu bắt đầu bằng “Câu 1.”, đáp án đúng gạch chân hoặc tô đỏ"}
        </span>
        <input
          type="file"
          className="sr-only"
          accept=".docx,.pdf"
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <details className="rounded-lg border bg-card p-3 text-sm">
        <summary className="cursor-pointer font-medium">Cách soạn đề để máy nhận đúng</summary>
        <ul className="mt-2 grid list-disc gap-1 pl-5 text-muted-foreground">
          <li>Mỗi câu bắt đầu ở đầu dòng: “Câu 1.”, “Câu 2.”; tự luận có thể ghi “Bài 1.”.</li>
          <li>
            Tiêu đề phần: “PHẦN I”, “PHẦN II”, “PHẦN III”, “TỰ LUẬN”. Câu chỉ đảo trong phần của nó.
          </li>
          <li>Phương án A. B. C. D. và ý a) b) c) d): đáp án đúng gạch chân hoặc tô đỏ.</li>
          <li>
            Trả lời ngắn: thêm dòng “Đáp án: 3,5” dưới câu. Bản học sinh sẽ không có dòng này.
          </li>
          <li>Lời giải đặt sau dòng “Lời giải”, chỉ có trong bản đáp án.</li>
          <li>
            Nhiều câu chung dữ kiện: ghi “Dùng dữ kiện sau để trả lời câu 5 đến câu 7”, các câu đó
            đi liền nhau.
          </li>
        </ul>
      </details>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}

      {paper && (
        <>
          <section className="grid gap-4 rounded-xl border bg-card p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                Số mã đề
                <Input
                  type="number"
                  min={1}
                  max={MAX_CODES}
                  value={count}
                  disabled={first.trim().split(/[,;\s]+/).length > 1}
                  onChange={(e) => {
                    setCount(
                      Math.min(MAX_CODES, Math.max(1, Math.round(Number(e.target.value)) || 1)),
                    );
                    setResult(null);
                  }}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Mã đầu tiên, hoặc ghi từng mã cách nhau dấu phẩy
                <Input
                  value={first}
                  maxLength={200}
                  onChange={(e) => {
                    setFirst(e.target.value);
                    setResult(null);
                  }}
                />
              </label>
            </div>
            <p className="text-sm text-muted-foreground">
              Sẽ có {codes.length} mã: {codes.slice(0, 12).join(", ")}
              {codes.length > 12 && "…"}
            </p>
            <fieldset className="grid gap-2 text-sm">
              <legend className="mb-1 font-medium">Trộn những gì</legend>
              {(
                [
                  ["questions", "Thứ tự câu trong mỗi phần"],
                  ["options", "Thứ tự phương án A, B, C, D"],
                  ["statements", "Thứ tự ý a), b), c), d) của câu đúng sai"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={turn[k]}
                    onChange={(e) => {
                      setTurn((t) => ({ ...t, [k]: e.target.checked }));
                      setResult(null);
                    }}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <p className="mr-auto text-sm text-muted-foreground" role="status">
                {busy ||
                  `Nhận được ${questions.length} câu${unsure ? `, ${unsure} câu chưa rõ đáp án` : ""}.`}
              </p>
              <Button disabled={!!busy} onClick={() => void run()}>
                <Shuffle />
                {result ? "Trộn lại" : "Trộn đề"}
              </Button>
            </div>
            {unsure > 0 && (
              <p className="text-sm text-amber-800">
                Câu chưa rõ đáp án vẫn trộn được, trong bảng đáp án sẽ là dấu “?”. Có thể chọn đáp
                án ở danh sách bên dưới.
              </p>
            )}
            {paper.issues.map((t) => (
              <p key={t} className="flex gap-2 text-sm text-amber-800">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                {t}
              </p>
            ))}
          </section>

          {result && (
            <section className="grid gap-3 rounded-xl border border-emerald-300 bg-card p-4">
              <h2 className="flex items-center gap-2 font-semibold text-emerald-800">
                <CheckCircle2 className="h-5 w-5" />
                Đã trộn {result.codes.length} mã đề
              </h2>
              <p className="text-sm text-muted-foreground">
                Web đã đọc lại từng file: đủ câu, đúng nội dung, đáp án đúng chỗ, bản học sinh không
                còn dấu đáp án.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void zip()}>
                  <FileArchive />
                  Tải tất cả (.zip)
                </Button>
                {[
                  [result.all, "Các mã trong một file"],
                  [result.key, "Bảng đáp án Word"],
                  [result.sheet, "Bảng đáp án Excel"],
                ].map(([f, label]) => (
                  <Button
                    key={label as string}
                    variant="outline"
                    onClick={() => save((f as Out).name, (f as Out).bytes)}
                  >
                    <Download />
                    {label as string}
                  </Button>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="py-1 pr-3">Câu</th>
                      {result.codes.map((c, i) => (
                        <th key={c} className="px-2 py-1 align-top">
                          <div>Mã {c}</div>
                          <button
                            type="button"
                            className="font-normal text-primary underline"
                            onClick={() =>
                              save(result.students[i]!.name, result.students[i]!.bytes)
                            }
                          >
                            Đề
                          </button>{" "}
                          <button
                            type="button"
                            className="font-normal text-primary underline"
                            onClick={() =>
                              save(result.teachers[i]!.name, result.teachers[i]!.bytes)
                            }
                          >
                            Đáp án
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  {keyGroups(result.rows).map((g, i) => (
                    <tbody key={i}>
                      <tr className="bg-muted/50">
                        <th colSpan={result.codes.length + 1} className="py-1 text-left">
                          {g.name}
                        </th>
                      </tr>
                      {g.rows.map((r) => (
                        <tr key={r.number} className="border-b">
                          <td className="py-1 pr-3 font-medium">{r.number}</td>
                          {r.keys.map((k, j) => (
                            <td key={j} className="px-2 py-1">
                              {k}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>
            </section>
          )}

          {paper.parts.map((p, i) => (
            <section key={i} className="grid gap-2">
              {p.title && <h2 className="mt-2 line-clamp-2 font-semibold">{p.title}</h2>}
              {p.units.flatMap((u) => {
                const grouped = !!u.lead && u.questions.length > 1;
                return u.questions.map((q) => (
                  <QuestionCard
                    key={q.id}
                    q={q}
                    grouped={grouped}
                    stay={stay.has(q.id)}
                    keep={keep.has(q.id)}
                    onStay={(v) => {
                      setStay((s) => put(s, q.id, v));
                      setResult(null);
                    }}
                    onKeep={(v) => {
                      setKeep((s) => put(s, q.id, v));
                      setResult(null);
                    }}
                    onAnswer={change}
                  />
                ));
              })}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
const put = (s: ReadonlySet<number>, id: number, on: boolean) => {
  const n = new Set(s);
  if (on) n.add(id);
  else n.delete(id);
  return n;
};
const answered = (q: Question) =>
  q.kind === "mcq"
    ? q.correct !== null
    : q.kind === "tf"
      ? !!q.truths?.every((t) => t !== null)
      : q.kind === "essay" || !!q.answer;

function QuestionCard({
  q,
  grouped,
  stay,
  keep,
  onStay,
  onKeep,
  onAnswer,
}: {
  q: Question;
  grouped: boolean;
  stay: boolean;
  keep: boolean;
  onStay: (v: boolean) => void;
  onKeep: (v: boolean) => void;
  onAnswer: () => void;
}) {
  const ok = answered(q);
  const issues = ok ? q.issues.filter((t) => !t.startsWith("Chưa")) : q.issues;
  return (
    <article className={`grid gap-2 rounded-lg border bg-card p-3 ${ok ? "" : "border-amber-400"}`}>
      <div className="flex gap-2">
        <b className="shrink-0">Câu {q.number}.</b>
        <ExamMath text={q.text} className="min-w-0 flex-1" />
        <span className="shrink-0 text-xs text-muted-foreground">{KIND_NAME[q.kind]}</span>
      </div>
      {q.options.length > 0 && (
        <div className="grid gap-1 sm:grid-cols-2">
          {q.options.map((o, i) => {
            const right = q.kind === "mcq" ? q.correct === i : q.truths?.[i] === true;
            const wrong = q.kind === "tf" && q.truths?.[i] === false;
            return (
              <button
                key={i}
                type="button"
                aria-pressed={right}
                className={`flex min-w-0 items-start gap-2 rounded-md border px-2 py-1.5 text-left text-sm ${right ? "border-emerald-500 bg-emerald-50" : "hover:bg-muted"}`}
                onClick={() => {
                  if (q.kind === "mcq") q.correct = i;
                  else {
                    const t = [...(q.truths ?? [null, null, null, null])];
                    t[i] = t[i] !== true;
                    q.truths = t;
                  }
                  onAnswer();
                }}
              >
                <b className="shrink-0">{q.kind === "mcq" ? `${"ABCD"[i]}.` : `${"abcd"[i]})`}</b>
                <ExamMath text={o.text || "(trống)"} className="min-w-0 flex-1" />
                {q.kind === "tf" && (
                  <span className="shrink-0 text-xs font-medium">
                    {right ? "Đúng" : wrong ? "Sai" : "?"}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {q.kind === "short" && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          Đáp án
          <Input
            className="w-48"
            value={q.answer}
            maxLength={100}
            onChange={(e) => {
              q.answer = e.target.value;
              onAnswer();
            }}
          />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={stay} onChange={(e) => onStay(e.target.checked)} />
          Giữ nguyên chỗ
        </label>
        {q.options.length > 0 &&
          (q.locked ? (
            <span>
              Không đảo {q.kind === "mcq" ? "phương án" : "ý"}: {q.locked}
            </span>
          ) : (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={keep} onChange={(e) => onKeep(e.target.checked)} />
              Không đảo {q.kind === "mcq" ? "phương án" : "ý"}
            </label>
          ))}
        {grouped && <span>Đi cùng nhóm câu chung dữ kiện</span>}
        {q.solution && <span>Có lời giải</span>}
      </div>
      {issues.map((t) => (
        <p key={t} className="text-sm text-amber-800">
          {t}
        </p>
      ))}
    </article>
  );
}
