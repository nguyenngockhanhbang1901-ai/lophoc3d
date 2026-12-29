import { useMemo, useState } from "react";
import { AlertTriangle, Download, FileUp, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { imageFileToDataUrl } from "@/components/slides/media-files";
import { readDocx, imageMime } from "@/lib/exam/docx-reader";
import { questionKey } from "@/lib/exam/insights";
import { splitQuestions } from "@/lib/exam/word-import";
import {
  compactOptionMedia,
  KIND_LABEL,
  LEVEL_LABEL,
  questionGaps,
  type QuestionBody,
  type QuestionLevel,
  type QuestionMedia,
} from "@/lib/exam/questions";
import { QuestionView } from "./ExamMath";
import { QuestionEditor, type Editing } from "./QuestionEditor";

interface Item {
  key: number;
  number: number | null;
  include: boolean;
  level: QuestionLevel;
  body: QuestionBody;
  issues: string[];
  source: string;
  edited: boolean;
  /** the same question is already in these exams / dạng toán, or earlier in this file */
  copyOf: string[];
  /** the file reads it as tự luận (no options, no key, not a short-answer part) */
  essay: boolean;
  /** points written after its number in the file */
  points: number | null;
}

export interface ImportedForSave {
  level: QuestionLevel;
  topic: string;
  body: QuestionBody;
  /** exam mode: a tự luận question (kept apart from the questions answered on screen) */
  essay?: boolean;
  /** points written in the file ("Câu 17 (1 điểm)"), null when not said */
  points?: number | null;
}

/**
 * "Nhập từ Word": read the file in the browser, split it into questions, let the teacher review
 * each one next to what the file said, fix any of them in the normal editor, then save.
 */
/** A question with no options and no key: in slide/homework mode it is an essay (tự luận). */
function isEssayBody(body: QuestionBody): boolean {
  return body.data.kind === "short" && !body.data.answers.some((a) => a.trim());
}
const NO_KEY_ISSUE = /^Không thấy phương án A–D/;
const NO_KEY_GAP = "Chưa có đáp án";
/** An essay in this mode: in a slide any question without options and key; in an exam the ones
 *  the file reads as tự luận (until a key is typed in); the bank has no essays. */
function essayIn(mode: "bank" | "exam" | "slide", q: { body: QuestionBody; essay: boolean }) {
  return mode === "slide" ? isEssayBody(q.body) : mode === "exam" && q.essay && isEssayBody(q.body);
}
/** The file's problems with a question; "no key" is no problem for an essay. */
function openIssues(q: { body: QuestionBody; issues: string[] }, essay: boolean): string[] {
  return essay ? q.issues.filter((i) => !NO_KEY_ISSUE.test(i)) : q.issues;
}
/** What the editor's checks still find; an essay needs a stem, not a key. */
const gapsOf = (body: QuestionBody, essay: boolean) =>
  questionGaps(body).filter((g) => !(essay && g === NO_KEY_GAP));

export function ImportWord({
  userId,
  bankTitle,
  defaultTopic,
  busy,
  onSave,
  onClose,
  known,
  mode = "bank",
}: {
  userId: string;
  bankTitle: string;
  defaultTopic: string;
  busy: boolean;
  onSave: (questions: ImportedForSave[], fileName: string) => void;
  onClose: () => void;
  /** questions the teacher already has (questionKey → where), to point out copies */
  known?: Map<string, { sources: string[]; inBank: boolean }>;
  /** "exam": making an exam straight from the file; every kept question must be complete.
   *  "slide": questions for a slide's activity (essays allowed, no topic or level). */
  mode?: "bank" | "exam" | "slide";
}) {
  const exam = mode === "exam";
  const slide = mode === "slide";
  const [fileName, setFileName] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [topic, setTopic] = useState(defaultTopic);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    setItems(null);
    setError("");
    setReading(true);
    try {
      if (!/\.docx$/i.test(file.name))
        throw new Error(
          "Hãy chọn file Word .docx (file .doc cũ: mở bằng Word rồi Lưu thành .docx).",
        );
      const doc = readDocx(new Uint8Array(await file.arrayBuffer()));
      const found = splitQuestions(doc.paragraphs);
      if (!found.length)
        throw new Error("Không tìm thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng “Câu 1.”, “Câu 2:”…");
      const next: Item[] = [];
      const inFile = new Map<string, number>();
      for (const [i, q] of found.entries()) {
        const issues = [...q.issues];
        // the question bank keeps no essays: it stays a short answer waiting for its key
        if (mode === "bank" && q.essay)
          issues.push(
            "Không thấy phương án A–D hay ý a)–d), và không có dòng “Đáp án: …” — đã để là câu trả lời ngắn",
          );
        let body = q.body;
        const picture = async (path: string): Promise<string | null> => {
          const bytes = doc.media.get(path);
          const mime = imageMime(path);
          try {
            if (!bytes || !mime) throw new Error();
            return await imageFileToDataUrl(
              new File([bytes as BlobPart], path.split("/").pop() ?? "hinh", { type: mime }),
            );
          } catch {
            return null;
          }
        };
        if (q.mediaPath) {
          const src = await picture(q.mediaPath);
          if (src) body = { ...body, media: { kind: "image", src } };
          else issues.push("Không chèn được hình của câu này, hãy chèn lại bằng nút Sửa");
        }
        if (q.optionMediaPaths) {
          const letters = body.data.kind === "mcq" ? "ABCD" : "abcd";
          const pictures: (QuestionMedia | null)[] = [];
          for (const [i, path] of q.optionMediaPaths.entries()) {
            const src = path ? await picture(path) : null;
            if (path && !src)
              issues.push(`Không chèn được hình của ý ${letters[i]}, hãy chèn lại bằng nút Sửa`);
            pictures.push(src ? { kind: "image", src } : null);
          }
          body = { ...body, optionMedia: compactOptionMedia(pictures) };
        }
        const key = questionKey(body);
        const before = inFile.get(key);
        const copyOf =
          mode !== "bank"
            ? []
            : [
                ...(known?.get(key)?.sources ?? []),
                ...(before !== undefined ? [`câu ${before} trong file này`] : []),
              ];
        if (before === undefined) inFile.set(key, q.number ?? i + 1);
        next.push({
          key: i,
          number: q.number,
          copyOf,
          // one that only sits in a Word exam may well be wanted in the bank
          include: mode !== "bank" || (before === undefined && !known?.get(key)?.inBank),
          level: q.level ?? "nb",
          body,
          issues,
          source: q.source,
          edited: false,
          essay: q.essay,
          points: q.points,
        });
      }
      setItems(next);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Không đọc được file Word");
    } finally {
      setReading(false);
    }
  }

  const stats = useMemo(() => {
    const list = items ?? [];
    const count = (k: string) => list.filter((q) => q.body.data.kind === k).length;
    const essays = list.filter((q) => essayIn(mode, q)).length;
    return {
      total: list.length,
      mcq: count("mcq"),
      tf: count("tf"),
      short: count("short") - essays,
      essay: essays,
      issues: list.filter((q) => openIssues(q, essayIn(mode, q)).length && !q.edited).length,
      chosen: list.filter((q) => q.include).length,
    };
  }, [items, mode]);

  const update = (key: number, patch: Partial<Item>) =>
    setItems((list) => list?.map((q) => (q.key === key ? { ...q, ...patch } : q)) ?? null);
  const shown = (items ?? []).filter(
    (q) => !onlyIssues || (openIssues(q, essayIn(mode, q)).length && !q.edited),
  );
  /** what still has to be fixed (exam mode): kept questions with an open problem */
  const blocking = (items ?? []).filter(
    (q) =>
      q.include &&
      (gapsOf(q.body, essayIn(mode, q)).length > 0 ||
        (!q.edited && openIssues(q, essayIn(mode, q)).length > 0)),
  );

  return (
    <>
      <DialogTitle>
        {exam
          ? "Tạo đề thi từ file Word"
          : slide
            ? "Nhập đề cho bài tập trên slide"
            : `Nhập đề từ Word vào “${bankTitle}”`}
      </DialogTitle>
      <DialogDescription>
        Mỗi câu bắt đầu bằng “Câu 1.”, “Câu 2:”… Đáp án đúng là chữ cái (hoặc nội dung) được gạch
        chân, tô màu đỏ, hoặc cả hai; cũng có thể ghi dòng “Đáp án: B”. Công thức gõ LaTeX ($…$),
        chèn bằng Equation của Word, MathType hay Equation Editor 3.0 đều được. Hướng dẫn giải ghi
        ngay dưới câu (dòng “Lời giải”) hoặc gom ở trang cuối “ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI” (mỗi lời
        giải bắt đầu bằng “Câu n.”) đều được ghép đúng câu.
        {slide
          ? " Câu không có phương án và không có dòng “Đáp án” được hiểu là câu tự luận; hướng dẫn giải là đáp án hiện khi chữa bài."
          : exam
            ? " Câu tự luận (nằm dưới tiêu đề “Tự luận”, hoặc không có phương án và không có dòng “Đáp án”) được giữ cùng đề, in sau phần trắc nghiệm khi thi trên giấy; ghi điểm ngay sau số câu, ví dụ “Câu 17 (1 điểm).”, hướng dẫn giải dùng để lập đáp án chấm."
            : ""}
      </DialogDescription>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted">
          <FileUp size={16} />
          {fileName ? "Chọn file khác" : "Chọn file Word (.docx)"}
          <input
            type="file"
            className="sr-only"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            disabled={reading || busy}
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <a
          className="inline-flex items-center gap-1 text-sm text-primary underline"
          href="/mau-de-thi.docx"
          download
        >
          <Download size={14} />
          Tải file Word mẫu
        </a>
        {fileName && <span className="text-sm text-muted-foreground">{fileName}</span>}
      </div>
      {reading && <p className="text-sm">Đang đọc file…</p>}
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}

      {items && (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-3 rounded-md bg-muted p-2 text-sm">
            <span>
              Tách được <strong>{stats.total}</strong> câu: {stats.mcq} trắc nghiệm, {stats.tf}{" "}
              đúng/sai, {stats.short} trả lời ngắn
              {slide || exam ? `, ${stats.essay} tự luận` : ""}.
            </span>
            {stats.issues > 0 ? (
              <span className="text-amber-800">
                <AlertTriangle className="mr-1 inline" size={14} />
                {stats.issues} câu cần xem lại
              </span>
            ) : (
              <span className="text-green-700">Không có câu nào cần xem lại.</span>
            )}
            <label className="ml-auto flex items-center gap-1">
              <input
                type="checkbox"
                checked={onlyIssues}
                onChange={(e) => setOnlyIssues(e.target.checked)}
              />
              Chỉ hiện câu cần xem lại
            </label>
          </div>
          {exam && blocking.length > 0 && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
              Còn {blocking.length} câu chưa nhận dạng được đầy đủ (dạng câu, phương án hoặc đáp
              án): {blocking.map((q) => `Câu ${q.number ?? q.key + 1}`).join(", ")}. Hãy bấm Sửa
              từng câu (hoặc bỏ chọn câu đó) trước khi tạo đề.
            </p>
          )}
          <div
            className={`flex flex-wrap items-center gap-2 text-sm ${exam || slide ? "hidden" : ""}`}
          >
            <label className="flex items-center gap-2">
              Chủ đề cho các câu
              <Input
                className="w-72"
                maxLength={150}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
            </label>
            <span className="text-muted-foreground">Mức độ:</span>
            {(Object.keys(LEVEL_LABEL) as QuestionLevel[]).map((l) => (
              <Button
                key={l}
                size="sm"
                variant="outline"
                onClick={() => setItems((list) => list?.map((q) => ({ ...q, level: l })) ?? null)}
              >
                Tất cả {LEVEL_LABEL[l]}
              </Button>
            ))}
          </div>

          <ol className="grid max-h-[55vh] gap-3 overflow-y-auto pr-1">
            {shown.map((q) => {
              const essay = essayIn(mode, q);
              const pending = q.edited ? gapsOf(q.body, essay) : openIssues(q, essay);
              return (
                <li
                  key={q.key}
                  className={`rounded-lg border p-3 ${q.include ? "" : "opacity-50"}`}
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                    <label className="flex items-center gap-1 font-semibold">
                      <input
                        type="checkbox"
                        checked={q.include}
                        onChange={(e) => update(q.key, { include: e.target.checked })}
                      />
                      Câu {q.number ?? q.key + 1}
                    </label>
                    <span className="rounded bg-muted px-1.5 py-0.5">
                      {essay ? "Tự luận" : KIND_LABEL[q.body.data.kind]}
                    </span>
                    {exam && q.points !== null && (
                      <span className="rounded bg-muted px-1.5 py-0.5">
                        {String(q.points).replace(".", ",")} điểm
                      </span>
                    )}
                    <select
                      className="rounded border bg-background px-1 py-0.5"
                      value={q.level}
                      onChange={(e) => update(q.key, { level: e.target.value as QuestionLevel })}
                    >
                      {(Object.keys(LEVEL_LABEL) as QuestionLevel[]).map((l) => (
                        <option key={l} value={l}>
                          {LEVEL_LABEL[l]}
                        </option>
                      ))}
                    </select>
                    {q.copyOf.length > 0 && (
                      <span
                        className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900"
                        title={q.copyOf.join("; ")}
                      >
                        Trùng với {q.copyOf[0]}
                        {q.copyOf.length > 1 && ` và ${q.copyOf.length - 1} chỗ khác`}
                      </span>
                    )}
                    {q.edited && (
                      <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-900">
                        Đã sửa
                      </span>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="ml-auto h-7"
                      onClick={() => setEditing(q)}
                    >
                      <Pencil />
                      Sửa
                    </Button>
                  </div>
                  {pending.length > 0 && (
                    <ul className="mb-2 list-disc rounded border border-amber-300 bg-amber-50 py-1 pl-6 pr-2 text-xs text-amber-900">
                      {pending.map((i) => (
                        <li key={i}>{i}</li>
                      ))}
                    </ul>
                  )}
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <div className="mb-1 text-xs font-medium text-muted-foreground">
                        Web nhận được (đáp án tô xanh)
                      </div>
                      <QuestionView body={q.body} showAnswer={!essay} />
                      {essay && (
                        <p className="mt-1 text-xs text-emerald-700">
                          {exam
                            ? "Câu tự luận: in sau phần trắc nghiệm khi thi trên giấy, chấm từ ảnh bài viết."
                            : "Câu tự luận: học sinh làm ra giấy, chụp ảnh gửi lên."}
                        </p>
                      )}
                    </div>
                    <div>
                      <div className="mb-1 text-xs font-medium text-muted-foreground">
                        Trong file Word
                      </div>
                      <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-2 font-sans text-xs">
                        {q.source}
                      </pre>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button
              disabled={busy || stats.chosen === 0 || (exam && blocking.length > 0)}
              onClick={() =>
                onSave(
                  (items ?? [])
                    .filter((q) => q.include)
                    .map((q) => ({
                      level: q.level,
                      topic,
                      body: q.body,
                      ...(exam ? { essay: essayIn(mode, q), points: q.points } : {}),
                    })),
                  fileName,
                )
              }
            >
              {busy
                ? "Đang lưu…"
                : exam
                  ? `Tiếp tục với ${stats.chosen} câu`
                  : slide
                    ? `Thêm ${stats.chosen} câu vào bài tập`
                    : `Lưu ${stats.chosen} câu vào ngân hàng`}
            </Button>
          </div>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
          {editing && (
            <QuestionEditor
              userId={userId}
              initial={{ level: editing.level, topic, body: editing.body }}
              busy={false}
              onCancel={() => setEditing(null)}
              onSave={(e: Editing) => {
                update(editing.key, { body: e.body, level: e.level, edited: true });
                setEditing(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
