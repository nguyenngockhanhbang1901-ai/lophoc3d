// "Báo cáo bài tập": who has done what; photos judged by AI, on the web by itself after closing or
// from this page; what waits for the teacher; photos sent by two students; and the results given
// back, with a mark or only telling what is wrong.
import { sameLinks } from "@/lib/homework/photo-links";
import { PhotoThumb } from "./PhotoThumb";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Pause,
  Pencil,
  Send,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { AiKeyField } from "@/components/ai/KeyManager";
import { useHomeroomAi } from "@/components/homeroom/AiDraft";
import { ExamMath } from "@/components/exam/ExamMath";
import { ModelPick } from "@/components/gen/ModelPick";
import { useGeminiKeys } from "@/components/ai/use-keys";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { freeGemini, StoppedError, type FreeModel } from "@/lib/ai/gemini-free";
import {
  applyPatch,
  DRAW,
  EMPTY,
  pairOf,
  printOf,
  reportOf,
  reportText,
  twinText,
  type AiData,
  type AiPhoto,
  type Record_,
  type Twin,
} from "@/lib/homework/ai-mark";
import type { AutoState } from "@/lib/homework/ai-job";
import {
  applySay,
  decided,
  MODE_LABEL,
  MODES,
  NOTHING_SAID,
  readyOf,
  withSay,
  type Mode,
  type Say,
  type SayPatch,
} from "@/lib/homework/ai-review";
import { requestsLeft, runHomeworkAi, type LoadedPhoto } from "@/lib/homework/ai-run";
import { saveGradedHwInk } from "@/lib/ink/ink.functions";
import {
  askHomeworkAuto,
  giveBackHomework,
  homeworkAuto,
  homeworkForAi,
  saveHomeworkAi,
  sayHomeworkAi,
  setHomeworkAuto,
} from "@/lib/homework/homework.functions";
import { fromLocalInput, toLocalInput } from "./local-time";
import { ReviewWork, type Filter } from "./ReviewWork";
import { useKeeper } from "./use-keeper";
import { SHORT, TONE } from "./verdicts";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const time = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  day: "2-digit",
  month: "2-digit",
});
/** 21:00 (Việt Nam) tomorrow */
function tomorrow(): string {
  const t = new Date(Date.now() + 86_400_000 + 7 * 3_600_000);
  t.setUTCHours(21 - 7, 0, 0, 0);
  return t.toISOString();
}
const vn = (n: number) => String(n).replace(".", ",");
const clock = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
});
const hm = (iso: string) => clock.format(new Date(iso));

