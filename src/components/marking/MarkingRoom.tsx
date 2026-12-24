// One class's handwritten papers: the key, the photos, the marking, and handing them back.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Download,
  FileUp,
  Merge,
  RotateCw,
  Send,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { compareByGivenName } from "@/lib/exam/accounts";
import { askMarking, type MarkingAiInput, type MarkingAiResult } from "@/lib/marking/ai";
import {
  applyReply,
  doubts,
  guessStudent,
  newPaper,
  outOfTen,
  parseRubric,
  recheck,
  rubricText,
  sheetFor,
  sheetProblem,
  totalOf,
  vn,
  type Job,
  type Paper,
} from "@/lib/marking/marking";
import {
  askMarkingAi,
  deleteMarkedPaper,
  markingPhotoSlots,
  readMarking,
  saveMarkedPaper,
  saveMarking,
} from "@/lib/marking/marking.functions";
import {
  createOfflineTest,
  markOfflineUploaded,
  offlineQrRoster,
} from "@/lib/offline/offline.functions";
import { inParallel } from "@/lib/offline/offline";
import { paperFileNames, safeFileName, saveBlob, zipPapers } from "@/lib/offline/download";
import { AiKeyField, useHomeroomAi } from "../homeroom/AiDraft";
import { NumberInput } from "../exam/NumberInput";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { CameraCapture } from "./CameraCapture";
import { KeyEditor } from "./KeyEditor";
import { PaperReview } from "./PaperReview";
import { paperPdf } from "./paint";
import { base64Of, photosFrom, readSources, turned, type Photo } from "./photos";

const BUCKET = "hand-marking";
const message = (e: unknown) =>
  e instanceof Error && e.message ? e.message : "Có lỗi, hãy thử lại";
