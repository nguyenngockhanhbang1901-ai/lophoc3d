// "Báo cáo bài tập": who has done what, and, when the teacher asks for it, photos judged by AI,
// photos sent by two students, and what could not be read. Everything is a suggestion until the
// teacher takes it over.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, CheckCircle2, Copy, Pause, Pencil, Sparkles, TriangleAlert } from "lucide-react";
import { AiKeyField, useHomeroomAi } from "@/components/homeroom/AiDraft";
import { ExamMath } from "@/components/exam/ExamMath";
import { ModelPick } from "@/components/gen/ModelPick";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { freeGemini, StoppedError, type FreeModel } from "@/lib/ai/gemini-free";
import {
  DRAW,
  printOf,
  reportAnswer,
  reportOf,
  reportText,
  twinText,
  VERDICT_LABEL,
  type AiData,
  type AiPhoto,
  type Judged,
  type Record_,
  type StudentLine,
  type Twin,
  type Verdict,
} from "@/lib/homework/ai-mark";
import { requestsLeft, runHomeworkAi, type LoadedPhoto } from "@/lib/homework/ai-run";
import { homeworkForAi, markHomework, saveHomeworkAi } from "@/lib/homework/homework.functions";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const time = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  day: "2-digit",
  month: "2-digit",
});
const vn = (n: number) => String(n).replace(".", ",");

async function jpeg(blob: Blob, long: number): Promise<{ data: string; img: ImageBitmap }> {
  const img = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const k = Math.min(1, long / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, c.width, c.height);
  return { data: c.toDataURL("image/jpeg", 0.82).split(",")[1]!, img };
}
async function loadPhoto(url: string): Promise<LoadedPhoto | null> {
  try {
    const answer = await fetch(url);
    if (!answer.ok) return null;
    const blob = await answer.blob();
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    const { data, img } = await jpeg(blob, 1600);
    const c = document.createElement("canvas");
    c.width = c.height = DRAW;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, DRAW, DRAW);
    img.close();
    return {
      data,
      hash: [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join(""),
      print: printOf(g.getImageData(0, 0, DRAW, DRAW).data),
    };
  } catch {
    return null;
  }
}

const TONE: Record<Verdict | "missing" | "waiting", string> = {
  right: "border-emerald-300 bg-emerald-50 text-emerald-800",
  partly: "border-amber-300 bg-amber-50 text-amber-900",
  wrong: "border-red-300 bg-red-50 text-red-800",
  unclear: "border-violet-300 bg-violet-50 text-violet-900",
  other: "border-violet-300 bg-violet-50 text-violet-900",
  missing: "border-dashed text-muted-foreground",
  waiting: "border-slate-300 bg-slate-50 text-slate-700",
};
const SHORT: Record<Verdict | "missing" | "waiting", string> = {
  right: "Đúng",
  partly: "Một phần",
  wrong: "Sai",
  unclear: "Chưa rõ",
  other: "Khác đề",
  missing: "Chưa làm",
  waiting: "Chưa chấm",
};