/** How far marking has gone, and whether the web is at it now. */
function MarkBar({
  done,
  total,
  label,
  active,
}: {
  done: number;
  total: number;
  label: string;
  active: boolean;
}) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">
          {done}/{total} · {pct}%
        </span>
      </div>
      <div
        className="h-2.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <div
          className={`h-full rounded-full bg-primary transition-[width] duration-700 ${active ? "animate-pulse" : ""}`}
          style={{ width: `${Math.max(pct, active && pct === 0 ? 2 : 0)}%` }}
        />
      </div>
    </div>
  );
}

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
  const keepAi = useServerFn(saveHomeworkAi);
  const keepSay = useServerFn(sayHomeworkAi);
  const keepLines = useServerFn(saveGradedHwInk);
  const give = useServerFn(giveBackHomework);
  const loadAuto = useServerFn(homeworkAuto);
  const saveAuto = useServerFn(setHomeworkAuto);
  const askAuto = useServerFn(askHomeworkAuto);
  const ai = useHomeroomAi();
  const account = useGeminiKeys();
  const keeper = useKeeper();
  const [data, setData] = useState<AiData | null>(null);
  /** what the AI wrote, and what the teacher decided: never one over the other */
  const [record, setRecord] = useState<Record_>(EMPTY);
  const [said, setSaid] = useState<Say>(NOTHING_SAID);
  const [auto, setAuto] = useState<AutoState | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [model, setModel] = useState<FreeModel | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState("");
  const [review, setReview] = useState<{
    filter: Filter;
    at?: { studentId: string; questionId: string };
  } | null>(null);
  const [redo, setRedo] = useState<string | null>(null);
  const stop = useRef(false);
  const photos = useRef(new Map<string, Promise<LoadedPhoto | null>>());

  const refresh = useCallback(async () => {
    try {
      const got = await load({ data: { id } });
      const d = { ...got, photos: sameLinks(got.photos) };
      setData(d);
      setRecord(d.record);
      setSaid(d.say ?? NOTHING_SAID);
      const until = Object.values(d.backs ?? {})
        .flatMap((b) => (b.until && new Date(b.until).getTime() > Date.now() ? [b.until] : []))
        .sort()
        .pop();
      setRedo(until ?? null);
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

  // marking on the web goes on without this page; while it is open, it shows how far that is
  const seen = useRef<string | null>(null);
  const look = useCallback(async () => {
    try {
      const x = await loadAuto({ data: { id, seen: seen.current } });
      seen.current = x.auto.job?.at ?? "";
      setAuto(x.auto);
      if (x.record) setRecord(x.record);
    } catch {
      /* the next look tells */
    }
  }, [loadAuto, id]);
  useEffect(() => {
    void look();
  }, [look]);
  const onWeb = !!auto && (auto.asked || auto.job?.state === "running");
  useEffect(() => {
    if (!onWeb) return;
    const t = window.setInterval(() => void look(), 15_000);
    return () => window.clearInterval(t);
  }, [onWeb, look]);

  const say = useCallback(
    (patch: SayPatch) => {
      setSaid((x) => applySay(x, patch));
      void keeper.keep(() => keepSay({ data: { id, patch } }));
    },
    [keeper, keepSay, id],
  );

  const view = useMemo(() => (data ? withSay(data, record, said) : null), [data, record, said]);
  const rep = useMemo(() => (data && view ? reportOf(data, view) : null), [data, view]);
  const ready = useMemo(
    () => (data && view && rep ? readyOf(data, view, rep, said.mode, redo) : null),
    [data, view, rep, said.mode, redo],
  );
  if (!data || !view || !rep || !ready)
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent>
          <DialogTitle>Báo cáo bài tập</DialogTitle>
          <DialogDescription>{error || "Đang tải…"}</DialogDescription>
        </DialogContent>
      </Dialog>
    );
  const d = data;
  const r = view;
  const byPhoto = new Map(d.photos.map((p) => [p.id, p]));
  const name = new Map(d.students.map((s) => [s.id, s.name]));
  const fresh = d.photos.filter((p) => !r.compared.includes(p.id)).length;
  const left = rep.sent - rep.judged;
  const sentKeys = new Set(d.photos.map((p) => `${p.studentId} ${p.questionId}`));
  const answers = [
    ...new Set(
      rep.lines.flatMap((l) =>
        l.marks.flatMap((m) => (r.answers[m.ref] && d.questions[m.ref] ? [m.ref] : [])),
      ),
    ),
  ];

  async function run() {
    if (!ai.apiKey.trim()) return setError("Chưa có khóa Gemini. Hãy bấm “Nhập khóa” trước.");
    stop.current = false;
    setRunning(true);
    setError("");
    setDone("");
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
          onPatch: (patch) => {
            setRecord((x) => applyPatch(x, patch));
            void keeper.keep(() => keepAi({ data: { id, patch } }));
          },
          // the lines read while judging: training data for the teacher's own reading model
          onLines: (list, by) =>
            void keepLines({ data: { photos: list, by } }).catch(() => undefined),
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

  async function act(what: string, fn: () => Promise<string>) {
    setBusy(what);
    setError("");
    setDone("");
    try {
      setDone(await fn());
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }
  /** the web marks with the keys of the account, not with those of this browser */
  const inAccount = async () => {
    if (!account.keys.length) throw new Error("Chưa có khóa Gemini. Hãy bấm “Nhập khóa” trước.");
    if (account.where === "device") await account.save(account.keys);
  };
  const switchAuto = (on: boolean) =>
    act("auto", async () => {
      if (on) await inAccount();
      await saveAuto({ data: { id, on } });
      await look();
      return on
        ? "Đã bật tự chấm cho bài này. Bài khóa rồi thì web chấm trong vài phút."
        : "Đã tắt tự chấm cho bài này.";
    });
  const markOnWeb = () =>
    act("web", async () => {
      await inAccount();
      await askAuto({ data: { id, what: "now", model } });
      await look();
      return "Web sẽ bắt đầu chấm trong vài phút. Thầy cô có thể tắt máy.";
    });
  const stopWeb = () =>
    act("web", async () => {
      await askAuto({ data: { id, what: "stop", model: null } });
      await look();
      return "Web dừng sau câu đang chấm.";
    });
  const giveBack = () => {
    const undone = said.mode === "tell" ? ready!.send.filter((l) => l.teacherScore !== null) : [];
    if (
      undone.length &&
      !window.confirm(
        `Không lấy điểm: điểm đã ghi cho bài này của ${undone.length} em sẽ được bỏ. Gửi kết quả?`,
      )
    )
      return;
    void act("give", async () => {
      if (!(await keeper.flush()))
        throw new Error("Còn kết quả chưa lưu lên web, hãy kiểm tra mạng rồi bấm lại.");
      const { sent } = await give({
        data: { id, studentIds: ready!.send.map((l) => l.id), mode: said.mode, until: redo },
      });
      await refresh();
      onMarked();
      return `Đã gửi kết quả cho ${sent} em.`;
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (o || busy) return;
        if (
          running &&
          !window.confirm("Máy này đang chấm dở. Đóng thì dừng, phần đã chấm vẫn giữ. Đóng?")
        )
          return;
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
            <div className="text-sm">
              <p className="font-semibold">Chấm ảnh bằng AI</p>
              <p className="text-muted-foreground">
                {left > 0
                  ? `Đã chấm ${rep.judged}/${rep.sent} câu gửi bằng ảnh, còn ${left} câu chưa chấm. Câu đã chấm không chấm lại.`
                  : `Đã chấm hết ${rep.judged} câu gửi bằng ảnh.${fresh ? ` Còn ${fresh} ảnh chưa so trùng.` : ""}`}
              </p>
            </div>
            {rep.sent > 0 && (
              <MarkBar
                done={left > 0 ? rep.judged : d.photos.length - fresh}
                total={left > 0 ? rep.sent : d.photos.length}
                label={left > 0 ? "Câu đã chấm" : "Ảnh đã so trùng"}
                active={running || auto?.job?.state === "running"}
              />
            )}
            <AiKeyField />
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1 size-4"
                checked={!!auto?.auto}
                disabled={!auto || !!busy}
                onChange={(e) => void switchAuto(e.target.checked)}
              />
              <span>
                <b>Tự chấm AI bài này khi khóa bài</b>
                <span className="block text-xs text-muted-foreground">
                  Chỉ bài được tích mới tự chấm. Web chấm bằng khóa Gemini trong tài khoản, thầy cô
                  không cần mở máy. Câu đã chấm không chấm lại.
                </span>
              </span>
            </label>
            {onWeb || running ? (
              <div className="flex flex-wrap items-center gap-3">
                <p role="status" className="min-w-0 flex-1 text-sm text-primary">
                  {running
                    ? `${status} Giữ trang này mở.`
                    : auto?.job?.state === "running"
                      ? Date.now() - new Date(auto.job.at).getTime() < 8 * 60_000
                        ? `${auto.job.text}, cập nhật lúc ${hm(auto.job.at)}. Thầy cô có thể đóng trang này.`
                        : `Web chưa chấm thêm từ ${hm(auto.job.at)}, sẽ chạy tiếp trong vài phút.`
                      : auto?.job?.state === "waiting" || auto?.job?.state === "error"
                        ? `${auto.job.text}${auto.job.hold && new Date(auto.job.hold).getTime() > Date.now() ? ` Web thử lại lúc ${hm(auto.job.hold)}.` : ""}`
                        : auto?.busy
                          ? `Web đang chấm bài “${auto.busy.title}”${auto.busy.className ? ` lớp ${auto.busy.className}` : ""} (${auto.busy.done}/${auto.busy.total} câu). Bài này được chấm xen kẽ, bắt đầu trong vài phút.`
                          : auto?.alive
                            ? "Đang chờ web bắt đầu, thường trong vài phút."
                            : "Bộ hẹn giờ trên web chưa hoạt động nên chưa chấm được. Thầy cô dùng “Chấm bằng máy này”."}
                </p>
                <Button
                  variant="outline"
                  disabled={busy === "web"}
                  onClick={() => {
                    if (!running) return void stopWeb();
                    stop.current = true;
                    setStatus("Đang dừng sau yêu cầu này…");
                  }}
                >
                  <Pause />
                  Dừng
                </Button>
              </div>
            ) : (
              (left > 0 || fresh > 0) && (
                <>
                  <ModelPick
                    label={`Bản AI (còn phải chấm cần khoảng ${requestsLeft(d, r)} lượt)`}
                    value={model}
                    onChange={setModel}
                    apiKey={ai.apiKey}
                    also={auto?.counted ?? null}
                    need={requestsLeft(d, r)}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button disabled={!auto || !!busy} onClick={() => void markOnWeb()}>
                      <Sparkles />
                      {rep.judged ? `Chấm tiếp ${left || ""} câu trên web` : "Chấm trên web ngay"}
                    </Button>
                    <span className="text-xs text-muted-foreground">Bấm xong có thể tắt máy.</span>
                  </div>
                  {auto?.job &&
                    (auto.job.state === "waiting" ||
                      auto.job.state === "error" ||
                      (auto.job.state === "done" && auto.job.done < auto.job.total)) && (
                      <p className="text-sm text-amber-800">{auto.job.text}</p>
                    )}
                  <details className="text-sm">
                    <summary className="cursor-pointer text-muted-foreground">
                      Chấm bằng máy này (phải giữ trang mở)
                    </summary>
                    <div className="mt-2 flex flex-wrap items-end gap-3">
                      <Button variant="outline" onClick={() => void run()}>
                        <Sparkles />
                        Chấm, khoảng {requestsLeft(d, r)} lượt Gemini
                      </Button>
                    </div>
                  </details>
                </>
              )
            )}
            <p className="text-xs text-muted-foreground">
              Ảnh bài làm được gửi tới Gemini, tên học sinh trong danh sách thì không. Học sinh chưa
              thấy gì cho đến khi thầy cô gửi kết quả.
            </p>
          </section>
        )}
        {keeper.failed ? (
          <p className="error-note" role="alert">
            Mạng đang trục trặc, còn {keeper.left} kết quả chưa lưu lên web. Đừng đóng trang.{" "}
            <button type="button" className="underline" onClick={() => void keeper.flush()}>
              Lưu lại
            </button>
          </p>
        ) : null}
        {error && (
          <p className="error-note" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="text-sm text-emerald-700">
            {done}
          </p>
        )}

        {rep.judged > 0 && (
          <section
            className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${rep.review ? "border-amber-300 bg-amber-50" : ""}`}
            aria-label="Duyệt bài AI chấm"
          >
            <p className="min-w-0 flex-1 basis-60 text-sm">
              <b className="block">
                {rep.review
                  ? `${rep.review} câu chờ thầy cô duyệt`
                  : "Thầy cô đã duyệt hết câu sai"}
              </b>
              <span className="text-muted-foreground">
                Câu AI cho là sai, sai một phần hoặc chưa rõ chỉ được gửi cho học sinh sau khi thầy
                cô duyệt.
              </span>
            </p>
            {rep.review > 0 && (
              <Button onClick={() => setReview({ filter: "review" })}>
                <ClipboardCheck />
                Duyệt
              </Button>
            )}
            <Button variant="outline" onClick={() => setReview({ filter: "all" })}>
              Xem lại bài AI đã chấm
            </Button>
          </section>
        )}

        {rep.lines.some((l) => l.done > 0) && (
          <section className="grid gap-3 rounded-xl border p-3" aria-label="Trả kết quả">
            <h3 className="font-semibold">Trả kết quả cho học sinh</h3>
            <div
              className="flex flex-wrap gap-x-5 gap-y-2 text-sm"
              role="radiogroup"
              aria-label="Lấy điểm"
            >
              {MODES.map((m) => (
                <label key={m} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="hw-mode"
                    className="size-4"
                    checked={said.mode === m}
                    disabled={!!busy}
                    onChange={() => say({ mode: m satisfies Mode })}
                  />
                  {MODE_LABEL[m]}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={redo !== null}
                  disabled={!!busy}
                  onChange={(e) => setRedo(e.target.checked ? tomorrow() : null)}
                />
                Cho các em gửi lại câu sai đến
              </label>
              <Input
                type="datetime-local"
                className="w-auto"
                aria-label="Hạn gửi lại câu sai"
                disabled={redo === null || !!busy}
                value={toLocalInput(redo ?? tomorrow())}
                onChange={(e) => e.target.value && setRedo(fromLocalInput(e.target.value))}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled={!!busy || running || !ready.send.length} onClick={giveBack}>
                <Send />
                {busy === "give" ? "Đang gửi…" : `Gửi kết quả cho ${ready.send.length} em`}
              </Button>
              <p className="min-w-0 flex-1 basis-56 text-sm text-muted-foreground">
                {[
                  ready.sent.length && `Đã gửi ${ready.sent.length} em.`,
                  ready.held.length &&
                    `${ready.held.length} em chưa gửi được vì còn câu chưa chấm, chờ duyệt hoặc nghi trùng ảnh.`,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </p>
            </div>
          </section>
        )}

        {rep.twins.length > 0 && (
          <section className="grid gap-2" aria-label="Nghi trùng ảnh">
            <h3 className="flex items-center gap-2 font-semibold text-red-800">
              <TriangleAlert className="h-5 w-5" /> Nghi trùng ảnh ({rep.twins.length})
            </h3>
            <p className="text-xs text-muted-foreground">
              AI đã xem kỹ từng cặp ở đây. Thầy cô kết luận, web nhớ và không hỏi lại. Người gửi
              trước chưa chắc là người tự làm.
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
                onSay={(x) => say({ twins: { [pairOf(t.a, t.b)]: x } })}
              />
            ))}
          </section>
        )}

        {(rep.settled.length > 0 || rep.unseen > 0) && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">
              {[
                rep.settled.length && `${rep.settled.length} cặp ảnh thầy cô đã kết luận`,
                rep.unseen && `${rep.unseen} cặp hơi giống nhau, AI chưa xem kỹ nên không tính`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </summary>
            <ul className="mt-2 divide-y rounded-lg border">
              {rep.settled.map((t) => (
                <li key={`${t.a} ${t.b}`} className="flex flex-wrap items-center gap-2 p-2">
                  <span className="min-w-0 flex-1">
                    {name.get(byPhoto.get(t.a)!.studentId)} và{" "}
                    {name.get(byPhoto.get(t.b)!.studentId)}:{" "}
                    <b>{t.copy ? "trùng bài" : "không trùng"}</b>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => say({ twins: { [pairOf(t.a, t.b)]: "ask" } })}
                  >
                    Xem lại
                  </Button>
                </li>
              ))}
            </ul>
          </details>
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
                  {said.mode === "score" && <th className="p-2">Gợi ý</th>}
                  {said.mode === "score" && <th className="p-2">Điểm GV</th>}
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
                      {d.backs?.[l.id] && (
                        <span className="block text-xs text-emerald-700">
                          đã gửi {time.format(new Date(d.backs[l.id]!.at))}
                        </span>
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
                            disabled={!sentKeys.has(`${l.id} ${m.questionId}`)}
                            className={`rounded border px-1.5 py-0.5 text-left text-xs ${TONE[m.verdict]}`}
                            onClick={() =>
                              setReview({
                                filter: "all",
                                at: { studentId: l.id, questionId: m.questionId },
                              })
                            }
                          >
                            {m.label.replace(/^Câu (\S+).*$/, "C$1")}: {SHORT[m.verdict]}
                            {m.review ? "?" : ""}
                          </button>
                        ))}
                      </span>
                    </td>
                    {said.mode === "score" && (
                      <>
                        <td className="p-2 tabular-nums">
                          {l.suggested === null ? "—" : vn(l.suggested)}
                        </td>
                        <td className="p-2 tabular-nums">
                          {l.teacherScore === null ? "—" : vn(l.teacherScore)}
                        </td>
                      </>
                    )}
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
                  disabled={running || onWeb}
                  onSave={(answer, solution) =>
                    say({
                      answers: {
                        [ref]: { answer, solution, by: "teacher", sure: true, note: "" },
                      },
                    })
                  }
                />
              ))}
            </div>
          </details>
        )}

        {review && (
          <ReviewWork
            d={d}
            r={r}
            rep={rep}
            start={review}
            onClose={() => setReview(null)}
            onDecide={(studentId, questionId, what) =>
              say(decided(d, r, studentId, questionId, what))
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TwinCard({
  t,
  a,
  b,
  name,
  label,
  onSay,
}: {
  t: Twin;
  a: AiPhoto;
  b: AiPhoto;
  name: Map<string, string>;
  label: (p: AiPhoto) => string;
  onSay: (x: "fine" | "copy") => void;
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
              <PhotoThumb
                photo={p}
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
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline" onClick={() => onSay("fine")}>
          Không trùng
        </Button>
        <Button size="sm" variant="outline" onClick={() => onSay("copy")}>
          Đúng là trùng bài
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
        {!edit && a.by === "ai" && !a.sure && (
          <Button
            size="sm"
            className="ml-auto h-7"
            disabled={disabled}
            onClick={() => onSave(a.answer, a.solution)}
          >
            <Check />
            Đáp án này đúng
          </Button>
        )}
        {!edit && (
          <Button
            size="sm"
            variant="outline"
            className={`h-7 ${a.by === "ai" && !a.sure ? "" : "ml-auto"}`}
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