const day = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function MarkingRoom({ id, onBack }: { id: string; onBack: () => void }) {
  const [job, setJob] = useState<Job | null>(null);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [roster, setRoster] = useState<{ id: string; fullName: string }[]>([]);
  const [tab, setTab] = useState<"key" | "papers">("papers");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [saving, setSaving] = useState(0);
  const [camera, setCamera] = useState(false);
  const [each, setEach] = useState(2);
  const [open, setOpen] = useState<string | null>(null);
  const [marking, setMarking] = useState<Set<string>>(new Set());
  const [dropping, setDropping] = useState<Paper | null>(null);
  const [returning, setReturning] = useState(false);
  const [returned, setReturned] = useState(false);
  /** the key was changed after papers had been marked */
  const [stale, setStale] = useState(false);
  const stop = useRef(false);
  const ai = useHomeroomAi();

  // the newest papers, for work that goes on while the teacher edits
  const now = useRef(papers);
  now.current = papers;
  const jobNow = useRef(job);
  jobNow.current = job;

  useEffect(() => {
    let gone = false;
    readMarking({ data: { id } })
      .then(async (r) => {
        if (gone) return;
        setJob(r.job);
        setPapers(r.papers);
        setUrls(r.urls);
        setTab(r.job.sheets.length ? "papers" : "key");
        if (r.job.classId) {
          const c = await offlineQrRoster({ data: { classId: r.job.classId } });
          if (!gone)
            setRoster(
              c.students
                .map(({ id: sid, fullName }) => ({ id: sid, fullName }))
                .sort((a, b) => compareByGivenName(a.fullName, b.fullName)),
            );
        }
      })
      .catch((e) => !gone && setError(message(e)));
    return () => {
      gone = true;
      stop.current = true;
    };
  }, [id]);

  // ---- saving: a paper or the key a moment after the last change, one request at a time
  const waiting = useRef(new Map<string, number>());
  const lines = useRef(new Map<string, Promise<unknown>>());
  const later = useCallback((key: string, send: () => Promise<unknown>, ms = 900) => {
    const had = waiting.current.get(key);
    if (had) window.clearTimeout(had);
    else setSaving((n) => n + 1);
    waiting.current.set(
      key,
      window.setTimeout(() => {
        waiting.current.delete(key);
        const run = (lines.current.get(key) ?? Promise.resolve())
          .then(async () => {
            for (let i = 0; ; i++)
              try {
                return await send();
              } catch (e) {
                if (i >= 2) throw e;
                await wait(1500 * (i + 1));
              }
          })
          .catch((e) => setError(message(e)))
          .finally(() => setSaving((n) => n - 1));
        lines.current.set(key, run);
      }, ms),
    );
  }, []);
  useEffect(() => {
    if (!saving) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [saving]);

  const put = useCallback(
    (p: Paper) => {
      now.current = now.current.map((x) => (x.id === p.id ? p : x));
      setPapers(now.current);
      later(`p:${p.id}`, async () => {
        const last = now.current.find((x) => x.id === p.id);
        if (last) await saveMarkedPaper({ data: { id, paper: last } });
      });
    },
    [id, later],
  );
  const changeJob = (next: Job) => {
    jobNow.current = next;
    setJob(next);
    if (now.current.some((p) => p.status === "done")) setStale(true);
    later("job", () => saveMarking({ data: { id, job: jobNow.current! } }));
  };

  // ---- AI
  const ask = async (q: Omit<MarkingAiInput, "apiKey">): Promise<MarkingAiResult> => {
    const data = { ...q, apiKey: ai.apiKey.trim() };
    if (!data.apiKey) return { text: "", error: "Hãy nhập API key Gemini trước." };
    for (let i = 0; ; i++) {
      let r = await askMarkingAi({ data }).catch((): MarkingAiResult => ({
        text: "",
        error: "Không gửi được yêu cầu, hãy kiểm tra mạng.",
      }));
      if (r.locationBlocked) r = await askMarking(data);
      if (!r.busy || i >= 3 || stop.current) return r;
      await wait(15_000 * (i + 1));
    }
  };
  const readKey = async (files: File[], text: string) => {
    setError("");
    stop.current = false;
    setBusy("Đang đọc file…");
    try {
      const src = await readSources(files, setBusy);
      setBusy("AI đang lập đáp án…");
      const r = await ask({
        task: "rubric",
        model: job!.model,
        prompt: [src.text, text.trim()].filter(Boolean).join("\n\n").slice(0, 110_000),
        images: await Promise.all(src.photos.map((p) => base64Of(p.blob))),
      });
      if (r.error) throw new Error(r.error);
      const sheets = parseRubric(r.text);
      if (!sheets.length)
        throw new Error("AI chưa đọc được đáp án. Hãy thử lại hoặc gửi file rõ hơn.");
      changeJob({ ...jobNow.current!, sheets });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const blobs = useRef(new Map<string, Promise<Blob>>());
  const photo = (path: string) => {
    let b = blobs.current.get(path);
    if (!b) {
      b = fetch(urls[path] ?? "").then((r) => {
        if (!r.ok) throw new Error("Không tải được ảnh bài làm, hãy mở lại trang");
        return r.blob();
      });
      b.catch(() => blobs.current.delete(path));
      blobs.current.set(path, b);
    }
    return b;
  };
  const markOne = async (pid: string): Promise<string> => {
    const start = now.current.find((p) => p.id === pid);
    if (!start) return "";
    setMarking((s) => new Set(s).add(pid));
    try {
      const j = jobNow.current!;
      const images = [];
      for (const p of start.pages) images.push(await base64Of(await photo(p.path)));
      // a code the teacher chose wins over the one read
      const set = start.code && start.status !== "new" ? sheetFor(j.sheets, start.code) : null;
      const sheets = set ? [set] : j.sheets;
      const r = await ask({
        task: "paper",
        model: j.model,
        prompt: rubricText(sheets, j.wishes),
        images,
      });
      const p = now.current.find((x) => x.id === pid);
      if (!p) return "";
      const done = r.error ? null : applyReply(p, sheets, r.text);
      if (!done) {
        const why = r.error || "AI trả lời không đúng dạng, hãy chấm lại bài này.";
        // a paper already marked keeps its marks
        put(p.status === "done" ? p : { ...p, status: "error", error: why.slice(0, 400) });
        return why;
      }
      const taken = new Set(
        now.current.flatMap((x) => (x.id !== pid && x.studentId ? [x.studentId] : [])),
      );
      put({
        ...done,
        code: set ? set.code : done.code,
        studentId: p.studentId ?? guessStudent(done.name, roster, taken),
      });
      return "";
    } catch (e) {
      const p = now.current.find((x) => x.id === pid);
      if (p && p.status !== "done") put({ ...p, status: "error", error: message(e).slice(0, 400) });
      return message(e);
    } finally {
      setMarking((s) => {
        const n = new Set(s);
        n.delete(pid);
        return n;
      });
    }
  };
  const markAll = async () => {
    const list = now.current.filter((p) => p.status !== "done").map((p) => p.id);
    setError("");
    stop.current = false;
    let done = 0;
    let wrong = "";
    let row = 0;
    setBusy(`Đang chấm 0/${list.length}…`);
    await inParallel(list, 2, async (pid) => {
      if (stop.current) return;
      const e = await markOne(pid);
      if (e) wrong = e;
      row = e ? row + 1 : 0;
      // the same trouble again and again (a wrong key, no more requests today): stop asking
      if (row >= 3) stop.current = true;
      setBusy(`Đang chấm ${++done}/${list.length}…`);
    });
    setBusy("");
    if (wrong) setError(wrong);
  };

  // ---- photos
  const adding = useRef(0);
  const addPaper = async (pages: Photo[]): Promise<Paper | null> => {
    const pid = crypto.randomUUID();
    adding.current = Math.max(Date.now(), adding.current + 1);
    const at = adding.current;
    setSaving((n) => n + 1);
    try {
      const slots = await markingPhotoSlots({ data: { id, paper: pid, count: pages.length } });
      await Promise.all(
        slots.map(async (s, i) => {
          for (let t = 0; ; t++) {
            const { error: e } = await supabase.storage
              .from(BUCKET)
              .uploadToSignedUrl(s.path, s.token, pages[i]!.blob, { contentType: "image/jpeg" });
            if (!e) return;
            if (t >= 2)
              throw new Error("Không gửi được ảnh, hãy kiểm tra mạng rồi chụp lại bài này");
            await wait(1000 * (t + 1));
          }
        }),
      );
      const paper = newPaper(
        pid,
        slots.map((s, i) => ({ path: s.path, w: pages[i]!.w, h: pages[i]!.h })),
        at,
      );
      await saveMarkedPaper({ data: { id, paper } });
      slots.forEach((s, i) => blobs.current.set(s.path, Promise.resolve(pages[i]!.blob)));
      setUrls((u) => ({
        ...u,
        ...Object.fromEntries(slots.map((s, i) => [s.path, pages[i]!.url])),
      }));
      now.current = [...now.current, paper].sort((a, b) => a.at - b.at);
      setPapers(now.current);
      return paper;
    } catch (e) {
      setError(message(e));
      return null;
    } finally {
      setSaving((n) => n - 1);
    }
  };
  const addFiles = async (files: File[]) => {
    setError("");
    setBusy("Đang đọc…");
    try {
      const all = await photosFrom(files, setBusy);
      const size = Math.min(12, Math.max(1, each));
      const groups: Photo[][] = [];
      for (let i = 0; i < all.length; i += size) groups.push(all.slice(i, i + size));
      for (const [i, g] of groups.entries()) {
        setBusy(`Đang gửi bài ${i + 1}/${groups.length}…`);
        await addPaper(g);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const turn = async (p: Paper) => {
    setError("");
    setBusy("Đang xoay…");
    try {
      const pages: Photo[] = [];
      for (const x of p.pages) pages.push(await turned(await photo(x.path)));
      // new names, so no old picture is shown from a cache; the old ones go once these are safe
      const made = await addPaper(pages);
      if (!made) return;
      put({ ...made, at: p.at, studentId: p.studentId });
      await removeOne(p, false);
      now.current = [...now.current].sort((x, y) => x.at - y.at);
      setPapers(now.current);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const removeOne = async (p: Paper, keepPhotos: boolean) => {
    now.current = now.current.filter((x) => x.id !== p.id);
    setPapers(now.current);
    await deleteMarkedPaper({ data: { id, paper: p.id, keepPhotos } });
  };
  const join = async (p: Paper) => {
    const i = now.current.findIndex((x) => x.id === p.id);
    const before = now.current[i - 1];
    if (!before || before.pages.length + p.pages.length > 12) return;
    try {
      // the pages are saved in their new place before the old one goes
      const next = newPaper(before.id, [...before.pages, ...p.pages], before.at);
      next.studentId = before.studentId;
      await saveMarkedPaper({ data: { id, paper: next } });
      now.current = now.current.map((x) => (x.id === before.id ? next : x));
      await removeOne(p, true);
    } catch (e) {
      setError(message(e));
    }
  };

  // ---- results
  const nameOf = useMemo(() => new Map(roster.map((s) => [s.id, s.fullName])), [roster]);
  const nameFor = (p: Paper) => (p.studentId && nameOf.get(p.studentId)) || p.name;
  const headFor = (p: Paper) => ({
    name: nameFor(p),
    title: job!.title,
    date: `Ngày ${day.format(p.at)}`,
  });
  const itemsFor = (p: Paper) => sheetFor(job!.sheets, p.code)?.items ?? [];
  const pdfOf = (p: Paper) => paperPdf(p, itemsFor(p), headFor(p), photo);
  const done = papers.filter((p) => p.status === "done");
  const left = papers.length - done.length;
  const twice = new Set(
    papers.flatMap((p, i) =>
      p.studentId && papers.some((q, k) => k !== i && q.studentId === p.studentId)
        ? [p.studentId]
        : [],
    ),
  );

  const save = async () => {
    setError("");
    try {
      const list = [...done].sort((a, b) => compareByGivenName(nameFor(a), nameFor(b)));
      const names = paperFileNames(list.map((p) => nameFor(p) || "Chưa rõ tên"));
      const files: { name: string; bytes: Uint8Array }[] = [];
      for (const [i, p] of list.entries()) {
        setBusy(`Đang tạo file ${i + 1}/${list.length}…`);
        files.push({ name: names[i]!, bytes: await pdfOf(p) });
      }
      if (files.length === 1)
        saveBlob(files[0]!.bytes as BlobPart, files[0]!.name, "application/pdf");
      else
        saveBlob(
          zipPapers(files) as BlobPart,
          `${safeFileName(job!.title)} - da cham.zip`,
          "application/zip",
        );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const giveBack = async (atOnce: boolean) => {
    const list = done.filter((p) => p.studentId);
    setReturning(false);
    setError("");
    try {
      setBusy("Đang tạo bài trả…");
      const { testId, uploads } = await createOfflineTest({
        data: {
          classId: job!.classId!,
          title: job!.title,
          subject: "Toán",
          testDate: isoDay.format(Date.now()),
          // shown to the class only once every file is there
          releaseAt: null,
          papers: list.map((p) => ({
            studentId: p.studentId!,
            pages: p.pages.length,
            score: outOfTen(totalOf(p.results, itemsFor(p))),
          })),
        },
      });
      const sent: { studentId: string; bytes: number }[] = [];
      for (const p of list) {
        setBusy(`Đang gửi bài ${sent.length + 1}/${list.length}…`);
        const blob = new Blob([(await pdfOf(p)) as BlobPart], { type: "application/pdf" });
        const slot = uploads.find((u) => u.studentId === p.studentId)!;
        for (let t = 0; ; t++) {
          const { error: e } = await supabase.storage
            .from("offline-tests")
            .uploadToSignedUrl(slot.path, slot.token, blob, { contentType: "application/pdf" });
          if (!e) break;
          if (t >= 2) throw new Error(`Không gửi được bài của ${nameFor(p)}`);
          await wait(1000 * (t + 1));
        }
        sent.push({ studentId: p.studentId!, bytes: blob.size });
      }
      await markOfflineUploaded({ data: { testId, files: sent } });
      if (atOnce) {
        const { setOfflineRelease } = await import("@/lib/offline/offline.functions");
        await setOfflineRelease({ data: { testId, releaseAt: new Date().toISOString() } });
      }
      setReturned(true);
    } catch (e) {
      setError(
        `${message(e)}. Phần đã gửi nằm ở “Chấm điểm & trả bài”, hãy xóa bài đó trước khi trả lại.`,
      );
    } finally {
      setBusy("");
    }
  };

  if (!job)
    return error ? (
      <p className="error-note" role="alert">
        {error}
      </p>
    ) : (
      <p className="text-muted-foreground">Đang mở…</p>
    );

  const keyProblem = !job.sheets.length
    ? "Chưa có đáp án"
    : job.sheets.map(sheetProblem).find(Boolean) ||
      (job.sheets.length > 1 && job.sheets.some((s) => !s.code.trim())
        ? "Có mã đề chưa ghi mã"
        : "");
  const shown = papers.findIndex((p) => p.id === open);
  const seen = papers[shown];
  const unsure = done.filter((p) => doubts(p) > 0).length;
  const unnamed = done.filter((p) => !p.studentId).length;

  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" disabled={!!busy || saving > 0} onClick={onBack}>
          <ArrowLeft />
          Danh sách
        </Button>
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{job.title}</h2>
        <span className="text-sm text-muted-foreground" role="status">
          {saving > 0 ? "Đang lưu…" : "Đã lưu"}
        </span>
      </div>
      <div className="flex gap-1 rounded-lg bg-muted p-1" role="tablist">
        {(
          [
            ["key", `Đáp án${job.sheets.length > 1 ? ` (${job.sheets.length} mã)` : ""}`],
            ["papers", `Bài làm (${papers.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-card shadow-sm" : "text-muted-foreground"}`}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>
      <AiKeyField ai={ai} />
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {stale && !busy && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          <span className="flex-1">Đáp án đã sửa sau khi chấm.</span>
          <Button
            size="sm"
            variant="outline"
            title="Trắc nghiệm, đúng/sai, trả lời ngắn được so lại với đáp án mới. Điểm tự luận giữ nguyên."
            onClick={() => {
              for (const p of done) put(recheck(p, itemsFor(p)));
              setStale(false);
            }}
          >
            Tính lại điểm phần có đáp án
          </Button>
        </div>
      )}

      {tab === "key" ? (
        <KeyEditor job={job} busy={busy} onRead={readKey} onChange={changeJob} />
      ) : (
        <>
          <section className="grid gap-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={!!busy} onClick={() => setCamera(true)}>
                <Camera />
                Chụp bài
              </Button>
              <Button asChild variant="outline" disabled={!!busy}>
                <label className={busy ? "pointer-events-none opacity-50" : "cursor-pointer"}>
                  <FileUp />
                  Chọn ảnh hoặc PDF
                  <input
                    type="file"
                    multiple
                    accept=".pdf,image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const l = Array.from(e.target.files ?? []);
                      e.target.value = "";
                      if (l.length) void addFiles(l);
                    }}
                  />
                </label>
              </Button>
              <label className="flex items-center gap-2 text-sm">
                mỗi em
                <NumberInput
                  className="h-9 w-16"
                  label="Số trang mỗi em"
                  min={1}
                  max={12}
                  integer
                  value={each}
                  onChange={setEach}
                />
                trang
              </label>
            </div>
            <p className="text-sm text-muted-foreground">
              Có thể chụp bằng điện thoại rồi mở trang này trên máy tính để xem. Khi chấm, ảnh bài
              làm được gửi tới Google Gemini bằng khóa của bạn.
            </p>
            {papers.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                <Button
                  disabled={!!busy || !left || !!keyProblem}
                  title={keyProblem || undefined}
                  onClick={() => void markAll()}
                >
                  <Sparkles />
                  {busy || (left ? `Chấm ${left} bài` : "Đã chấm hết")}
                </Button>
                {marking.size > 0 && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      stop.current = true;
                      setBusy("Đang dừng…");
                    }}
                  >
                    <Square />
                    Dừng
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={!!busy || !done.length}
                  onClick={() => void save()}
                >
                  <Download />
                  Tải PDF
                </Button>
                <Button
                  variant="outline"
                  disabled={!!busy || !done.length || saving > 0}
                  onClick={() => setReturning(true)}
                >
                  <Send />
                  Trả bài
                </Button>
                {keyProblem && (
                  <button
                    type="button"
                    className="text-sm text-destructive underline"
                    onClick={() => setTab("key")}
                  >
                    {keyProblem}
                  </button>
                )}
              </div>
            )}
            {returned && (
              <p className="rounded-md border border-green-300 bg-green-50 p-2 text-sm text-green-900">
                Đã tạo bài trả. Mở{" "}
                <a className="underline" href="/cham-diem-tra-bai">
                  Chấm điểm & trả bài
                </a>{" "}
                để ghi điểm vào sổ hoặc hẹn giờ trả.
              </p>
            )}
          </section>
          {papers.length === 0 ? (
            <p className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
              Chưa có bài nào. Chụp từng bài, hoặc chọn file PDF quét cả lớp.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border bg-card" aria-label="Bài làm">
              {papers.map((p, i) => {
                const t = totalOf(p.results, itemsFor(p));
                const n = doubts(p);
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-2 p-2 text-sm">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      onClick={() => setOpen(p.id)}
                    >
                      <img
                        src={urls[p.pages[0]!.path]}
                        alt=""
                        loading="lazy"
                        className="h-14 w-11 shrink-0 rounded border object-cover"
                      />
                      <span className="min-w-0">
                        <b className="block truncate">{nameFor(p) || `Bài ${i + 1}`}</b>
                        <span className="text-xs text-muted-foreground">
                          {p.pages.length} trang
                          {p.code && ` · mã ${p.code}`}
                          {p.status === "done" && !p.studentId && " · chưa chọn học sinh"}
                          {p.studentId && twice.has(p.studentId) && " · trùng học sinh"}
                          {marking.has(p.id) && " · đang chấm…"}
                        </span>
                        {p.status === "error" && !marking.has(p.id) && (
                          <span className="block text-xs text-destructive">{p.error}</span>
                        )}
                      </span>
                    </button>
                    {n > 0 && (
                      <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-900">
                        {n} chỗ cần xem
                      </span>
                    )}
                    {p.checked && <span className="text-xs text-green-700">đã xem</span>}
                    {p.status === "done" && (
                      <b className="w-12 text-right text-lg text-red-700">{vn(t.got)}</b>
                    )}
                    {p.status !== "done" && (
                      <>
                        {i > 0 && papers[i - 1]!.status !== "done" && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8"
                            title="Gộp vào bài ngay trên (cùng một em)"
                            aria-label="Gộp vào bài trên"
                            disabled={!!busy}
                            onClick={() => void join(p)}
                          >
                            <Merge />
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8"
                          title="Xoay ảnh"
                          aria-label="Xoay ảnh"
                          disabled={!!busy}
                          onClick={() => void turn(p)}
                        >
                          <RotateCw />
                        </Button>
                      </>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      aria-label={`Xóa bài ${i + 1}`}
                      disabled={!!busy}
                      onClick={() => setDropping(p)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {camera && (
        <CameraCapture
          first={papers.length + 1}
          onPaper={(l) => void addPaper(l)}
          onClose={() => setCamera(false)}
        />
      )}
      {seen && (
        <PaperReview
          paper={seen}
          job={job}
          head={headFor(seen)}
          urls={urls}
          roster={roster}
          position={{ at: shown + 1, of: papers.length }}
          busy={marking.has(seen.id)}
          onChange={put}
          onMove={(s) => setOpen(papers[shown + s]?.id ?? seen.id)}
          onAgain={() => {
            setError("");
            stop.current = false;
            void markOne(seen.id).then((e) => e && setError(e));
          }}
          onClose={() => setOpen(null)}
        />
      )}
      <Dialog open={!!dropping} onOpenChange={(o) => !o && setDropping(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>Xóa bài {dropping && nameFor(dropping)}?</DialogTitle>
          <DialogDescription>Ảnh bài làm và phần đã chấm của bài này bị xóa hẳn.</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDropping(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const p = dropping!;
                setDropping(null);
                removeOne(p, false).catch((e) => setError(message(e)));
              }}
            >
              Xóa
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={returning} onOpenChange={setReturning}>
        <DialogContent className="max-w-lg">
          <DialogTitle>Trả bài cho học sinh</DialogTitle>
          <DialogDescription>
            {job.classId
              ? `${done.length - unnamed} bài đã chấm được gửi vào tài khoản từng em, mục “Kết quả học tập”. Sau đó bạn ghi điểm vào sổ ở “Chấm điểm & trả bài”.`
              : "Bài chấm này chưa chọn lớp nên không trả vào tài khoản được. Bạn vẫn tải được file PDF."}
          </DialogDescription>
          <ul className="list-disc pl-5 text-sm text-amber-900">
            {unnamed > 0 && <li>{unnamed} bài chưa chọn học sinh sẽ không được gửi.</li>}
            {unsure > 0 && <li>{unsure} bài còn chỗ AI đọc chưa chắc, nên xem lại trước.</li>}
            {left > 0 && <li>{left} bài chưa chấm.</li>}
            {twice.size > 0 && <li>Có em đang được gán hai bài, hãy sửa trước.</li>}
          </ul>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setReturning(false)}>
              Đóng
            </Button>
            {job.classId && (
              <>
                <Button
                  variant="outline"
                  disabled={twice.size > 0 || done.length === unnamed}
                  onClick={() => void giveBack(false)}
                >
                  Lưu, chưa cho xem
                </Button>
                <Button
                  disabled={twice.size > 0 || done.length === unnamed}
                  onClick={() => void giveBack(true)}
                >
                  Trả ngay
                </Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
