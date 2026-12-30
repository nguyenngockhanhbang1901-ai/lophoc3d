// One class's handwritten papers: the key, the photos, the marking, and handing them back.
import { withKeys } from "@/lib/ai/keys";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  Camera,
  CheckCheck,
  Download,
  FileUp,
  ImagePlus,
  ListChecks,
  Merge,
  RefreshCw,
  SlidersHorizontal,
  RotateCw,
  Send,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { compareByGivenName } from "@/lib/exam/accounts";
import {
  FREE,
  freeGemini,
  PlaceError,
  QuotaError,
  StoppedError,
  type FreeModel,
} from "@/lib/ai/gemini-free";
import { askMarking, SYSTEMS, type MarkingAiInput, type MarkingAiResult } from "@/lib/marking/ai";
import {
  applyReply,
  doubts,
  guessStudent,
  essayKey,
  manyPapers,
  outdated,
  newPaper,
  outOfTen,
  paperBatches,
  parseRubric,
  recheck,
  rubricText,
  sheetFor,
  keyProblem as problemOf,
  SOLVE_ALL,
  splitReply,
  turnPage,
  byHand,
  paperTotal,
  vn,
  type Job,
  type Paper,
  type Sheet,
} from "@/lib/marking/marking";
import {
  askMarkingAi,
  deleteMarkedPaper,
  markingPhotoSlots,
  openTestMarking,
  readMarking,
  saveMarkedPaper,
  saveMarking,
} from "@/lib/marking/marking.functions";
import {
  createOfflineTest,
  markOfflineUploaded,
  offlinePaperReplaced,
  offlineQrRoster,
  replaceOfflinePaper,
  restoreOfflinePaper,
} from "@/lib/offline/offline.functions";
import {
  approveEssays,
  essayStates,
  holdEssays,
  noEssays,
  openEssayMarking,
  startEssays,
  stopEssays,
} from "@/lib/exam/essay.functions";
import type { EssayState } from "@/lib/exam/essay";
import { inParallel } from "@/lib/offline/offline";
import { paperFileNames, safeFileName, saveBlob, zipPapers } from "@/lib/offline/download";
import { AiKeyField } from "@/components/ai/KeyManager";
import { useHomeroomAi } from "../homeroom/AiDraft";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { CameraCapture, MOST_PAGES, type Frame } from "./CameraCapture";
import { EssayTextEditor } from "./EssayTextEditor";
import { KeyEditor } from "./KeyEditor";
import { MistakesDialog } from "./MistakesDialog";
import { PaperReview } from "./PaperReview";
import { MoveDialog, TurnDialog, type Turns } from "./PhotoDialogs";
import { ScoreTable } from "./ScoreTable";
import { paperPdf } from "./paint";
import { base64Of, photosFrom, readSources, turned, type Photo } from "./photos";
import { dongOf, linesOf } from "@/lib/ink/ink";
import { moveInk, saveGradedInk } from "@/lib/ink/ink.functions";

const BUCKET = "hand-marking";
const message = (e: unknown) =>
  e instanceof Error && e.message
    ? // the list of a schema's complaints is for nobody's eyes
      e.message.trimStart().startsWith("[")
      ? "Trong bài có chỗ máy chủ không nhận nên chưa lưu được"
      : e.message
    : "Có lỗi, hãy thử lại";
const day = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A test of "Chấm điểm & trả bài" whose papers are corrected here; the job has the test's id. */
export interface TestPapers {
  /** as on the test, for the heading */
  date: string;
  list: { studentId: string; url: string; score: number | null }[];
  /** only this student's paper, straight away */
  only: string | null;
}

interface Spin {
  /** the photo on the server */
  from: Paper["pages"][0];
  k: number;
  sent?: Promise<Paper["pages"][0]>;
}

