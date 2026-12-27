// What to write: by request, like a sample exam, or from the questions students got wrong most.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardList, Copy, FileUp, Sparkles, TrendingDown } from "lucide-react";
import { QuestionView } from "@/components/exam/ExamMath";
import { ImportWord } from "@/components/exam/ImportWord";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { compareByGivenName } from "@/lib/exam/accounts";
import { listBanks } from "@/lib/exam/bank-store";
import { listClassStudents, listExamClasses } from "@/lib/exam/classes.functions";
import { listMatrices, type MatrixRow } from "@/lib/exam/matrix-store";
import {
  KIND_LABEL,
  LEVEL_LABEL,
  type QuestionBody,
  type QuestionLevel,
} from "@/lib/exam/questions";
import { listTopics } from "@/lib/exam/topic-store";
import { ancestors, pathLabels, type BankRef, type Topic } from "@/lib/exam/topics";
import { getWordExamQuestions } from "@/lib/exam/word-exam.functions";
import {
  KINDS,
  kindTotal,
  LEVELS,
  levelsOf,
  NATIONAL,
  newItem,
  requestsFor,
  specsFromRequest,
  specsFromSamples,
  wantedOf,
  wantedTotal,
  type Job,
  type Spec,
  type Wanted,
} from "@/lib/gen/gen";
import type { FreeModel } from "@/lib/ai/gemini-free";
import { getMissedQuestions } from "@/lib/gen/gen.functions";
import type { Missed } from "@/lib/gen/gen.server";
import { GRADES, gradeOf, type Grade, type PrepMeta } from "@/lib/prep/prep";
import { getPrepList, readPrep } from "@/lib/prep/prep.functions";
import { ModelPick } from "./ModelPick";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
type Way = "request" | "sample" | "missed";
type Sample = { body: QuestionBody; level: QuestionLevel; lesson?: string };
const MAX = 60;

const WAYS: [Way, string, string, typeof Copy][] = [
  ["request", "Theo yêu cầu", "Chọn bài, số câu, mức độ hoặc dán ma trận", ClipboardList],
  ["sample", "Tương tự đề mẫu", "Mỗi câu của đề mẫu ra một câu mới cùng dạng", Copy],
  ["missed", "Từ câu sai nhiều", "Bài mới cho những câu học sinh hay sai", TrendingDown],
];