export function HomeworkReport({
  id,
  onClose,
  onMarked,
}: {
  id: string;
  onClose: () => void;
  /** marks were written: the list behind is out of date */
  onMarked: () => void;
}) {
  const load = useServerFn(homeworkForAi);
  const keep = useServerFn(saveHomeworkAi);
  const mark = useServerFn(markHomework);
  const ai = useHomeroomAi();
  const [data, setData] = useState<AiData | null>(null);
  const [record, setRecord] = useState<Record_ | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [model, setModel] = useState<FreeModel | null>(null);
  const [copied, setCopied] = useState(false);
  const [taking, setTaking] = useState(false);
  const [said, setSaid] = useState("");
  const [look, setLook] = useState<{ student: string; questionId: string } | null>(null);
  const stop = useRef(false);
  const photos = useRef(new Map<string, Promise<LoadedPhoto | null>>());

  const refresh = useCallback(async () => {
    try {
      const d = await load({ data: { id } });
      setData(d);
      setRecord(d.record);
    } catch (e) {
      setError(message(e));
    }
  }, [load, id]);
  useEffect(() => {
    void refresh();
    return () => {
      stop.current = true;
    };
  }, [refresh]);

  // one save at a time, always the newest
  const newest = useRef<Record_ | null>(null);
  const saving = useRef<Promise<void> | null>(null);
  const save = useCallback(
    (r: Record_) => {
      setRecord(r);
      newest.current = r;
      saving.current ??= (async () => {
        try {
          while (newest.current) {
            const next = newest.current;
            newest.current = null;
            await keep({ data: { id, record: next } });
          }
        } catch {
          setError("Chưa lưu được kết quả lên web. Kết quả vẫn còn trên trang này, đừng đóng vội.");
        } finally {
          saving.current = null;
        }
      })();
      return saving.current;
    },
    [keep, id],
  );

  const rep = useMemo(() => (data && record ? reportOf(data, record) : null), [data, record]);
  if (!data || !record || !rep)
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent>
          <DialogTitle>Báo cáo bài tập</DialogTitle>
          <DialogDescription>{error || "Đang tải…"}</DialogDescription>
        </DialogContent>
      </Dialog>
    );
  const d = data;
  const r = record;
  const byPhoto = new Map(d.photos.map((p) => [p.id, p]));
  const name = new Map(d.students.map((s) => [s.id, s.name]));
  const fresh = d.photos.filter((p) => !r.compared.includes(p.id)).length;
  const left = rep.sent - rep.judged;
  const ready = rep.lines.filter((l) => l.suggested !== null && !l.look.length);
  const takeOver = ready.filter((l) => l.teacherScore === null);
  const answers = [
    ...new Set(
      rep.lines.flatMap((l) =>
        l.marks.flatMap((m) => (r.answers[m.ref] && d.questions[m.ref] ? [m.ref] : [])),
      ),
    ),
  ];

  async function run() {
    if (!ai.apiKey.trim()) return setError("Hãy nhập API key Gemini trước.");
    stop.current = false;
    setRunning(true);
    setError("");
    setSaid("");
    try {
      await runHomeworkAi(
        { ...d, record: r },
        {
          ask: freeGemini(ai.apiKey).ask,
          photo: (p) => {
            const known = photos.current.get(p);
            if (known) return known;
            const got = loadPhoto(byPhoto.get(p)!.url);
            photos.current.set(p, got);
            return got;
          },
          figure: async (src) => {
            try {
              const { data: j, img } = await jpeg(await (await fetch(src)).blob(), 1200);
              img.close();
              return j;
            } catch {
              return null;
            }
          },
          onRecord: (x) => void save(x),
          onStatus: setStatus,
          stopped: () => stop.current,
          model,
          rest: () => new Promise((done) => setTimeout(done, 0)),
        },
      );
    } catch (e) {
      if (!(e instanceof StoppedError))
        setError(`${message(e)} Phần đã chấm được giữ lại, bấm Chấm tiếp để làm nốt.`);
    } finally {
      setRunning(false);
      setStatus("");
    }
  }

  /** The suggested marks nobody has to look at again. */
  async function take(lines: StudentLine[]) {
    setTaking(true);
    setError("");
    let n = 0;
    try {
      for (const l of lines) {
        await mark({
          data: { id, studentId: l.id, score: l.suggested, note: noteFor(d, r, l) },
        });
        n++;
      }
      setSaid(`Đã ghi điểm cho ${n} em.`);
    } catch (e) {
      setError(`Mới ghi được ${n} em. ${message(e)}`);
    } finally {
      setTaking(false);
      await refresh();
      onMarked();
    }
  }
  const setTwin = (t: Twin, fine: boolean) =>
    void save({
      ...r,
      twins: r.twins.map((x) => (x.a === t.a && x.b === t.b ? { ...x, fine } : x)),
    });

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (o || taking) return;
        stop.current = true;
        onClose();
      }}
    >
      <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
        <DialogTitle>Báo cáo · {d.title}</DialogTitle>
        <DialogDescription>
          Lớp {d.className} · {d.closed ? "Đã đóng" : "Đang mở"},{" "}
          {time.format(new Date(d.closesAt))}
        </DialogDescription>

        <section className="grid gap-3" aria-label="Tiến độ">
          <div className="grid grid-cols-3 gap-2 text-center">
            {(
              [
                ["Nộp đủ", rep.full.length, "text-emerald-700"],
                ["Nộp thiếu", rep.part.length, "text-amber-700"],
                ["Chưa nộp", rep.none.length, "text-red-700"],
              ] as const
            ).map(([label, n, tone]) => (
              <div key={label} className="rounded-lg border p-3">
                <p className={`text-2xl font-bold tabular-nums ${tone}`}>
                  {n}
                  <span className="text-sm font-normal text-muted-foreground">
                    /{rep.lines.length}
                  </span>
                </p>
                <p className="text-sm">{label}</p>
              </div>
            ))}
          </div>
          {rep.part.length > 0 && (
            <p className="text-sm">
              <b>Nộp thiếu:</b> {rep.part.map((l) => `${l.name} (${l.done}/${l.total})`).join(", ")}
            </p>
          )}
          {rep.none.length > 0 && (
            <p className="text-sm">
              <b>Chưa nộp:</b> {rep.none.map((l) => l.name).join(", ")}
            </p>
          )}
        </section>

        {d.photos.length > 0 && (
          <section
            className="grid gap-3 rounded-xl border bg-muted/20 p-3"
            aria-label="Chấm bằng AI"
          >
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">Chấm ảnh bằng AI</p>
                <p className="text-muted-foreground">
                  {left > 0 || fresh > 0
                    ? `Còn ${left} câu chưa chấm${fresh ? `, ${fresh} ảnh chưa so trùng` : ""}, cần khoảng ${requestsLeft(d, r)} lượt Gemini.`
                    : `Đã chấm hết ${rep.judged} câu gửi bằng ảnh.`}
                </p>
              </div>
              <ModelPick label="Bản AI" value={model} disabled={running} onChange={setModel} />
              {running ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    stop.current = true;
                    setStatus("Đang dừng sau yêu cầu này…");
                  }}
                >
                  <Pause />
                  Dừng
                </Button>
              ) : (
                (left > 0 || fresh > 0) && (
                  <Button onClick={() => void run()}>
                    <Sparkles />
                    {rep.judged ? "Chấm tiếp" : "Chấm và kiểm tra trùng ảnh"}
                  </Button>
                )
              )}
            </div>
            {status && (
              <p role="status" className="text-sm text-muted-foreground">
                {status} Giữ trang này mở.
              </p>
            )}
            <AiKeyField ai={ai} />
            <p className="text-xs text-muted-foreground">
              Ảnh bài làm được gửi tới Gemini, tên học sinh trong danh sách thì không. AI chỉ gợi ý,
              học sinh chưa thấy gì cho đến khi thầy cô ghi điểm.
            </p>
          </section>
        )}
        {error && (
          <p className="error-note" role="alert">
            {error}
          </p>
        )}
        {said && (
          <p role="status" className="text-sm text-emerald-700">
            {said}
          </p>
        )}

        {rep.twins.length > 0 && (
          <section className="grid gap-2" aria-label="Nghi trùng ảnh">
            <h3 className="flex items-center gap-2 font-semibold text-red-800">
              <TriangleAlert className="h-5 w-5" /> Nghi trùng ảnh ({rep.twins.length})
            </h3>
            <p className="text-xs text-muted-foreground">
              Thầy cô xem hai ảnh cạnh nhau rồi kết luận. Người gửi trước chưa chắc là người tự làm.
            </p>
            {rep.twins.map((t) => (
              <TwinCard
                key={`${t.a} ${t.b}`}
                t={t}
                a={byPhoto.get(t.a)!}
                b={byPhoto.get(t.b)!}
                name={name}
                label={(p) =>
                  rep.lines
                    .find((l) => l.id === p.studentId)
                    ?.marks.find((m) => m.questionId === p.questionId)?.label ?? ""
                }
                onFine={() => setTwin(t, true)}
              />
            ))}
          </section>
        )}

        {rep.unclear.length > 0 && (
          <section className="grid gap-2" aria-label="Chưa rõ">
            <h3 className="font-semibold text-violet-900">
              Phần chưa rõ, cần thầy cô xem ({rep.unclear.length})
            </h3>
            <ul className="divide-y rounded-lg border text-sm">
              {rep.unclear.map((u) => (
                <li key={`${u.studentId} ${u.questionId}`}>
                  <button
                    type="button"
                    className="flex w-full flex-wrap gap-x-2 p-2 text-left hover:bg-muted/40"
                    onClick={() => setLook({ student: u.studentId, questionId: u.questionId })}
                  >
                    <b>{u.student}</b> <span>{u.label}:</span>
                    <span className="min-w-0 flex-1 text-muted-foreground">
                      <ExamMath text={u.why} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {rep.questions.some((q) => q.sent) && (
          <section aria-label="Theo câu">
            <h3 className="mb-2 font-semibold">Theo câu</h3>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs">
                    <th className="p-2">Câu</th>
                    <th className="p-2">Đã chấm</th>
                    <th className="p-2">Đúng</th>
                    <th className="p-2">Một phần</th>
                    <th className="p-2">Sai</th>
                    <th className="p-2">Chưa rõ</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {rep.questions.map((q) => (
                    <tr key={q.label} className="border-b last:border-0">
                      <td className="p-2 font-medium">{q.label}</td>
                      <td className="p-2">{q.sent}</td>
                      <td className="p-2 text-emerald-700">{q.right}</td>
                      <td className="p-2 text-amber-700">{q.partly}</td>
                      <td className="p-2 text-red-700">{q.wrong}</td>
                      <td className="p-2 text-violet-800">{q.unclear}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section aria-label="Theo học sinh">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="mr-auto font-semibold">Theo học sinh</h3>
            {takeOver.length > 0 && !running && (
              <Button size="sm" disabled={taking} onClick={() => void take(takeOver)}>
                <Check />
                {taking ? "Đang ghi…" : `Ghi điểm gợi ý cho ${takeOver.length} em đã rõ`}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                navigator.clipboard.writeText(reportText(d, rep)).then(
                  () => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  },
                  () => setError("Trình duyệt không cho chép."),
                )
              }
            >
              <Copy />
              {copied ? "Đã chép" : "Chép báo cáo"}
            </Button>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs">
                  <th className="p-2">#</th>
                  <th className="p-2">Học sinh</th>
                  <th className="p-2">Đã làm</th>
                  <th className="p-2">Từng câu</th>
                  <th className="p-2">Gợi ý</th>
                  <th className="p-2">Điểm GV</th>
                </tr>
              </thead>
              <tbody>
                {rep.lines.map((l, i) => (
                  <tr key={l.id} className="border-b align-top last:border-0">
                    <td className="p-2 text-muted-foreground">{i + 1}</td>
                    <td className="p-2">
                      <span className="font-medium">{l.name}</span>
                      {l.look.length > 0 && (
                        <span className="block text-xs text-red-700">{l.look.join(", ")}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap p-2 tabular-nums">
                      {l.done}/{l.total}
                    </td>
                    <td className="p-2">
                      <span className="flex flex-wrap gap-1">
                        {l.marks.map((m) => (
                          <button
                            key={m.questionId}
                            type="button"
                            disabled={m.verdict === "missing"}
                            className={`rounded border px-1.5 py-0.5 text-xs ${TONE[m.verdict]}`}
                            onClick={() => setLook({ student: l.id, questionId: m.questionId })}
                          >
                            {m.label.replace(/^Câu /, "C")}: {SHORT[m.verdict]}
                          </button>
                        ))}
                      </span>
                    </td>
                    <td className="p-2 tabular-nums">
                      {l.suggested === null ? "—" : vn(l.suggested)}
                    </td>
                    <td className="p-2 tabular-nums">
                      {l.teacherScore === null ? "—" : vn(l.teacherScore)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {answers.length > 0 && (
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer font-semibold">
              Đáp án dùng để chấm ({answers.length} câu do AI giải)
            </summary>
            <p className="mt-1 text-sm text-muted-foreground">
              Đề không kèm đáp án nên AI tự giải. Sửa đáp án ở đây thì các bài của câu đó được chấm
              lại.
            </p>
            <div className="mt-3 grid gap-3">
              {answers.map((ref) => (
                <AnswerCard
                  key={ref}
                  label={d.questions[ref]!.label}
                  text={d.questions[ref]!.text}
                  a={r.answers[ref]!}
                  disabled={running}
                  onSave={(answer, solution) =>
                    void save({
                      ...r,
                      answers: {
                        ...r.answers,
                        [ref]: { answer, solution, by: "teacher", sure: true, note: "" },
                      },
                    })
                  }
                />
              ))}
            </div>
          </details>
        )}

        {look && (
          <LookDialog
            d={d}
            r={r}
            student={look.student}
            questionId={look.questionId}
            onClose={() => setLook(null)}
            onJudge={(j) =>
              void save({
                ...r,
                judged: {
                  ...r.judged,
                  [look.student]: { ...r.judged[look.student], [look.questionId]: j },
                },
              })
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** What a student reads with the mark: only where something was wrong. */
function noteFor(d: AiData, r: Record_, l: StudentLine): string {
  const own = d.students.find((s) => s.id === l.id)?.teacherNote;
  if (own) return own;
  return l.marks
    .flatMap((m) => {
      const j = r.judged[l.id]?.[m.questionId];
      if (m.verdict === "missing") return [`${d.questions[m.ref]?.label ?? ""}: chưa làm.`];
      return j?.note && j.verdict !== "right" ? [`${m.label}: ${j.note}`] : [];
    })
    .join(" ")
    .slice(0, 2000);
}

function TwinCard({
  t,
  a,
  b,
  name,
  label,
  onFine,
}: {
  t: Twin;
  a: AiPhoto;
  b: AiPhoto;
  name: Map<string, string>;
  label: (p: AiPhoto) => string;
  onFine: () => void;
}) {
  return (
    <article className="grid gap-2 rounded-lg border border-red-200 bg-red-50/40 p-3">
      <p className="text-sm">
        <b>{twinText(t)}.</b> {t.seen?.why}
      </p>
      <div className="grid grid-cols-2 gap-2">
        {[a, b].map((p) => (
          <figure key={p.id} className="grid gap-1 text-sm">
            <a href={p.url} target="_blank" rel="noreferrer">
              <img
                src={p.url}
                alt={`Bài của ${name.get(p.studentId)}`}
                className="h-56 w-full rounded border bg-white object-contain"
              />
            </a>
            <figcaption>
              <b>{name.get(p.studentId)}</b>, {label(p)}
              <span className="block text-xs text-muted-foreground">
                Gửi lúc {time.format(new Date(p.at))}
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={onFine}>
          Không trùng, bỏ khỏi báo cáo
        </Button>
      </div>
    </article>
  );
}

function AnswerCard({
  label,
  text,
  a,
  disabled,
  onSave,
}: {
  label: string;
  text: string;
  a: Record_["answers"][string];
  disabled: boolean;
  onSave: (answer: string, solution: string) => void;
}) {
  const [edit, setEdit] = useState<{ answer: string; solution: string } | null>(null);
  return (
    <article className="grid gap-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <b>{label}</b>
        {a.by === "teacher" ? (
          <span className="text-emerald-700">Thầy cô đã sửa</span>
        ) : a.sure ? (
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> Hai bản AI ra cùng kết quả
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-red-700">
            <TriangleAlert className="h-4 w-4" /> Cần thầy cô kiểm tra
          </span>
        )}
        {!edit && (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto h-7"
            disabled={disabled}
            onClick={() => setEdit({ answer: a.answer, solution: a.solution })}
          >
            <Pencil />
            Sửa
          </Button>
        )}
      </div>
      <ExamMath text={text} />
      {a.note && <ExamMath text={a.note} className="text-red-800" />}
      {edit ? (
        <>
          <label className="grid gap-1">
            Đáp án
            <Input
              value={edit.answer}
              onChange={(e) => setEdit({ ...edit, answer: e.target.value })}
            />
          </label>
          <label className="grid gap-1">
            Lời giải (công thức đặt giữa hai dấu $)
            <Textarea
              rows={6}
              value={edit.solution}
              onChange={(e) => setEdit({ ...edit, solution: e.target.value })}
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setEdit(null)}>
              Hủy
            </Button>
            <Button
              size="sm"
              disabled={!edit.answer.trim() && !edit.solution.trim()}
              onClick={() => {
                onSave(edit.answer.trim(), edit.solution.trim());
                setEdit(null);
              }}
            >
              Lưu đáp án
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-2">
            <b>Đáp án:</b> <ExamMath text={a.answer || "—"} />
          </div>
          <ExamMath text={a.solution} className="border-l-4 pl-3 text-muted-foreground" />
        </>
      )}
    </article>
  );
}

const CHOICES: [Verdict, number][] = [
  ["right", 1],
  ["partly", 0.5],
  ["wrong", 0],
];
function LookDialog({
  d,
  r,
  student,
  questionId,
  onClose,
  onJudge,
}: {
  d: AiData;
  r: Record_;
  student: string;
  questionId: string;
  onClose: () => void;
  onJudge: (j: Judged) => void;
}) {
  const s = d.students.find((x) => x.id === student)!;
  const ref = s.items.find((x) => x.questionId === questionId)!.ref;
  const q = d.questions[ref]!;
  const photos = d.photos.filter((p) => p.studentId === student && p.questionId === questionId);
  const j = r.judged[student]?.[questionId];
  const a = reportAnswer(d, r, ref);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
        <DialogTitle>
          {s.name} · {q.label}
        </DialogTitle>
        <DialogDescription className="sr-only">Ảnh bài làm và nhận xét của AI</DialogDescription>
        <ExamMath text={q.text} className="text-sm" />
        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid content-start gap-2">
            {photos.map((p) => (
              <a key={p.id} href={p.url} target="_blank" rel="noreferrer">
                <img src={p.url} alt="Ảnh bài làm" className="w-full rounded border bg-white" />
              </a>
            ))}
            {!photos.length && (
              <p className="text-sm text-muted-foreground">Câu này làm trên web, máy đã chấm.</p>
            )}
          </div>
          <div className="grid content-start gap-3 text-sm">
            {j && (
              <>
                <p>
                  <span className={`rounded border px-2 py-1 font-semibold ${TONE[j.verdict]}`}>
                    {VERDICT_LABEL[j.verdict]}
                  </span>
                </p>
                {j.unclear && (
                  <div className="text-violet-900">
                    <b>Chưa rõ:</b> <ExamMath text={j.unclear} />
                  </div>
                )}
                {j.note && (
                  <div>
                    <b>Nhận xét:</b> <ExamMath text={j.note} />
                  </div>
                )}
                {j.read && (
                  <div>
                    <b>AI đọc được:</b>
                    <ExamMath text={j.read} className="text-muted-foreground" />
                  </div>
                )}
              </>
            )}
            {a && (a.answer || a.solution) && (
              <details>
                <summary className="cursor-pointer font-semibold">Đáp án chuẩn</summary>
                <ExamMath text={[a.answer, a.solution].filter(Boolean).join("\n")} />
              </details>
            )}
            {j && (
              <div className="grid gap-1">
                <b>Thầy cô kết luận</b>
                <span className="flex flex-wrap gap-2">
                  {CHOICES.map(([v, share]) => (
                    <Button
                      key={v}
                      size="sm"
                      variant={j.verdict === v && !j.unclear ? "default" : "outline"}
                      onClick={() => onJudge({ ...j, verdict: v, share, unclear: "" })}
                    >
                      {VERDICT_LABEL[v]}
                    </Button>
                  ))}
                </span>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