export function MarkingRoom({
  id,
  test,
  exam = false,
  onBack,
}: {
  id: string;
  test?: TestPapers;
  /** the written part of the paper exam with this id: approved papers count in the exam */
  exam?: boolean;
  onBack: () => void;
}) {
  const [job, setJob] = useState<Job | null>(null);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [roster, setRoster] = useState<{ id: string; fullName: string }[]>([]);
  const [tab, setTab] = useState<"text" | "key" | "papers">("papers");
  const [essay, setEssay] = useState<Awaited<ReturnType<typeof openEssayMarking>> | null>(null);
  const [said, setSaid] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  /** what Gemini is at, while papers are marked */
  const [doing, setDoing] = useState("");
  const [saving, setSaving] = useState(0);
  /** changes the server has not taken: kept here and sent again, never called saved */
  const failed = useRef(new Map<string, () => Promise<unknown>>());
  const [unsaved, setUnsaved] = useState(0);
  const [camera, setCamera] = useState<{ key: string; adding: boolean } | null>(null);
  /** pages on their way to the server, by frame (a student, or a paper without a class) */
  const [coming, setComing] = useState<Record<string, number>>({});
  /** without a class: papers about to be taken */
  const [fresh, setFresh] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [marking, setMarking] = useState<Set<string>>(new Set());
  const [dropping, setDropping] = useState<Paper | null>(null);
  const [returning, setReturning] = useState(false);
  const [returned, setReturned] = useState(false);
  const [mistakes, setMistakes] = useState(false);
  const [table, setTable] = useState(false);
  const [turning, setTurning] = useState(false);
  const [moving, setMoving] = useState<Paper | null>(null);
  /** asking which papers the AI marks once more */
  const [again, setAgain] = useState(false);
  /** those left when marking once more was stopped */
  const [rest, setRest] = useState<string[]>([]);
  /** the key was changed after papers had been marked */
  const [stale, setStale] = useState(false);
  /** turned photos not on the server yet, by the name they have until then */
  const spins = useRef(new Map<string, Spin>());
  const turnsOn = useRef<Promise<unknown>>(Promise.resolve());
  const settle = useRef<(pid: string) => Promise<Paper | undefined>>(async () => undefined);
  const stop = useRef(false);
  const ai = useHomeroomAi();

  // the newest papers, for work that goes on while the teacher edits; set together with the state,
  // never while drawing: a drawing may be of a moment before
  const now = useRef(papers);
  const jobNow = useRef(job);
  jobNow.current = job;

  useEffect(() => {
    let gone = false;
    const opening = exam
      ? openEssayMarking({ data: { id } })
      : (test ? openTestMarking({ data: { testId: id } }) : Promise.resolve()).then(() => null);
    opening
      .then(async (e) => ({ e, r: await readMarking({ data: { id } }) }))
      .then(async ({ e, r }) => {
        if (gone) return;
        setEssay(e);
        setJob(r.job);
        now.current = r.papers;
        setPapers(r.papers);
        setUrls(r.urls);
        setTab(test || r.job.sheets.length ? "papers" : "key");
        if (e) setRoster(e.students);
        else if (r.job.classId) {
          const c = await offlineQrRoster({ data: { classId: r.job.classId } });
          if (!gone)
            setRoster(
              c.students
                .filter((s) => !test || test.list.some((p) => p.studentId === s.id))
                .map(({ id: sid, fullName }) => ({ id: sid, fullName }))
                .sort((a, b) => compareByGivenName(a.fullName, b.fullName)),
            );
        }
        if (test && !gone) {
          now.current = r.papers;
          await fetchTest.current(test.only ? [test.only] : test.list.map((p) => p.studentId));
          const one = now.current.find((p) => p.studentId === test.only);
          if (one && !gone) setOpen(one.id);
        }
      })
      .catch((e) => !gone && setError(message(e)));
    return () => {
      gone = true;
      stop.current = true;
    };
    // the test's papers are read once, when it is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
                await send();
                failed.current.delete(key);
                return;
              } catch (e) {
                if (i >= 2) throw e;
                await wait(1500 * (i + 1));
              }
          })
          .catch((e) => {
            failed.current.set(key, send);
            setError(message(e));
          })
          .finally(() => {
            setUnsaved(failed.current.size);
            setSaving((n) => n - 1);
          });
        lines.current.set(key, run);
      }, ms),
    );
  }, []);
  useEffect(() => {
    if (!saving && !unsaved) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [saving, unsaved]);
  const sendAgain = useCallback(() => {
    for (const [key, send] of failed.current) later(key, send, 0);
  }, [later]);
  useEffect(() => {
    if (!unsaved || saving) return;
    const t = window.setTimeout(sendAgain, 20_000);
    return () => window.clearTimeout(t);
  }, [unsaved, saving, sendAgain]);

  const put = useCallback(
    (given: Paper, renewed = false) => {
      const p = test ? { ...given, behind: !renewed } : given;
      const was = now.current.find((x) => x.id === p.id);
      now.current = now.current.map((x) => (x.id === p.id ? p : x));
      setPapers(now.current);
      later(
        `p:${p.id}`,
        async () => {
          const last = await settle.current(p.id);
          if (last) await saveMarkedPaper({ data: { id, paper: last } });
        },
        // an approval is not left waiting
        was?.checked !== p.checked ? 0 : 900,
      );
    },
    [id, later, test],
  );
  /** what the web does with the papers asked for, while this device does nothing */
  const [web, setWeb] = useState<EssayState | null>(null);
  const lookAtWeb = useCallback(
    () =>
      essayStates({ data: { ids: [id] } })
        .then((r) => setWeb(r[id] ?? null))
        .catch(() => undefined),
    [id],
  );
  // the web goes on with papers begun here or on another device: what it did meanwhile is fetched
  const idle = exam && !!job && !busy && !saving && !unsaved && !open && !camera && !marking.size;
  useEffect(() => {
    if (!idle) return;
    let gone = false;
    void lookAtWeb();
    const t = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void lookAtWeb();
      readMarking({ data: { id } })
        .then((r) => {
          if (gone) return;
          now.current = r.papers;
          setPapers(r.papers);
          setUrls((u) => ({ ...r.urls, ...u }));
        })
        .catch(() => undefined);
    }, 20_000);
    return () => {
      gone = true;
      window.clearInterval(t);
    };
  }, [idle, id, lookAtWeb]);

  const changeJob = (next: Job) => {
    jobNow.current = next;
    setJob(next);
    if (now.current.some((p) => p.status === "done")) setStale(true);
    later("job", () => saveMarking({ data: { id, job: jobNow.current! } }));
  };

  // ---- AI
  // the free models take turns, and the spare keys: 3.8 Flash alone takes only about 20 a day
  const ask = async (
    q: Omit<MarkingAiInput, "apiKey">,
    avoid: FreeModel[] = [],
  ): Promise<MarkingAiResult> => {
    const main = ai.apiKey.trim();
    if (!main) return { text: "", error: "Hãy nhập API key Gemini trước." };
    const quick = q.model === "quick" && !avoid.length;
    try {
      const r = await freeGemini(main).ask({
        task: q.task === "paper" ? "photo" : q.task === "mistakes" ? "check" : "solve",
        system: SYSTEMS[q.task],
        prompt: q.prompt || "Tài liệu ở các ảnh sau.",
        images: q.images,
        model: quick ? "gemini-3.5-flash-lite" : null,
        patient: !quick,
        // Flash is often overloaded: nobody sits before a waiting screen for minutes
        patientMs: 90_000,
        // the papers of several students, or a whole exam to solve
        timeoutMs: 270_000,
        avoid,
        onStatus: setDoing,
        stopped: () => q.task === "paper" && stop.current,
      });
      return { text: r.text, error: "", by: r.model };
    } catch (e) {
      if (e instanceof StoppedError) return { text: "", error: e.message, stopped: true };
      if (e instanceof QuotaError) return { text: "", error: e.message, spent: true };
      // Google does not serve this place: the server asks
      if (!(e instanceof PlaceError)) return { text: "", error: message(e) };
    } finally {
      setDoing("");
    }
    for (let i = 0; ; i++) {
      const r = await withKeys(main, async (apiKey) => {
        const data = { ...q, apiKey };
        const first = await askMarkingAi({ data }).catch((): MarkingAiResult => ({
          text: "",
          error: "Không gửi được yêu cầu, hãy kiểm tra mạng.",
        }));
        return first.locationBlocked ? askMarking(data) : first;
      });
      if (!r.busy || i >= 3 || stop.current) return r;
      await wait(15_000 * (i + 1));
    }
  };
  const readKey = async (files: File[], text: string, solve: boolean) => {
    setError("");
    stop.current = false;
    setBusy("Đang đọc file…");
    try {
      const src = await readSources(files, setBusy);
      setBusy(solve ? "AI đang giải từng câu, có thể mất vài phút…" : "AI đang đọc đáp án…");
      const r = await ask({
        task: "rubric",
        model: job!.model,
        prompt: [solve && SOLVE_ALL, src.text, text.trim()]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 110_000),
        images: await Promise.all(src.photos.map((p) => base64Of(p.blob))),
      });
      if (r.error) throw new Error(r.error);
      const sheets = parseRubric(r.text);
      if (!sheets.length)
        throw new Error("AI chưa đọc được đáp án. Hãy thử lại hoặc gửi file rõ hơn.");
      // only a suggestion until the teacher confirms it
      changeJob({ ...jobNow.current!, sheets, confirmed: false });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const blobs = useRef(new Map<string, Promise<Blob>>());
  const sentSpin = (pid: string, path: string) => {
    const spin = spins.current.get(path)!;
    // a few at a time: a whole class may be turned at once
    spin.sent ??= turnsOn.current = turnsOn.current.then(async () => {
      if (!now.current.some((p) => p.pages.some((x) => x.path === path))) return spin.from;
      const real = (await send(pid, [await turned(await photo(spin.from.path), spin.k)]))[0]!;
      // the lines read on the photo go to the turned one, their boxes turned with it
      await moveInk({
        data: {
          from: spin.from.path,
          to: real.path,
          quarters: spin.k,
          w: spin.from.w || 1,
          h: spin.from.h || 1,
        },
      }).catch(() => undefined);
      return real;
    }) as Promise<Paper["pages"][0]>;
    const sent = spin.sent;
    turnsOn.current = sent.catch(() => undefined);
    // once more when it is asked for again
    sent.catch(() => delete spin.sent);
    return sent;
  };
  const photo = (path: string): Promise<Blob> => {
    const spin = spins.current.get(path);
    if (spin)
      return photo(spin.from.path)
        .then((b) => turned(b, spin.k))
        .then((r) => r.blob);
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
  /** while this device marks, the web leaves the same keys and papers alone */
  const heldAt = useRef(0);
  const hold = () => {
    if (Date.now() - heldAt.current < 25_000) return;
    heldAt.current = Date.now();
    void holdEssays().catch(() => undefined);
  };
  const during = async (pids: string[], work: () => Promise<string>) => {
    setMarking((s) => new Set([...s, ...pids]));
    hold();
    const holding = window.setInterval(hold, 30_000);
    try {
      return await work();
    } finally {
      window.clearInterval(holding);
      setMarking((s) => new Set([...s].filter((x) => !pids.includes(x))));
    }
  };
  const imagesOf = async (p: Paper) => {
    const images = [];
    for (const x of p.pages) images.push(await base64Of(await photo(x.path)));
    return images;
  };
  /** a code the teacher chose wins over the one read */
  const chosen = (p: Paper) =>
    p.code && p.status !== "new" ? sheetFor(jobNow.current!.sheets, p.code) : null;
  /** What the AI said about a paper goes on it; false when it cannot be read. */
  const take = (pid: string, set: Sheet | null, text: string, by: string | undefined): boolean => {
    const p = now.current.find((x) => x.id === pid);
    if (!p) return true;
    const done = applyReply(p, set ? [set] : jobNow.current!.sheets, text);
    if (!done) return false;
    // a paper already marked keeps its marks
    if (p.status === "done" && done.status !== "done") return true;
    const taken = new Set(
      now.current.flatMap((x) => (x.id !== pid && x.studentId ? [x.studentId] : [])),
    );
    put({
      ...done,
      code: set ? set.code : done.code,
      studentId: p.studentId ?? guessStudent(done.name, roster, taken),
      by,
      keyed: essayKey(set ?? sheetFor(jobNow.current!.sheets, done.code), jobNow.current!.wishes),
    });
    // the lines read in the same request: training data for the teacher's own reading model (a page
    // turned since it was sent is left out, its places no longer fit)
    const lines = linesOf(dongOf(text), p.pages.length);
    const items = [...lines].flatMap(([n, l]) => {
      const page = p.pages[n]!;
      return spins.current.has(page.path)
        ? []
        : [
            {
              path: page.path,
              title:
                `${jobNow.current!.title}${done.name ? ` · ${done.name}` : ""} · Trang ${n + 1}`.slice(
                  0,
                  200,
                ),
              lines: l,
            },
          ];
    });
    if (items.length)
      void saveGradedInk({ data: { items, by: (by ?? "gemini").slice(0, 40) } }).catch(
        () => undefined,
      );
    return true;
  };
  const markOne = (pid: string): Promise<string> =>
    during([pid], async () => {
      const start = now.current.find((p) => p.id === pid);
      if (!start) return "";
      let why: string;
      try {
        const j = jobNow.current!;
        const set = chosen(start);
        const q = {
          task: "paper",
          model: j.model,
          prompt: rubricText(set ? [set] : j.sheets, j.wishes, j.praise !== false),
          images: await imagesOf(start),
        } as const;
        let r = await ask(q);
        if (!r.error && take(pid, set, r.text, r.by)) return "";
        // an answer that cannot be read: once more, from another model
        if (!r.error) r = await ask(q, r.by ? [r.by as FreeModel] : []);
        if (!r.error && take(pid, set, r.text, r.by)) return "";
        if (r.stopped) return "";
        if (r.spent) {
          // nothing is wrong with this paper, it waits for its turn
          stop.current = true;
          return r.error;
        }
        why = r.error || "AI trả lời không đúng dạng, hãy chấm lại bài này.";
      } catch (e) {
        why = message(e);
      }
      const p = now.current.find((x) => x.id === pid);
      // a paper already marked keeps its marks
      if (p && p.status !== "done") put({ ...p, status: "error", error: why.slice(0, 400) });
      return why;
    });
  /** Papers of several students in one request; those it did not mark are given back. */
  const markSome = async (list: Paper[]): Promise<{ left: string[]; why: string }> => {
    const pids = list.map((p) => p.id);
    let left = pids;
    const why = await during(pids, async () => {
      try {
        const j = jobNow.current!;
        const sets = list.map(chosen);
        const papers = list.map((p, i) => ({ pages: p.pages, code: sets[i]?.code ?? "" }));
        const r = await ask({
          task: "paper",
          model: j.model,
          prompt: `${rubricText(j.sheets, j.wishes, j.praise !== false)}\n\n${manyPapers(papers)}`,
          images: (await Promise.all(list.map(imagesOf))).flat(),
        });
        if (r.spent || r.stopped) {
          stop.current = true;
          return r.spent ? r.error : "";
        }
        if (!r.error) {
          const parts = splitReply(papers, j.sheets, r.text);
          left = pids.filter((pid, i) => !parts[i] || !take(pid, sets[i]!, parts[i]!, r.by));
        }
      } catch {
        // a photo that does not open: one by one it shows whose
      }
      return "";
    });
    return { left, why };
  };
  /** of an exam, what the teacher marked by hand and approved is left alone */
  const unmarked = (p: Paper) => p.status !== "done" && !(exam && p.checked);
  /** The teacher stops the marking: here, and what the web was to go on with. */
  const halt = async () => {
    stop.current = true;
    if (!exam) return;
    try {
      await stopEssays({ data: { id } });
      await lookAtWeb();
    } catch (e) {
      setError(message(e));
    }
  };
  /** Those not marked yet, or the marked ones given here once more. */
  const markAll = async (once?: Paper[]) => {
    const list = once ?? now.current.filter(unmarked);
    const open = new Set(list.map((p) => p.id));
    setError("");
    stop.current = false;
    if (exam && !once) {
      // written down first: should this device be switched off, the web goes on with these
      setBusy("Đang bắt đầu…");
      try {
        await startEssays({ data: { id, papers: [...open] } });
      } catch (e) {
        setBusy("");
        return setError(message(e));
      }
    }
    let done = 0;
    let wrong = "";
    let row = 0;
    const tell = () => setBusy(`Đang chấm ${done}/${list.length}…`);
    tell();
    await inParallel(paperBatches(list), 2, async (some) => {
      if (stop.current) return;
      let left = some.map((p) => p.id);
      if (some.length > 1) {
        const r = await markSome(some);
        if (r.why) wrong = r.why;
        left = r.left;
        done += some.length - left.length;
        some.forEach((p) => !r.left.includes(p.id) && open.delete(p.id));
        if (left.length < some.length) row = 0;
        tell();
      }
      for (const pid of left) {
        if (stop.current) return;
        const e = await markOne(pid);
        if (e) wrong = e;
        else if (!stop.current) open.delete(pid);
        row = e ? row + 1 : 0;
        // the same trouble again and again (a wrong key, no network): stop asking
        if (row >= 3) stop.current = true;
        done++;
        tell();
      }
    });
    setBusy("");
    if (once) {
      setRest([...open]);
      if (!open.size) setStale(false);
      if (open.size)
        setError(
          `${wrong || "Đã dừng."} Còn ${open.size} bài chưa chấm lại, các bài này giữ điểm cũ.`,
        );
      else setSaid(`Đã chấm lại ${list.length} bài. Hãy xem lại trước khi dùng điểm.`);
      return;
    }
    const n = now.current.filter(unmarked).length;
    if (wrong)
      setError(
        n
          ? `${wrong} Còn ${n} bài chưa chấm, các bài đã chấm vẫn giữ nguyên.${exam ? " Web sẽ thử chấm tiếp các bài này, không cần mở máy." : ""}`
          : wrong,
      );
  };

  // ---- photos
  const adding = useRef(0);
  const send = async (pid: string, pages: Photo[]): Promise<Paper["pages"]> => {
    const slots = await markingPhotoSlots({ data: { id, paper: pid, count: pages.length } });
    await Promise.all(
      slots.map(async (s, i) => {
        for (let t = 0; ; t++) {
          const { error: e } = await supabase.storage
            .from(BUCKET)
            .uploadToSignedUrl(s.path, s.token, pages[i]!.blob, { contentType: "image/jpeg" });
          if (!e) return;
          if (t >= 2) throw new Error("Không gửi được ảnh, hãy kiểm tra mạng rồi chụp lại bài này");
          await wait(1000 * (t + 1));
        }
      }),
    );
    slots.forEach((s, i) => blobs.current.set(s.path, Promise.resolve(pages[i]!.blob)));
    setUrls((u) => ({
      ...u,
      ...Object.fromEntries(slots.map((s, i) => [s.path, pages[i]!.url])),
    }));
    return slots.map((s, i) => ({ path: s.path, w: pages[i]!.w, h: pages[i]!.h }));
  };
  const keep = (list: Paper[]) => {
    now.current = [...list].sort((a, b) => a.at - b.at);
    setPapers(now.current);
  };
  const addPaper = async (
    pages: Photo[],
    studentId: string | null = null,
    pid: string = crypto.randomUUID(),
    more: Partial<Paper> = {},
  ) => {
    adding.current = Math.max(Date.now(), adding.current + 1);
    const paper = { ...newPaper(pid, [], adding.current), studentId, ...more };
    paper.pages = await send(pid, pages);
    await saveMarkedPaper({ data: { id, paper } });
    keep([...now.current, paper]);
  };
  /** The test's papers as pictures to write on; those opened before keep what was written. */
  const fetchTest = useRef(async (_ids: string[]) => {});
  fetchTest.current = async (ids) => {
    const want = test!.list.filter((t) => ids.includes(t.studentId));
    let n = 0;
    try {
      await inParallel(want, 2, async (t) => {
        if (stop.current) return;
        setBusy(want.length > 1 ? `Đang mở bài ${++n}/${want.length}…` : "Đang mở bài…");
        const had = now.current.find((p) => p.studentId === t.studentId);
        if (had) {
          // the mark was changed in the list since: that is the newest word
          const known = had.sent !== undefined ? had.sent : (had.base ?? null);
          if (known !== t.score && !had.behind) {
            const next = { ...had, sent: t.score };
            if (t.score === null) delete next.own;
            else next.own = t.score;
            await saveMarkedPaper({ data: { id, paper: next } });
            keep(now.current.map((p) => (p.id === had.id ? next : p)));
          }
          return;
        }
        const r = await fetch(t.url);
        if (!r.ok) throw new Error("Không tải được bài, hãy mở lại trang");
        const file = new File([await r.blob()], "bai.pdf", { type: "application/pdf" });
        const pages = await photosFrom([file], () => undefined, MOST_PAGES + 1);
        if (pages.length > MOST_PAGES)
          throw new Error(`Có bài dài quá ${MOST_PAGES} trang, không mở để chấm được`);
        await addPaper(pages, t.studentId, undefined, {
          scan: true,
          ...(t.score === null ? {} : { base: t.score }),
        });
      });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };

  /** Other pages for a paper: whatever was marked on the old ones no longer holds. */
  const setPages = (p: Paper, pages: Paper["pages"]) =>
    put({
      ...newPaper(p.id, pages, p.at),
      studentId: p.studentId,
      // a page more or less: the pen's strokes on the others stay where they are
      ink: p.ink?.filter((s) => pages[s.page]?.path === p.pages[s.page]?.path),
    });

  const inClass = useMemo(() => new Set(roster.map((s) => s.id)), [roster]);
  const paperOf = (key: string) =>
    now.current.find((p) => (inClass.has(key) ? p.studentId === key : p.id === key));
  // one frame's pages go up one after another, so a second page always finds the first
  const line = useRef(new Map<string, Promise<unknown>>());
  const queue = (key: string, pages: number, task: () => Promise<void>) => {
    const count = (n: number) => setComing((c) => ({ ...c, [key]: (c[key] ?? 0) + n }));
    count(pages);
    setSaving((n) => n + 1);
    const run = (line.current.get(key) ?? Promise.resolve())
      .then(task)
      .catch((e) => setError(message(e)))
      .finally(() => {
        count(-pages);
        setSaving((n) => n - 1);
      });
    line.current.set(key, run);
    return run;
  };
  const addTo = (key: string, photos: Photo[]) => {
    if (fresh.includes(key)) setFresh((l) => [...l, crypto.randomUUID()]);
    return queue(key, photos.length, async () => {
      const p = paperOf(key);
      if (!p)
        return addPaper(photos, inClass.has(key) ? key : null, inClass.has(key) ? undefined : key);
      if (p.pages.length + photos.length > MOST_PAGES)
        throw new Error(`Mỗi bài nhiều nhất ${MOST_PAGES} trang`);
      const more = await send(p.id, photos);
      const last = paperOf(key) ?? p;
      setPages(last, [...last.pages, ...more]);
    });
  };
  const undo = (key: string) =>
    void queue(key, 0, async () => {
      const p = paperOf(key);
      if (!p) return;
      if (p.pages.length > 1) setPages(p, p.pages.slice(0, -1));
      else await removeOne(p, false);
    });
  const openCamera = (key?: string, more = false) => {
    if (key) return setCamera({ key, adding: more });
    if (roster.length) {
      const first = roster.find((s) => !papers.some((p) => p.studentId === s.id));
      return setCamera({ key: (first ?? roster[0]!).id, adding: false });
    }
    const two = [crypto.randomUUID(), crypto.randomUUID()];
    setFresh(two);
    setCamera({ key: two[0]!, adding: false });
  };
  const chooseFor = async (key: string, files: File[]) => {
    setError("");
    try {
      await addTo(key, await photosFrom(files, () => undefined, MOST_PAGES));
    } catch (e) {
      setError(message(e));
    }
  };
  const addFiles = async (files: File[]) => {
    setError("");
    setBusy("Đang đọc…");
    try {
      const all = await photosFrom(files, setBusy);
      for (const [i, one] of all.entries()) {
        setBusy(`Đang gửi bài ${i + 1}/${all.length}…`);
        await addPaper([one]);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  /** Photos turned by quarters; marks and strokes turn with them, so nothing is marked anew. */
  /** Photos turned by quarters, shown at once; the turned files are made and sent behind that. */
  const turn = (turns: Turns) => {
    setError("");
    for (const [path, k] of Object.entries(turns)) {
      if (!(k % 4)) continue;
      const p = now.current.find((x) => x.pages.some((y) => y.path === path));
      if (!p) continue;
      const n = p.pages.findIndex((x) => x.path === path);
      const old = p.pages[n]!;
      const had = spins.current.get(path);
      const spin: Spin = { from: had?.from ?? old, k: ((had?.k ?? 0) + k) % 4 };
      // round and back again: the photo as it was
      const next = spin.k
        ? {
            path: `xoay-${crypto.randomUUID()}`,
            ...(k % 2 ? { w: old.h, h: old.w } : { w: old.w, h: old.h }),
          }
        : spin.from;
      if (spin.k) {
        spins.current.set(next.path, spin);
        setUrls((u) => ({ ...u, [next.path]: u[spin.from.path] ?? "" }));
      }
      put(turnPage(p, n, k, next));
    }
  };
  /** The paper with every turned photo in its place on the server. */
  const settled = async (pid: string): Promise<Paper | undefined> => {
    for (;;) {
      const p = now.current.find((x) => x.id === pid);
      const page = p?.pages.find((x) => spins.current.has(x.path));
      if (!p || !page) return p;
      const real = await sentSpin(pid, page.path);
      now.current = now.current.map((x) =>
        x.id === pid ? { ...x, pages: x.pages.map((y) => (y.path === page.path ? real : y)) } : x,
      );
      setPapers(now.current);
    }
  };
  settle.current = settled;
  /** The paper belongs to another student; whose place it takes gets the place it had. */
  const moveTo = async (p: Paper, studentId: string | null) => {
    setError("");
    setBusy("Đang chuyển bài…");
    try {
      const other = studentId
        ? now.current.find((x) => x.id !== p.id && x.studentId === studentId)
        : undefined;
      const last = (await settled(p.id)) ?? p;
      const there = other && (await settled(other.id));
      // one after the other: an approved paper also moves its points in the exam
      for (const next of [
        { ...last, studentId },
        ...(there ? [{ ...there, studentId: last.studentId }] : []),
      ]) {
        await saveMarkedPaper({ data: { id, paper: next } });
        keep(now.current.map((x) => (x.id === next.id ? { ...x, studentId: next.studentId } : x)));
      }
      const to = roster.find((s) => s.id === studentId)?.fullName;
      if (to)
        setSaid(
          `Đã chuyển bài về ${to}${there ? (last.studentId ? `, bài cũ của em này sang ${nameFor(last)}` : ", bài cũ của em này xuống mục Chưa biết của ai") : ""}.`,
        );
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
    const loose = now.current.filter((x) => !x.studentId);
    const before = loose[loose.findIndex((x) => x.id === p.id) - 1];
    if (!before || before.pages.length + p.pages.length > MOST_PAGES) return;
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
    date: `Ngày ${test ? test.date : day.format(p.at)}`,
  });
  const itemsFor = (p: Paper) => sheetFor(job!.sheets, p.code)?.items ?? [];
  const pdfOf = (p: Paper) => paperPdf(p, itemsFor(p), headFor(p), photo);
  const done = papers.filter((p) => p.status === "done");
  const left = papers.filter(unmarked).length;
  /** marked by written solutions that have been changed since */
  const old = done.filter((p) => outdated(p, job!));
  /** read clearly, waiting for the teacher's yes */
  const ready = exam ? done.filter((p) => !p.checked && p.studentId && !doubts(p)) : [];
  const webAtIt = exam && !!web?.going && !marking.size && !busy;
  const toApprove = exam ? done.filter((p) => !p.checked).length : 0;
  const approveAll = async () => {
    if (
      !window.confirm(
        `Duyệt ${ready.length} bài AI đọc rõ? Điểm tự luận của các em này được cộng vào điểm bài thi.`,
      )
    )
      return;
    setError("");
    setBusy(`Đang duyệt ${ready.length} bài…`);
    try {
      const list = ready.map((p) => p.id);
      for (let i = 0; i < list.length; i += 8) {
        const some = list.slice(i, i + 8);
        await approveEssays({ data: { id, papers: some } });
        now.current = now.current.map((p) => (some.includes(p.id) ? { ...p, checked: true } : p));
        setPapers(now.current);
        setBusy(`Đang duyệt ${Math.min(list.length, i + 8)}/${list.length} bài…`);
      }
      setSaid(`Đã duyệt ${list.length} bài, điểm đã cộng vào bài thi.`);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const nothingIn = async (names: string[]) => {
    if (
      !window.confirm(
        `${names.length} em chưa có ảnh bài tự luận: ${names.join(", ")}. Tính 0 điểm tự luận cho các em này?`,
      )
    )
      return;
    setError("");
    setBusy("Đang lưu…");
    try {
      const r = await noEssays({ data: { id } });
      setSaid(
        `Đã tính 0 điểm tự luận cho ${r.students} em. Có bài sau thì chụp và duyệt, điểm được tính lại.`,
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  const behind = test
    ? papers.filter((p) => p.behind && p.studentId && (byHand(p) || p.results.length > 0))
    : [];
  const twice = new Set(
    papers.flatMap((p, i) =>
      p.studentId && papers.some((q, k) => k !== i && q.studentId === p.studentId)
        ? [p.studentId]
        : [],
    ),
  );

  /** The student's copy and mark become what stands here now. */
  const renew = async (p: Paper) => {
    const who = { testId: id, studentId: p.studentId! };
    const score = outOfTen(paperTotal(p, itemsFor(p)));
    const blob = new Blob([(await pdfOf(p)) as BlobPart], { type: "application/pdf" });
    const slot = await replaceOfflinePaper({ data: who });
    for (let t = 0; ; t++) {
      const { error: e } = await supabase.storage
        .from("offline-tests")
        .uploadToSignedUrl(slot.path, slot.token, blob, { contentType: "application/pdf" });
      if (!e) break;
      if (t >= 2) throw new Error(`Không gửi được bài của ${nameFor(p)}`);
      await wait(1000 * (t + 1));
    }
    await offlinePaperReplaced({ data: { ...who, score, bytes: blob.size } });
    // written on again meanwhile: the copy is behind once more
    const last = now.current.find((x) => x.id === p.id) ?? p;
    const same = (["ink", "marks", "results", "own", "comment"] as const).every(
      (k) => last[k] === p[k],
    );
    put({ ...last, sent: score }, same);
    await saveMarkedPaper({ data: { id, paper: (await settled(p.id))! } });
  };
  const renewAll = async () => {
    setError("");
    const list = behind;
    try {
      for (const [i, p] of list.entries()) {
        setBusy(`Đang cập nhật bài ${i + 1}/${list.length}…`);
        await renew(p);
      }
      setReturned(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  /** Back to the paper as it was first sent. */
  const restore = async (p: Paper) => {
    setError("");
    setBusy("Đang khôi phục…");
    try {
      if (p.sent !== undefined)
        await restoreOfflinePaper({
          data: { testId: id, studentId: p.studentId!, score: p.base ?? null },
        });
      const clean = { ...newPaper(p.id, p.pages, p.at), studentId: p.studentId, scan: true };
      put(p.base === undefined ? clean : { ...clean, base: p.base }, true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };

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
            score: outOfTen(paperTotal(p, itemsFor(p))),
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

  const keyProblem = job ? problemOf(job) : "";
  if (!job || (test?.only && !papers.some((p) => p.studentId === test.only)))
    return error ? (
      <p className="error-note" role="alert">
        {error}
      </p>
    ) : (
      <p className="text-muted-foreground">{busy || "Đang mở…"}</p>
    );

  const keyTotal = job.sheets[0] ? job.sheets[0].items.reduce((s, i) => s + i.max, 0) : null;
  const shown = papers.findIndex((p) => p.id === open);
  const seen = papers[shown];
  const unsure = done.filter((p) => doubts(p) > 0).length;
  const unnamed = done.filter((p) => !p.studentId).length;

  const loose = papers.filter((p) => !p.studentId || !inClass.has(p.studentId));
  const frames: Frame[] = roster.length
    ? roster.map((s) => ({
        key: s.id,
        name: s.fullName,
        pages:
          papers.filter((p) => p.studentId === s.id).reduce((n, p) => n + p.pages.length, 0) +
          (coming[s.id] ?? 0),
      }))
    : [...papers.map((p) => p.id), ...fresh.filter((k) => !papers.some((p) => p.id === k))].map(
        (key, i) => ({
          key,
          name: `Bài ${i + 1}`,
          pages: (papers.find((p) => p.id === key)?.pages.length ?? 0) + (coming[key] ?? 0),
        }),
      );
  const without = frames.filter((f) => !f.pages).length;
  /** more pages for a frame: taken now, or pictures already on this device */
  const more = (key: string, name: string, some: boolean) => (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={!!busy}
        aria-label={`${some ? "Chụp thêm trang" : "Chụp bài"} ${name}`}
        onClick={() => openCamera(key, some)}
      >
        <Camera />
        {some ? "Thêm trang" : "Chụp"}
      </Button>
      <Button asChild size="icon" variant="ghost" className="size-8" title="Chọn ảnh có sẵn">
        <label className={busy ? "pointer-events-none opacity-50" : "cursor-pointer"}>
          <ImagePlus />
          <input
            type="file"
            multiple
            accept=".pdf,image/*"
            className="sr-only"
            aria-label={`Chọn ảnh cho ${name}`}
            onChange={(e) => {
              const l = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (l.length) void chooseFor(key, l);
            }}
          />
        </label>
      </Button>
    </>
  );
  const row = (p: Paper, i: number) => {
    const t = paperTotal(p, itemsFor(p));
    const n = doubts(p);
    const name = nameFor(p) || `Bài ${i + 1}`;
    const key = p.studentId && inClass.has(p.studentId) ? p.studentId : p.id;
    // the name on the paper is somebody else's in this class
    const other = p.studentId && p.name ? guessStudent(p.name, roster) : null;
    return (
      <li key={p.id} className="flex flex-wrap items-center gap-2 p-2 text-sm">
        <button
          type="button"
          className="flex min-w-0 flex-1 basis-full items-center gap-3 text-left sm:basis-0"
          onClick={() => setOpen(p.id)}
        >
          <span className="flex shrink-0 gap-1">
            {p.pages.slice(0, 3).map((x) => (
              <img
                key={x.path}
                src={urls[x.path]}
                style={{ transform: `rotate(${(spins.current.get(x.path)?.k ?? 0) * 90}deg)` }}
                alt=""
                loading="lazy"
                className="h-14 w-11 rounded border object-cover"
              />
            ))}
          </span>
          <span className="min-w-0">
            <b className="block truncate">{name}</b>
            <span className="text-xs text-muted-foreground">
              {p.pages.length} trang
              {(coming[key] ?? 0) > 0 && ", đang gửi thêm…"}
              {p.code && ` · mã ${p.code}`}
              {p.status === "done" && !p.studentId && " · chưa chọn học sinh"}
              {p.studentId && twice.has(p.studentId) && " · em này có hai bài"}
              {test &&
                p.behind &&
                (byHand(p) || p.results.length > 0) &&
                " · chưa cập nhật bài trả"}
              {test && p.sent !== undefined && !p.behind && " · đã sửa"}
              {!test && p.status !== "done" && byHand(p) && " · có nét bút của bạn"}
              {marking.has(p.id) && " · đang chấm…"}
            </span>
            {other && other !== p.studentId && (
              <span className="block text-xs text-amber-800">
                Trên giấy ghi: {p.name}, hãy kiểm tra. Nhầm chỗ thì bấm Đổi chỗ.
              </span>
            )}
            {p.status === "done" &&
              !p.checked &&
              job.model === "careful" &&
              p.by &&
              FREE[p.by as FreeModel]?.strong === false && (
                <span className="block text-xs text-amber-800">
                  Bản {FREE[p.by as FreeModel].name} chấm vì bản tốt hơn đã hết lượt, nên xem kĩ
                </span>
              )}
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
        {p.checked ? (
          <span className="text-xs text-green-700">{exam ? "đã duyệt" : "đã xem"}</span>
        ) : (
          exam && p.status === "done" && <span className="text-xs text-amber-800">chờ duyệt</span>
        )}
        {!test && roster.length > 0 && (
          <Button
            size="sm"
            variant={other && other !== p.studentId ? "default" : "ghost"}
            className="h-8"
            title="Bài để nhầm học sinh: chuyển về đúng em"
            aria-label={`Đổi chỗ bài ${name}`}
            disabled={!!busy || saving > 0}
            onClick={() => setMoving(p)}
          >
            <ArrowLeftRight />
            Đổi chỗ
          </Button>
        )}
        {p.status === "done" ? (
          <>
            {/* a page that was forgotten: the paper is marked again with it */}
            {!test && !p.checked && more(key, name, true)}
            <b className="w-12 text-right text-lg text-red-700">{vn(t.got)}</b>
          </>
        ) : (
          <>
            {test ? (
              <b className="w-12 text-right text-lg text-red-700">
                {p.base === undefined && !byHand(p) ? "–" : vn(t.got)}
              </b>
            ) : (
              more(key, name, true)
            )}
            {!p.studentId && loose.indexOf(p) > 0 && (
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
          </>
        )}
        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          title="Xoay ảnh"
          aria-label={`Xoay ảnh bài ${name}`}
          disabled={!!busy}
          onClick={() => turn(Object.fromEntries(p.pages.map((x) => [x.path, 1])))}
        >
          <RotateCw />
        </Button>
        {test ? (
          (p.sent !== undefined || byHand(p) || p.results.length > 0) && (
            <Button
              size="sm"
              variant="ghost"
              disabled={!!busy}
              title="Bỏ mọi thứ đã sửa, trả lại bài và điểm như lúc gửi lên"
              onClick={() => {
                if (window.confirm(`Bỏ phần đã sửa của ${name}, lấy lại bài gốc?`)) void restore(p);
              }}
            >
              Lấy lại bài gốc
            </Button>
          )
        ) : (
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label={`Xóa bài ${name}`}
            disabled={!!busy}
            onClick={() => setDropping(p)}
          >
            <Trash2 />
          </Button>
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={!!busy || saving > 0}
          onClick={() => {
            if (
              !unsaved ||
              window.confirm("Còn thay đổi chưa lưu được, rời trang là mất. Vẫn rời trang?")
            )
              onBack();
          }}
        >
          <ArrowLeft />
          {exam ? "Bài đã giao" : "Danh sách"}
        </Button>
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{job.title}</h2>
        <span className="text-sm text-muted-foreground" role="status">
          {saving > 0 ? (
            "Đang lưu…"
          ) : unsaved ? (
            <Button size="sm" variant="destructive" onClick={sendAgain}>
              Chưa lưu được {unsaved} thay đổi, bấm để lưu lại
            </Button>
          ) : (
            "Đã lưu"
          )}
        </span>
      </div>
      <div className="flex gap-1 rounded-lg bg-muted p-1" role="tablist">
        {(
          [
            ...(exam ? [["text", "Đề in kèm"] as const] : []),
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
      <AiKeyField />
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {(stale || old.length > 0) && !busy && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          <span className="min-w-48 flex-1">
            Đáp án đã sửa sau khi chấm. Sửa lời giải, thang điểm tự luận thì cần AI chấm lại.
            {keyProblem && ` ${keyProblem}, xong phần này mới chấm lại được.`}
          </span>
          <Button
            size="sm"
            disabled={!done.length || !!keyProblem}
            title={keyProblem || undefined}
            onClick={() => setAgain(true)}
          >
            <RefreshCw />
            AI chấm lại…
          </Button>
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
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              for (const p of old)
                put({ ...p, keyed: essayKey(sheetFor(job.sheets, p.code), job.wishes) }, !p.behind);
              setStale(false);
            }}
          >
            Giữ điểm hiện tại
          </Button>
        </div>
      )}

      {said && (
        <p
          className="rounded-md border border-green-300 bg-green-50 p-2 text-sm text-green-900"
          role="status"
        >
          {said}
        </p>
      )}
      {essay && !keyProblem && keyTotal !== null && Math.abs(keyTotal - essay.points) > 0.001 && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          Đáp án cộng được {vn(keyTotal)} điểm, phần tự luận của bài thi là {vn(essay.points)} điểm:
          điểm được quy về {vn(essay.points)}.
        </p>
      )}

      {tab === "text" && essay ? (
        <EssayTextEditor
          id={id}
          owner={essay.owner}
          text={essay.text}
          points={essay.points}
          busy={busy}
          onSaved={(text) => setEssay({ ...essay, text })}
          onKey={(words) => {
            setTab("key");
            void readKey([], words, true);
          }}
        />
      ) : tab === "key" ? (
        <KeyEditor job={job} busy={busy} onRead={readKey} onChange={changeJob} />
      ) : (
        <>
          <section className="grid gap-3 rounded-lg border bg-card p-4">
            {test && (
              <p className="text-sm text-muted-foreground">
                Bấm vào bài để sửa điểm, viết hoặc che dấu cũ. Xong một bài là bài trả cho em đó và
                điểm được cập nhật ngay. Muốn AI chấm thì vào thẻ Đáp án trước.
              </p>
            )}
            {essay && (
              <p className="text-sm text-muted-foreground">
                Chụp phần tự luận của từng em, xem ảnh đã đúng chiều chưa, rồi bấm Bắt đầu chấm. Bấm
                rồi thì AI mới chấm; tắt máy giữa chừng web vẫn chấm tiếp. Bài AI chấm chỉ là gợi ý:
                thầy cô duyệt rồi điểm mới cộng vào bài thi.
              </p>
            )}
            {!test && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button disabled={!!busy} onClick={() => openCamera()}>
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
                </div>
                <p className="text-sm text-muted-foreground">
                  Bấm vào bài để viết, chấm bằng bút lúc nào cũng được, trước hoặc sau khi AI chấm.
                  Mỗi em 1 trang; em viết nhiều hơn thì bấm Thêm trang ở tên em đó.
                  {roster.length > 0 &&
                    " Nút Chọn ảnh hoặc PDF nhận cả xấp bài, web đọc tên trên giấy để xếp vào đúng em."}{" "}
                  Khi chấm, ảnh được gửi tới Google Gemini bằng khóa của bạn.
                </p>
              </>
            )}
            {papers.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                <Button
                  disabled={!!busy || !left || !!keyProblem || (exam && (saving > 0 || webAtIt))}
                  title={keyProblem || undefined}
                  onClick={() => void markAll()}
                >
                  <Sparkles />
                  {busy ||
                    (!left
                      ? "Đã chấm hết"
                      : exam
                        ? webAtIt
                          ? "Web đang chấm…"
                          : `Bắt đầu chấm ${left} bài`
                        : `Chấm ${left} bài`)}
                </Button>
                {(marking.size > 0 || webAtIt) && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      if (marking.size) setBusy("Đang dừng…");
                      void halt();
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
                <Button variant="outline" disabled={!!busy} onClick={() => setTurning(true)}>
                  <RotateCw />
                  Xoay ảnh
                </Button>
                {done.length > 0 && (
                  <Button
                    variant="outline"
                    disabled={!!busy || !!keyProblem}
                    title={keyProblem || undefined}
                    onClick={() => setAgain(true)}
                  >
                    <RefreshCw />
                    AI chấm lại
                  </Button>
                )}
                {done.some((p) => p.results.length > 0) && (
                  <Button variant="outline" disabled={!!busy} onClick={() => setTable(true)}>
                    <SlidersHorizontal />
                    Điều chỉnh điểm
                  </Button>
                )}
                {done.some((p) => p.results.length > 0) && (
                  <Button variant="outline" disabled={!!busy} onClick={() => setMistakes(true)}>
                    <ListChecks />
                    Lỗi của lớp
                  </Button>
                )}
                {exam && (
                  <Button
                    variant="outline"
                    disabled={!!busy || saving > 0 || !ready.length}
                    title="Chỉ các bài không có chỗ nào AI đọc không chắc. Bài còn lại hãy mở ra xem."
                    onClick={() => void approveAll()}
                  >
                    <CheckCheck />
                    {ready.length
                      ? `Duyệt ${ready.length} bài đọc rõ`
                      : toApprove
                        ? `${toApprove} bài cần mở ra xem`
                        : "Không có bài chờ duyệt"}
                  </Button>
                )}
                {exam ? null : test ? (
                  <Button
                    variant="outline"
                    disabled={!!busy || !behind.length}
                    onClick={() => void renewAll()}
                  >
                    <Send />
                    {behind.length ? `Cập nhật ${behind.length} bài trả` : "Bài trả đã mới nhất"}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    disabled={!!busy || !done.length || saving > 0}
                    onClick={() => setReturning(true)}
                  >
                    <Send />
                    Trả bài
                  </Button>
                )}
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
            {exam && left > 0 && !busy && !marking.size && (
              <p className="text-sm text-amber-800" role="status">
                {webAtIt || web?.text.startsWith("Đã chấm")
                  ? `${web!.text}. Không cần mở trang này.`
                  : "Trước khi bấm Bắt đầu chấm: xem ảnh đã đúng chiều chưa, ảnh nằm ngang hoặc ngược thì bấm Xoay ảnh. Ảnh thêm hoặc xoay sau khi bấm thì bấm lại để chấm."}
              </p>
            )}
            {marking.size > 0 && doing && (
              <p className="text-sm text-muted-foreground" role="status">
                {doing}
              </p>
            )}
            {returned && !test && (
              <p className="rounded-md border border-green-300 bg-green-50 p-2 text-sm text-green-900">
                Đã tạo bài trả. Mở{" "}
                <a className="underline" href="/cham-diem-tra-bai">
                  Chấm điểm & trả bài
                </a>{" "}
                để ghi điểm vào sổ hoặc hẹn giờ trả.
              </p>
            )}
          </section>
          {!roster.length && !papers.length && (
            <p className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
              Chưa có bài nào. Bấm Chụp bài, hoặc chọn file PDF quét cả lớp.
            </p>
          )}
          {loose.length > 0 && (
            <section className="grid gap-1">
              {roster.length > 0 && (
                <h3 className="text-sm font-semibold">Chưa biết của ai ({loose.length})</h3>
              )}
              <ul className="divide-y rounded-lg border bg-card" aria-label="Bài làm">
                {loose.map((p) => row(p, papers.indexOf(p)))}
              </ul>
            </section>
          )}
          {roster.length > 0 && (
            <section className="grid gap-1">
              <h3 className="text-sm font-semibold">
                Cả lớp: {roster.length - without} em có bài
                {without > 0 && `, ${without} em chưa có`}
                {essay && without > 0 && Date.parse(essay.closesAt) < Date.now() && (
                  <button
                    type="button"
                    className="ml-2 font-normal text-primary underline"
                    disabled={!!busy || saving > 0}
                    onClick={() =>
                      void nothingIn(frames.filter((f) => !f.pages).map((f) => f.name))
                    }
                  >
                    Không nộp tự luận: tính 0 điểm
                  </button>
                )}
              </h3>
              <ul className="divide-y rounded-lg border bg-card" aria-label="Bài theo tên">
                {roster.map((s) => {
                  const own = papers.filter((p) => p.studentId === s.id);
                  if (test && !own.length) return null;
                  if (own.length) return own.map((p) => row(p, papers.indexOf(p)));
                  return (
                    <li key={s.id} className="flex items-center gap-2 p-2 text-sm">
                      <span className="grid h-14 w-11 shrink-0 place-items-center rounded border border-dashed text-muted-foreground">
                        –
                      </span>
                      <span className="min-w-0 flex-1 pl-1">
                        <b className="block truncate">{s.fullName}</b>
                        <span className="text-xs text-muted-foreground">
                          {(coming[s.id] ?? 0) > 0 ? "đang gửi…" : "chưa có bài"}
                        </span>
                      </span>
                      {more(s.id, s.fullName, false)}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {camera && (
        <CameraCapture
          frames={frames}
          start={camera}
          onShot={(key, p) => void addTo(key, [p])}
          onUndo={undo}
          onClose={() => setCamera(null)}
        />
      )}
      {seen && (
        <PaperReview
          paper={seen}
          latest={() => now.current.find((p) => p.id === seen.id) ?? seen}
          job={job}
          head={headFor(seen)}
          urls={urls}
          spun={(path) => spins.current.get(path)?.k ?? 0}
          roster={roster}
          position={{ at: shown + 1, of: papers.length }}
          busy={marking.has(seen.id)}
          {...(exam ? { finish: "Duyệt" } : {})}
          onChange={(p) => put(p)}
          onStudent={(s) =>
            test
              ? put({ ...(now.current.find((p) => p.id === seen.id) ?? seen), studentId: s })
              : void moveTo(seen, s)
          }
          onTurn={(n, k) => turn({ [seen.pages[n]!.path]: k })}
          turning={!!busy}
          problem={
            unsaved ? `Chưa lưu được ${unsaved} thay đổi, web đang tự gửi lại. ${error}` : error
          }
          exam={exam}
          onMove={(s) => setOpen(papers[shown + s]?.id ?? seen.id)}
          onAgain={() => {
            setError("");
            stop.current = false;
            void markOne(seen.id).then((e) => e && setError(e));
          }}
          onFinish={
            test
              ? (p) => {
                  const one = !!test.only;
                  if (one) setOpen(null);
                  setBusy("Đang cập nhật bài trả…");
                  renew(p)
                    .then(() => one && onBack())
                    .catch((e) => setError(message(e)))
                    .finally(() => setBusy(""));
                  return one;
                }
              : undefined
          }
          onClose={() => {
            setOpen(null);
            if (test?.only && !seen.behind) onBack();
          }}
        />
      )}
      {again && (
        <AgainDialog
          exam={exam}
          choices={[
            { label: `Tất cả ${done.length} bài đã chấm`, list: done },
            {
              label: `Chỉ ${done.filter((p) => !p.checked).length} bài chưa duyệt${exam ? "" : " (chưa bấm Xong)"}`,
              list: done.filter((p) => !p.checked),
              always: true,
            },
            {
              label: `Tiếp tục ${rest.length} bài còn lại của lần trước`,
              list: done.filter((p) => rest.includes(p.id)),
            },
            { label: `Chỉ ${old.length} bài chấm theo lời giải cũ`, list: old },
          ]}
          onStart={(list) => {
            setAgain(false);
            setSaid("");
            setTab("papers");
            void markAll(list);
          }}
          onClose={() => setAgain(false)}
        />
      )}
      {turning && (
        <TurnDialog
          papers={papers}
          urls={urls}
          spun={(path) => spins.current.get(path)?.k ?? 0}
          nameOf={nameFor}
          onSave={(t) => {
            setTurning(false);
            turn(t);
          }}
          onClose={() => setTurning(false)}
        />
      )}
      {moving && (
        <MoveDialog
          paper={moving}
          name={nameOf.get(moving.studentId ?? "") ?? "Chưa biết của ai"}
          url={urls[moving.pages[0]!.path]}
          roster={roster}
          holds={new Set(papers.flatMap((p) => (p.studentId ? [p.studentId] : [])))}
          guess={guessStudent(moving.name, roster)}
          onMove={(s) => {
            const p = moving;
            setMoving(null);
            void moveTo(p, s);
          }}
          onClose={() => setMoving(null)}
        />
      )}
      {table && (
        <ScoreTable
          job={job}
          papers={
            roster.length
              ? [...done].sort(
                  (a, b) =>
                    roster.findIndex((s) => s.id === a.studentId) -
                    roster.findIndex((s) => s.id === b.studentId),
                )
              : done
          }
          nameOf={nameFor}
          exam={exam}
          onChange={(p) => put(p)}
          onClose={() => setTable(false)}
        />
      )}
      {mistakes && (
        <MistakesDialog
          jobId={id}
          job={job}
          papers={papers}
          nameOf={(pid) => {
            const i = papers.findIndex((p) => p.id === pid);
            return (papers[i] && nameFor(papers[i])) || `Bài ${i + 1}`;
          }}
          photo={photo}
          ask={ask}
          hasKey={!!ai.apiKey.trim()}
          onClose={() => setMistakes(false)}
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

/** Which marked papers go to the AI once more, and what that does to them. */
function AgainDialog({
  choices,
  exam,
  onStart,
  onClose,
}: {
  choices: { label: string; list: Paper[]; always?: boolean }[];
  exam: boolean;
  onStart: (list: Paper[]) => void;
  onClose: () => void;
}) {
  const all = choices[0]!.list.length;
  // a part that is everything again needs no line of its own
  const shown = choices.filter(
    (c, i) => !i || c.always || (c.list.length > 0 && c.list.length < all),
  );
  const [at, setAt] = useState(0);
  const { list } = shown[at] ?? shown[0]!;
  const seen = list.filter((p) => p.checked).length;
  const own = list.filter((p) => p.own !== undefined).length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>AI chấm lại theo đáp án hiện tại</DialogTitle>
        <DialogDescription>
          Điểm, nhận xét và dấu từng câu được chấm mới, thay cho phần đang có, kể cả chỗ thầy cô đã
          sửa. Nét bút viết trên bài giữ nguyên.
        </DialogDescription>
        <div className="grid gap-2 text-sm" role="radiogroup" aria-label="Chấm lại bài nào">
          {shown.map((c, i) => (
            <label key={c.label} className="flex items-center gap-2 rounded-md border p-2">
              <input
                type="radio"
                name="again"
                disabled={!c.list.length}
                checked={i === at}
                onChange={() => setAt(i)}
              />
              {c.label}
            </label>
          ))}
        </div>
        {(seen > 0 || own > 0) && (
          <ul className="list-disc rounded-md border border-amber-300 bg-amber-50 p-2 pl-6 text-sm text-amber-900">
            {seen > 0 && (
              <li>
                {exam
                  ? `${seen} bài đã duyệt phải duyệt lại, trong lúc đó điểm tự luận chưa tính vào bài thi.`
                  : `${seen} bài thầy cô đã xem sẽ cần xem lại.`}
              </li>
            )}
            {own > 0 && <li>{own} bài có điểm tự ghi vẫn giữ điểm tự ghi đó.</li>}
          </ul>
        )}
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-sm text-muted-foreground">
            Khoảng {paperBatches(list).length} lượt Gemini
          </span>
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button onClick={() => onStart(list)}>Chấm lại {list.length} bài</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