export function NewJob({
  userId,
  onCreate,
}: {
  userId: string;
  onCreate: (job: Job) => Promise<void>;
}) {
  const [query] = useState(() => new URLSearchParams(window.location.search));
  const [way, setWay] = useState<Way>(query.get("kieu") === "sai" ? "missed" : "request");
  const [grade, setGrade] = useState<Grade>("11");
  const [title, setTitle] = useState("");
  const [wishes, setWishes] = useState("");
  const [writer, setWriter] = useState<FreeModel | null>(null);
  const [checker, setChecker] = useState<FreeModel | null>(null);
  const [fallback, setFallback] = useState(true);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [banks, setBanks] = useState<BankRef[]>([]);
  const [matrices, setMatrices] = useState<MatrixRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([listTopics(), listBanks(), listMatrices()])
      .then(([t, b, m]) => {
        setTopics(t);
        setBanks(b);
        setMatrices(m);
      })
      .catch((e) => setError(message(e)));
  }, []);

  async function create(name: string, specs: Spec[]) {
    if (!specs.length) return setError("Hãy chọn ít nhất một câu.");
    if (specs.length > MAX) return setError(`Mỗi lần sinh tối đa ${MAX} câu.`);
    setBusy(true);
    setError("");
    try {
      await onCreate({
        title: (title.trim() || name).slice(0, 150),
        grade,
        wishes: wishes.trim(),
        writer,
        checker,
        fallback,
        items: specs.map(newItem),
      });
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  /** The end of each way's own part: what it will take, and the button. */
  const finish = (name: string, make: () => Spec[], count: Spec[]) => (
    <Finish count={count} busy={busy} onGo={() => void create(name, make())} />
  );

  return (
    <section className="grid gap-4 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Sinh đề mới</h2>
      <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Cách sinh đề">
        {WAYS.map(([w, name, what, Icon]) => (
          <button
            key={w}
            type="button"
            aria-pressed={way === w}
            onClick={() => {
              setWay(w);
              setError("");
            }}
            className={`grid gap-1 rounded-xl border p-3 text-left ${way === w ? "border-primary bg-blue-50 ring-1 ring-primary" : "hover:bg-muted"}`}
          >
            <span className="flex items-center gap-2 font-semibold">
              <Icon size={18} className="text-primary" />
              {name}
            </span>
            <span className="text-xs text-muted-foreground">{what}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="grid min-w-0 flex-1 basis-60 gap-1 text-sm">
          Tên đề (bỏ trống thì web tự đặt)
          <Input maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">
          Khối
          <select
            className="entry-select"
            value={grade}
            onChange={(e) => setGrade(e.target.value as Grade)}
          >
            {GRADES.map((g) => (
              <option key={g} value={g}>
                Khối {g}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="grid gap-1 text-sm">
        {way === "request"
          ? "Yêu cầu thêm, hoặc dán ma trận đặc tả vào đây"
          : "Yêu cầu thêm (không bắt buộc)"}
        <Textarea
          rows={way === "request" ? 4 : 2}
          maxLength={8000}
          placeholder="Ví dụ: 2 câu thực tế mức vận dụng, bối cảnh ít gặp; không dùng đạo hàm"
          value={wishes}
          onChange={(e) => setWishes(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-4">
        <ModelPick label="Bản AI soạn câu" value={writer} onChange={setWriter} />
        <ModelPick
          label="Bản AI giải lại để kiểm tra"
          value={checker}
          onChange={setChecker}
          detail={false}
        />
      </div>
      {(writer || checker) && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={fallback}
            onChange={(e) => setFallback(e.target.checked)}
          />
          <span>
            Bản đã chọn hết lượt thì tự chuyển sang bản khác. Bỏ tích thì web dừng lại, hôm sau bấm
            Làm tiếp.
          </span>
        </label>
      )}
      {way === "request" ? (
        <RequestPart
          key={grade}
          grade={grade}
          topics={topics}
          banks={banks}
          matrices={matrices}
          finish={finish}
        />
      ) : way === "sample" ? (
        <SamplePart userId={userId} matrices={matrices} finish={finish} />
      ) : (
        <MissedPart initialClass={query.get("lop") ?? ""} onGrade={setGrade} finish={finish} />
      )}
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
type FinishFn = (name: string, make: () => Spec[], count: Spec[]) => ReactNode;

function Finish({ count, busy, onGo }: { count: Spec[]; busy: boolean; onGo: () => void }) {
  const need = requestsFor(count);
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-3">
      <span className="min-w-0 flex-1 text-sm text-muted-foreground">
        {count.length
          ? `${count.length} câu, cần khoảng ${need.write} lượt soạn và ${need.check} lượt giải lại của Gemini.`
          : "Chưa chọn câu nào."}
      </span>
      <Button disabled={busy || !count.length} onClick={onGo}>
        <Sparkles />
        {busy ? "Đang mở…" : "Sinh đề"}
      </Button>
    </div>
  );
}

/** A number that may be emptied while typing. */
function CountBox({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        className="w-24"
        value={text ?? value}
        onFocus={(e) => e.target.select()}
        onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value !== "")
            onChange(Math.max(0, Math.min(max, Math.round(Number(e.target.value)) || 0)));
        }}
      />
    </label>
  );
}
function HowMany({
  value,
  samples,
  onChange,
}: {
  value: number;
  samples: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <CountBox label="Số câu cần sinh" value={value} max={MAX} onChange={onChange} />
      <p className="flex-1 basis-60 pb-2 text-sm text-muted-foreground">
        Có {samples} câu mẫu.{" "}
        {value > samples
          ? "Nhiều hơn số câu mẫu thì web lấy lại mẫu từ câu đầu, mỗi lần ra một câu khác."
          : value < samples
            ? `Web dùng ${value} câu mẫu đầu tiên.`
            : "Mỗi câu mẫu ra một câu mới."}
      </p>
    </div>
  );
}

function RequestPart({
  grade,
  topics,
  banks,
  matrices,
  finish,
}: {
  grade: Grade;
  topics: Topic[];
  banks: BankRef[];
  matrices: MatrixRow[];
  finish: FinishFn;
}) {
  const [wanted, setWanted] = useState<Wanted>(NATIONAL);
  const [picked, setPicked] = useState<string[]>([]);
  const [other, setOther] = useState("");
  const [matrix, setMatrix] = useState("");
  // the bài of this khối in the teacher's own tree
  const lessons = useMemo(() => {
    const title = new Map(topics.map((t) => [t.id, t.title]));
    return topics
      .filter((t) => {
        if (t.level !== "lesson") return false;
        const root = ancestors(topics, t.id).at(-1) ?? "";
        const g = gradeOf(title.get(root) ?? "");
        return g === null || g === grade;
      })
      .sort((a, b) => a.title.localeCompare(b.title, "vi", { numeric: true }));
  }, [topics, grade]);
  const names = [
    ...lessons.filter((l) => picked.includes(l.id)).map((l) => l.title),
    ...other
      .split(/[\n;]/)
      .map((x) => x.trim().slice(0, 500))
      .filter(Boolean),
  ];
  const bankMatrices = matrices.filter((m) => m.purpose === "bank" && m.slots.length);
  const chosen = bankMatrices.find((m) => m.id === matrix);
  const make = (): Spec[] => {
    if (!chosen) return specsFromRequest(wanted, names);
    const labels = pathLabels(topics, banks);
    return chosen.slots.map((s) => ({
      id: crypto.randomUUID(),
      kind: s.kind,
      level: s.level ?? "th",
      lesson: (labels.get(s.topicId ?? s.bankId) ?? "").slice(0, 500),
      bankId: s.topicId ? null : s.bankId,
      sample: null,
    }));
  };
  const total = wantedTotal(wanted);
  return (
    <div className="grid gap-4">
      {bankMatrices.length > 0 && (
        <label className="grid gap-1 text-sm">
          Theo ma trận đề đã có
          <select
            className="entry-select w-full"
            value={matrix}
            onChange={(e) => setMatrix(e.target.value)}
          >
            <option value="">Không dùng, tự chọn ở dưới</option>
            {bankMatrices.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} ({m.slots.length} câu)
              </option>
            ))}
          </select>
        </label>
      )}
      {!chosen && (
        <>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm">Nội dung (chọn một hoặc nhiều bài)</legend>
            {lessons.length > 0 && (
              <div className="flex max-h-52 flex-wrap gap-1.5 overflow-y-auto">
                {lessons.map((l) => {
                  const on = picked.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setPicked(on ? picked.filter((x) => x !== l.id) : [...picked, l.id])
                      }
                      className={`rounded-full border px-3 py-1.5 text-left text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
                    >
                      {l.title}
                    </button>
                  );
                })}
              </div>
            )}
            <Input
              aria-label="Nội dung khác"
              placeholder="Nội dung khác, cách nhau bằng dấu chấm phẩy"
              value={other}
              maxLength={2000}
              onChange={(e) => setOther(e.target.value)}
            />
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm">Số câu cần sinh</legend>
            <div className="flex flex-wrap gap-4">
              <CountBox
                label="Cả đề"
                value={total}
                max={MAX}
                onChange={(n) => setWanted(wantedOf(n))}
              />
              {KINDS.map((k) => (
                <CountBox
                  key={k}
                  label={KIND_LABEL[k]}
                  value={kindTotal(wanted, k)}
                  max={MAX}
                  onChange={(n) => setWanted({ ...wanted, [k]: levelsOf(k, n) })}
                />
              ))}
            </div>
          </fieldset>
          <div className="overflow-x-auto">
            <table className="text-sm">
              <caption className="mb-1 text-left text-sm">
                Chia theo mức độ (web tự chia, sửa được)
              </caption>
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-1" />
                  {LEVELS.map((l) => (
                    <th key={l} className="p-1 font-medium">
                      {LEVEL_LABEL[l]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {KINDS.map((k) => (
                  <tr key={k}>
                    <th className="whitespace-nowrap p-1 pr-3 text-left font-medium">
                      {KIND_LABEL[k]}
                    </th>
                    {LEVELS.map((l) => (
                      <td key={l} className="p-1">
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={40}
                          className="w-16"
                          aria-label={`${KIND_LABEL[k]}, ${LEVEL_LABEL[l]}`}
                          value={wanted[k][l]}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            setWanted({
                              ...wanted,
                              [k]: {
                                ...wanted[k],
                                [l]: Math.max(
                                  0,
                                  Math.min(40, Math.round(Number(e.target.value)) || 0),
                                ),
                              },
                            })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Đề theo yêu cầu không có hình vẽ, câu hình học được mô tả bằng chữ. Muốn có hình, dùng
            đề mẫu có hình.
          </p>
        </>
      )}
      {finish(
        chosen ? `Đề AI theo ${chosen.title}` : `Đề AI khối ${grade}, ${total} câu`,
        make,
        make(),
      )}
    </div>
  );
}

function SamplePart({
  userId,
  matrices,
  finish,
}: {
  userId: string;
  matrices: MatrixRow[];
  finish: FinishFn;
}) {
  const loadPrep = useServerFn(getPrepList);
  const readOne = useServerFn(readPrep);
  const readWord = useServerFn(getWordExamQuestions);
  const [prep, setPrep] = useState<PrepMeta[]>([]);
  const [source, setSource] = useState("");
  const [name, setName] = useState("");
  const [samples, setSamples] = useState<Sample[] | null>(null);
  const [off, setOff] = useState<Set<number>>(new Set());
  const [file, setFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    loadPrep()
      .then(setPrep)
      .catch((e) => setError(message(e)));
  }, [loadPrep]);
  const words = useMemo(
    () => matrices.filter((m) => m.purpose === "word_exam").reverse(),
    [matrices],
  );
  async function choose(value: string) {
    setSource(value);
    setSamples(null);
    setOff(new Set());
    setError("");
    if (!value) return;
    const [kind, id] = value.split(":") as [string, string];
    setBusy(true);
    try {
      if (kind === "prep") {
        setName(prep.find((p) => p.id === id)?.title ?? "");
        setSamples(await readOne({ data: { id } }));
      } else {
        setName(words.find((m) => m.id === id)?.title ?? "");
        const r = await readWord({ data: { id } });
        setSamples(r.questions.flatMap((q) => (q.body ? [{ body: q.body, level: q.level }] : [])));
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const chosen = (samples ?? []).filter((_, i) => !off.has(i));
  const [count, setCount] = useState<number | null>(null);
  const total = count ?? chosen.length;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-1 basis-72 gap-1 text-sm">
          Đề mẫu có trên web
          <select
            className="entry-select w-full"
            value={source}
            onChange={(e) => void choose(e.target.value)}
          >
            <option value="">Chọn đề</option>
            {prep.length > 0 && (
              <optgroup label="Luyện thi">
                {prep.map((p) => (
                  <option key={p.id} value={`prep:${p.id}`}>
                    {p.title}
                  </option>
                ))}
              </optgroup>
            )}
            {words.length > 0 && (
              <optgroup label="Đề từ file Word">
                {words.map((m) => (
                  <option key={m.id} value={`word:${m.id}`}>
                    {m.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <Button variant="outline" onClick={() => setFile(true)}>
          <FileUp />
          Hoặc chọn file Word
        </Button>
      </div>
      {error && <p className="error-note">{error}</p>}
      {busy && <p className="text-sm text-muted-foreground">Đang đọc đề mẫu…</p>}
      {samples && (
        <SampleList
          title={name}
          list={samples.map((s) => ({ ...s, note: "" }))}
          off={off}
          onOff={setOff}
        />
      )}
      {chosen.length > 0 && <HowMany value={total} samples={chosen.length} onChange={setCount} />}
      {finish(
        `${name || "Đề mẫu"} (đề tương tự)`,
        () => specsFromSamples(chosen, total),
        specsFromSamples(chosen, total),
      )}
      <Dialog open={file} onOpenChange={setFile}>
        <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
          {file && (
            <ImportWord
              userId={userId}
              bankTitle=""
              defaultTopic=""
              mode="exam"
              busy={false}
              onClose={() => setFile(false)}
              onSave={(list, fileName) => {
                setSource("");
                setName(fileName.replace(/\.docx$/i, ""));
                setSamples(list.map(({ body, level }) => ({ body, level })));
                setOff(new Set());
                setFile(false);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MissedPart({
  initialClass,
  onGrade,
  finish,
}: {
  initialClass: string;
  onGrade: (g: Grade) => void;
  finish: FinishFn;
}) {
  const loadClasses = useServerFn(listExamClasses);
  const loadStudents = useServerFn(listClassStudents);
  const load = useServerFn(getMissedQuestions);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [students, setStudents] = useState<{ id: string; fullName: string }[]>([]);
  const [classId, setClassId] = useState(initialClass);
  const [studentId, setStudentId] = useState("");
  const [days, setDays] = useState(60);
  const [count, setCount] = useState<number | null>(null);
  const [rows, setRows] = useState<Missed[] | null>(null);
  const [off, setOff] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  useEffect(() => {
    loadClasses()
      .then((l) =>
        setClasses(
          l
            .filter((c) => !c.archived)
            .map((c) => ({ id: c.id, name: c.name }))
            .sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true })),
        ),
      )
      .catch((e) => setError(message(e)));
  }, [loadClasses]);
  const name = classes.find((c) => c.id === classId)?.name ?? "";
  useEffect(() => {
    const g = gradeOf(name);
    if (g) onGrade(g);
  }, [name, onGrade]);
  useEffect(() => {
    setStudents([]);
    if (!classId) return;
    let live = true;
    loadStudents({ data: { classId } })
      .then(
        (l) =>
          live && setStudents([...l].sort((a, b) => compareByGivenName(a.fullName, b.fullName))),
      )
      .catch((e) => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [classId, loadStudents]);
  useEffect(() => {
    let live = true;
    setRows(null);
    setError("");
    load({
      data: { classId: classId || null, studentId: studentId || null, days, limit: 20 },
    })
      .then((l) => {
        if (!live) return;
        setRows(l);
        // the ten worst to begin with
        setOff(new Set(l.map((_, i) => i).slice(10)));
      })
      .catch((e) => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [load, classId, studentId, days]);
  const chosen = (rows ?? []).filter((_, i) => !off.has(i));
  const total = count ?? chosen.length;
  const who = studentId ? (students.find((s) => s.id === studentId)?.fullName ?? "") : name;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="grid gap-1">
          Lớp
          <select
            className="entry-select"
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setStudentId("");
            }}
          >
            <option value="">Tất cả các lớp</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {classId && (
          <label className="grid gap-1">
            Học sinh
            <select
              className="entry-select"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
            >
              <option value="">Cả lớp</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1">
          Các bài thi trong
          <select
            className="entry-select"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={14}>2 tuần qua</option>
            <option value={60}>2 tháng qua</option>
            <option value={365}>1 năm qua</option>
          </select>
        </label>
      </div>
      {error && <p className="error-note">{error}</p>}
      {!rows ? (
        !error && <p className="text-sm text-muted-foreground">Đang tìm câu sai nhiều…</p>
      ) : !rows.length ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Chưa có câu nào sai trong các bài thi đã đóng của khoảng thời gian này
          {studentId ? "" : " (cần ít nhất 5 bài làm cho mỗi câu)"}.
        </p>
      ) : (
        <SampleList
          title="Sai nhiều nhất ở trên"
          list={rows.map((r) => ({
            ...r,
            note: studentId
              ? `sai ${r.wrong}/${r.seen} lần`
              : `${Math.round((r.wrong / r.seen) * 100)}% chưa đúng (${r.wrong}/${r.seen} bài)`,
          }))}
          off={off}
          onOff={setOff}
        />
      )}
      {chosen.length > 0 && <HowMany value={total} samples={chosen.length} onChange={setCount} />}
      {finish(
        `Bài tập từ câu hay sai${who ? `, ${who}` : ""}`,
        () => specsFromSamples(chosen, total),
        specsFromSamples(chosen, total),
      )}
    </div>
  );
}

function SampleList({
  title,
  list,
  off,
  onOff,
}: {
  title: string;
  list: (Sample & { note: string })[];
  off: Set<number>;
  onOff: (s: Set<number>) => void;
}) {
  const all = off.size === 0;
  return (
    <div className="grid gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <b className="min-w-0 flex-1">{title}</b>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={all}
            onChange={() => onOff(all ? new Set(list.map((_, i) => i)) : new Set())}
          />
          Chọn cả {list.length} câu
        </label>
      </div>
      <ol className="grid max-h-[50vh] gap-2 overflow-y-auto">
        {list.map((s, i) => (
          <li key={i} className={`rounded-lg border p-3 ${off.has(i) ? "opacity-60" : ""}`}>
            <label className="mb-1 flex flex-wrap items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!off.has(i)}
                onChange={(e) => {
                  const next = new Set(off);
                  if (e.target.checked) next.delete(i);
                  else next.add(i);
                  onOff(next);
                }}
              />
              <b>Câu {i + 1}</b>
              <span className="text-xs text-muted-foreground">
                {KIND_LABEL[s.body.data.kind]} · {LEVEL_LABEL[s.level]}
              </span>
              {s.note && <span className="text-xs font-semibold text-red-700">{s.note}</span>}
            </label>
            <QuestionView body={s.body} showAnswer />
          </li>
        ))}
      </ol>
    </div>
  );
}
