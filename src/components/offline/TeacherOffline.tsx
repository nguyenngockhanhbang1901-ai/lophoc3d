// "Chấm điểm & trả bài": a paper test marked in class and scanned to one PDF. The PDF is read in
// the browser (pdf-pages.ts): papers are split by the students' QR labels (or, without labels,
// by spotting each paper's printed first page), the mark the teacher typed on each paper is
// read, every student gets only their own pages, and the marks go to a gradebook column through
// the same dialog as "Vào điểm hàng loạt".
import { withKeys } from "@/lib/ai/keys";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useServerFn } from "@tanstack/react-start";
import QRCode from "qrcode";
import {
  ArrowLeft,
  BookCheck,
  Download,
  Eraser,
  Eye,
  FileUp,
  PenLine,
  Printer,
  QrCode,
  Send,
  Sparkles,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { deviceClasses } from "@/lib/exam/devices.functions";
import {
  createOfflineTest,
  removeOfflineFiles,
  deleteOfflineTest,
  listOfflineTests,
  markOfflineUploaded,
  offlineQrRoster,
  offlineTestDetail,
  setOfflineRelease,
  setOfflineScore,
} from "@/lib/offline/offline.functions";
import type {
  OfflineTestDetail,
  OfflineTestSummary,
  QrStudent,
} from "@/lib/offline/offline.server";
import {
  assignPapers,
  groupPages,
  inParallel,
  firstPagesFromMarks,
  guessFirstPages,
  typedMark,
  type PageGroup,
} from "@/lib/offline/offline";
import type { PageInfo } from "@/lib/offline/pdf-pages";
import { getAppeals } from "@/lib/appeals/appeals.functions";
import type { TestAppeals } from "@/lib/appeals/appeals.server";
import { formatScore, parseScore } from "@/lib/gradebook/scores";
import { bookData, listBooks, type BookData } from "@/lib/gradebook/gradebook.functions";
import { BulkEntryDialog } from "@/components/gradebook/BulkEntryDialog";
import { AiKeyField } from "@/components/ai/KeyManager";
import { useHomeroomAi } from "@/components/homeroom/AiDraft";
import { readHandwrittenMarks } from "@/lib/offline/handwriting.functions";
import {
  batches,
  handwrittenMark,
  requestHandwriting,
  type HandwritingResult,
} from "@/lib/offline/handwriting";

const MarkingRoom = lazy(() =>
  import("@/components/marking/MarkingRoom").then((m) => ({ default: m.MarkingRoom })),
);
const TeacherAppeals = lazy(() =>
  import("@/components/appeals/TeacherAppeals").then((m) => ({ default: m.TeacherAppeals })),
);
const BUCKET = "offline-tests";

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

const DATE = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const TIME = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const dateText = (iso: string) => DATE.format(new Date(`${iso}T00:00:00`));
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function releaseText(at: string | null): string {
  if (!at) return "Chưa trả bài";
  return new Date(at) <= new Date() ? "Đã trả bài" : `Hẹn trả ${TIME.format(new Date(at))}`;
}

type View = { kind: "list" } | { kind: "new" } | { kind: "detail"; id: string } | { kind: "qr" };

export function TeacherOffline() {
  const loadList = useServerFn(listOfflineTests);
  const loadClasses = useServerFn(deviceClasses);
  const [view, setView] = useState<View>(() => {
    const id = new URLSearchParams(window.location.search).get("bai");
    return id && /^[0-9a-f-]{36}$/.test(id) ? { kind: "detail", id } : { kind: "list" };
  });
  const [list, setList] = useState<OfflineTestSummary[] | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      setList(await loadList());
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }, [loadList]);
  useEffect(() => {
    void refresh();
    loadClasses()
      .then(setClasses)
      .catch(() => setClasses([]));
  }, [refresh, loadClasses]);

  if (view.kind === "new")
    return (
      <NewOfflineTest
        classes={classes}
        onCancel={() => setView({ kind: "list" })}
        onSaved={(id) => {
          void refresh();
          setView({ kind: "detail", id });
        }}
      />
    );
  if (view.kind === "detail")
    return (
      <OfflineDetail
        id={view.id}
        onBack={() => {
          void refresh();
          setView({ kind: "list" });
        }}
      />
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto max-w-2xl text-sm text-muted-foreground">
          Gửi file PDF bài kiểm tra trên giấy của cả lớp (đã chấm: gõ điểm vào bài, hoặc viết tay để
          AI đọc): web tách bài từng em, đọc điểm, ghi vào sổ điểm và trả đúng bài cho từng học
          sinh.
        </p>
        <Button variant="outline" onClick={() => setView({ kind: "qr" })}>
          <QrCode /> In mã QR học sinh
        </Button>
        <Button onClick={() => setView({ kind: "new" })} disabled={!classes.length}>
          <FileUp /> Chấm điểm & trả bài mới
        </Button>
      </div>
      {error && <p className="error-note">{error}</p>}
      {!list ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : !list.length ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Chưa có bài kiểm tra nào. Bấm “Chấm điểm & trả bài mới” để gửi file PDF đầu tiên.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="p-2">Bài kiểm tra</th>
                <th className="p-2">Lớp</th>
                <th className="p-2">Ngày</th>
                <th className="p-2">Số bài</th>
                <th className="p-2">Trả bài</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr
                  key={t.id}
                  className="cursor-pointer border-t hover:bg-muted/40"
                  onClick={() => setView({ kind: "detail", id: t.id })}
                >
                  <td className="p-2 font-medium">
                    {t.title}
                    {t.subject && (
                      <span className="ml-1 text-xs text-muted-foreground">· {t.subject}</span>
                    )}
                    {t.appeals > 0 && (
                      <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                        {t.appeals} em phúc khảo
                      </span>
                    )}
                  </td>
                  <td className="p-2">{t.className}</td>
                  <td className="p-2">{dateText(t.testDate)}</td>
                  <td className="p-2">{t.papers}</td>
                  <td className="p-2">{releaseText(t.releasedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view.kind === "qr" && (
        <QrLabels classes={classes} onClose={() => setView({ kind: "list" })} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// QR labels: one per student, to stick (or print) at the top of the first page of the paper.

function QrLabels({
  classes,
  onClose,
}: {
  classes: { id: string; name: string }[];
  onClose: () => void;
}) {
  const load = useServerFn(offlineQrRoster);
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const [roster, setRoster] = useState<{ className: string; students: QrStudent[] } | null>(null);
  const [svgs, setSvgs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  useEffect(() => {
    if (!classId) return;
    setRoster(null);
    load({ data: { classId } })
      .then(async (r) => {
        const out: Record<string, string> = {};
        for (const s of r.students)
          out[s.id] = await QRCode.toString(s.qr, {
            type: "svg",
            margin: 0,
            errorCorrectionLevel: "M",
          });
        setSvgs(out);
        setRoster(r);
      })
      .catch((e) => setError(message(e)));
  }, [load, classId]);
  const pages: QrStudent[][] = [];
  for (let i = 0; i < (roster?.students.length ?? 0); i += 24)
    pages.push(roster!.students.slice(i, i + 24));
  return createPortal(
    <div className="paper-print-root fixed inset-0 z-[60] overflow-auto bg-neutral-100">
      <div className="paper-print-toolbar sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-white p-3 shadow-sm">
        <b className="mr-2">In mã QR học sinh</b>
        <select
          className="entry-select"
          aria-label="Lớp"
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <Button onClick={() => window.print()} disabled={!roster}>
          <Printer /> In / Lưu PDF
        </Button>
        <span className="text-xs text-muted-foreground">
          Mỗi em một mã, dùng được cho mọi bài kiểm tra. Dán (hoặc in) ở đầu trang 1 bài làm.
        </span>
        <Button variant="outline" className="ml-auto" onClick={onClose}>
          <X /> Đóng
        </Button>
      </div>
      {error && <p className="error-note m-4">{error}</p>}
      {!roster ? (
        <p className="p-6 text-muted-foreground">Đang tạo mã…</p>
      ) : (
        <div className="paper-pages py-4">
          {pages.map((page, k) => (
            <div key={k} className="paper-sheet qr-label-sheet">
              {page.map((s) => (
                <div key={s.id} className="qr-label">
                  <span
                    className="qr-label-code"
                    // the QR is our own SVG made by the qrcode library
                    dangerouslySetInnerHTML={{ __html: svgs[s.id] ?? "" }}
                  />
                  <span className="qr-label-text">
                    <b>{s.fullName}</b>
                    <span>Lớp {roster.className}</span>
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------------------------
// A new test: read the PDF, check the split and the marks, save and send.

interface Paper {
  group: PageGroup;
  studentId: string | null;
  text: string;
  /** the mark was read from what the teacher typed on the paper */
  read: boolean;
  /** the mark was read by AI from the teacher's handwriting (to be checked) */
  ai: boolean;
  /** the teacher picked this paper's student by hand: kept when the absent list changes */
  manual: boolean;
}

function papersFrom(
  pages: PageInfo[],
  firsts: boolean[],
  roster: string[],
  absent: ReadonlySet<string>,
  keep?: Paper[],
  hand?: readonly (number | null)[],
): Paper[] {
  const groups = groupPages(firsts);
  // Without QR codes papers go to the class list in order, skipping the students marked absent
  // (so papers move up to the next student); with QR codes the code decides and absence is moot.
  const anyQr = pages.some((p) => p.studentId);
  const owners = assignPapers(
    groups,
    groups.map((g) => pages[g.start]?.studentId ?? null),
    anyQr ? roster : roster.filter((id) => !absent.has(id)),
  );
  return groups.map((g, i) => {
    const old = keep?.find((p) => p.group.start === g.start);
    const pp = pages.slice(g.start, g.start + g.count);
    const m = typedMark(
      pp.flatMap((p) => p.added),
      pp.flatMap((p) => p.printed),
    );
    const h = m.score === null && hand ? handwrittenMark(hand, g.start, g.count) : null;
    const score = m.score ?? h;
    return {
      group: g,
      studentId: old?.manual ? old.studentId : (owners[i] ?? null),
      text: old?.text ?? (score === null ? "" : formatScore(score)),
      read: old?.read ?? m.score !== null,
      ai: old?.ai ?? h !== null,
      manual: old?.manual ?? false,
    };
  });
}

function NewOfflineTest({
  classes,
  onCancel,
  onSaved,
}: {
  classes: { id: string; name: string }[];
  onCancel: () => void;
  onSaved: (testId: string) => void;
}) {
  const loadRoster = useServerFn(offlineQrRoster);
  const create = useServerFn(createOfflineTest);
  const markUploaded = useServerFn(markOfflineUploaded);
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("Toán");
  const [testDate, setTestDate] = useState(todayIso);
  const [file, setFile] = useState<File | null>(null);
  const [roster, setRoster] = useState<QrStudent[]>([]);
  const bytes = useRef<Uint8Array | null>(null);
  const [pages, setPages] = useState<PageInfo[] | null>(null);
  const [firsts, setFirsts] = useState<boolean[]>([]);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [release, setRelease] = useState(true);
  const [keepCopy, setKeepCopy] = useState(true);
  const [zoom, setZoom] = useState<{ index: number; url: string | null } | null>(null);
  // handwritten marks read by AI (one slot per page), see handwriting.ts
  const ai = useHomeroomAi();
  const relayMarks = useServerFn(readHandwrittenMarks);
  const [hand, setHand] = useState<(number | null)[] | null>(null);
  const [handNote, setHandNote] = useState("");

  // the roster belongs to the class it was loaded for: a slow answer for a class chosen earlier
  // must never replace the list of the class now chosen (11A1's names shown for 11A3)
  const [rosterClass, setRosterClass] = useState("");
  // students who did not take the test: their place in the class list is skipped
  const [absent, setAbsent] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!classId) return;
    let current = true;
    setRoster([]);
    setRosterClass("");
    setAbsent(new Set());
    loadRoster({ data: { classId } })
      .then((r) => {
        if (!current) return;
        setRoster(r.students);
        setRosterClass(classId);
      })
      .catch((e) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [loadRoster, classId]);
  const rosterReady = rosterClass === classId && roster.length > 0;

  const rosterIds = useMemo(() => roster.map((s) => s.id), [roster]);
  const nameOf = useMemo(() => new Map(roster.map((s) => [s.id, s.fullName])), [roster]);
  const withQr = pages?.some((p) => p.studentId) ?? false;

  async function read() {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      bytes.current = buf;
      const { readPdfPages } = await import("@/lib/offline/pdf-pages");
      const got = await readPdfPages(buf, (d, t) => setProgress(`Đang đọc trang ${d}/${t}…`));
      const anyQr = got.some((p) => p.studentId);
      const f = anyQr
        ? got.map((p) => !!p.studentId)
        : (firstPagesFromMarks(got.map((p) => typedMark(p.added, p.printed).score !== null)) ??
          guessFirstPages(got.map((p) => p.top)));
      if (anyQr && !f[0]) f[0] = true;
      setPages(got);
      setFirsts(f);
      setPapers(papersFrom(got, f, rosterIds, absent));
      setProgress("");
    } catch (e) {
      setError(`Không đọc được file PDF: ${message(e)}`);
      setProgress("");
    } finally {
      setBusy(false);
    }
  }

  function toggleFirst(i: number) {
    if (!pages || i === 0) return;
    const f = firsts.map((v, k) => (k === i ? !v : v));
    setFirsts(f);
    setPapers((old) => papersFrom(pages, f, rosterIds, absent, old, hand ?? undefined));
  }

  // Read the red handwritten mark at the top of every page with Gemini (teacher's own key). With
  // no QR codes, pages that carry a mark start a paper, as for typed marks.
  async function readHandwriting() {
    if (!pages) return;
    const key = ai.apiKey.trim();
    if (!key) return setError("Hãy nhập API key Gemini trước.");
    setBusy(true);
    setError("");
    setHandNote("");
    const marks: (number | null)[] = pages.map(() => null);
    let failed = "";
    try {
      const pictures = pages.filter((p) => p.mark).map((p) => ({ id: p.index, data: p.mark }));
      let done = 0;
      for (const group of batches(pictures)) {
        setProgress(`Đang đọc điểm viết tay: ${done}/${pictures.length} trang…`);
        const r = await withKeys(key, async (apiKey) => {
          const first = await relayMarks({ data: { apiKey, images: group } }).catch(
            (): HandwritingResult => ({ marks: {}, error: "Không gửi được yêu cầu. Hãy thử lại." }),
          );
          return first.locationBlocked ? requestHandwriting(apiKey, group) : first;
        });
        for (const g of group) marks[g.id] = r.marks[g.id] ?? null;
        if (r.error) {
          failed = r.error;
          break;
        }
        done += group.length;
      }
      const typed = pages.map((p) => typedMark(p.added, p.printed).score !== null);
      const f = withQr
        ? firsts
        : (firstPagesFromMarks(pages.map((_, i) => typed[i]! || marks[i] !== null)) ?? firsts);
      setHand(marks);
      setFirsts(f);
      setPapers((old) =>
        papersFrom(
          pages,
          f,
          rosterIds,
          absent,
          old.filter((p) => p.text !== "" && !p.ai),
          marks,
        ),
      );
      const found = marks.filter((m) => m !== null).length;
      setHandNote(
        `AI đọc được điểm viết tay ở ${found}/${pages.length} trang. Ô viền tím là điểm do AI đọc: hãy soát lại trước khi lưu.`,
      );
      if (failed) setError(failed);
    } finally {
      setProgress("");
      setBusy(false);
    }
  }

  async function openZoom(index: number) {
    if (!bytes.current) return;
    setZoom({ index, url: null });
    const { pagePicture } = await import("@/lib/offline/pdf-pages");
    const url = await pagePicture(bytes.current, index).catch(() => null);
    setZoom((z) => (z && z.index === index ? { index, url } : z));
  }

  const parsed = papers.map((p) => parseScore(p.text));
  const owners = papers.map((p) => p.studentId);
  const dup = new Set(owners.filter((id, i) => id && owners.indexOf(id) !== i));
  const unassigned = papers.filter((p) => !p.studentId).length;
  const badScores = parsed.filter((v) => v === "invalid").length;
  const noScore = parsed.filter((v) => v === null).length;
  const missing = roster.filter((s) => !owners.includes(s.id) && (withQr || !absent.has(s.id)));
  const absentCount = withQr ? 0 : absent.size;

  function toggleAbsent(id: string) {
    if (!pages) return;
    const next = new Set(absent);
    if (!next.delete(id)) next.add(id);
    setAbsent(next);
    setPapers((old) => papersFrom(pages, firsts, rosterIds, next, old, hand ?? undefined));
  }

  async function save() {
    if (!pages || !bytes.current) return;
    if (!title.trim()) return setError("Hãy đặt tên bài kiểm tra.");
    if (unassigned) return setError(`Còn ${unassigned} bài chưa chọn học sinh.`);
    if (dup.size) return setError("Có học sinh được gán hai bài, hãy sửa trước khi lưu.");
    if (badScores) return setError(`Có ${badScores} điểm không hợp lệ (0–10).`);
    setBusy(true);
    setError("");
    try {
      setProgress("Đang lưu…");
      const { testId, uploads } = await create({
        data: {
          classId,
          title: title.trim(),
          subject: subject.trim(),
          testDate,
          releaseAt: release ? new Date().toISOString() : null,
          papers: papers.map((p, i) => ({
            studentId: p.studentId!,
            pages: p.group.count,
            score: typeof parsed[i] === "number" ? (parsed[i] as number) : null,
          })),
        },
      });
      setProgress("Đang mở file…");
      const { openSplitter } = await import("@/lib/offline/pdf-pages");
      const cut = await openSplitter(bytes.current);
      const { supabase } = await import("@/integrations/supabase/client");
      const done: { studentId: string; bytes: number }[] = [];
      const copies: Uint8Array[] = [];
      let sent = 0;
      // Cutting a paper is work for this tab, sending it is waiting for the network: a few papers
      // at a time lets one go up while the next is cut (a class used to go up one by one).
      await inParallel(papers, 4, async (p, i) => {
        const data = await cut(p.group);
        if (keepCopy) copies[i] = data;
        const slot = uploads.find((u) => u.studentId === p.studentId)!;
        const blob = new Blob([data as BlobPart], { type: "application/pdf" });
        let failed = true;
        for (let attempt = 0; attempt < 3 && failed; attempt++) {
          if (attempt) await new Promise((r) => setTimeout(r, 800 * attempt));
          const { error: upErr } = await supabase.storage
            .from(BUCKET)
            .uploadToSignedUrl(slot.path, slot.token, blob, { contentType: "application/pdf" });
          failed = !!upErr;
        }
        if (failed) throw new Error(`Không gửi được bài của ${nameOf.get(p.studentId!) ?? ""}`);
        done.push({ studentId: p.studentId!, bytes: blob.size });
        setProgress(`Đang gửi bài ${++sent}/${papers.length}…`);
      });
      await markUploaded({ data: { testId, files: done } });
      if (keepCopy) {
        // the pieces are already in this browser: a copy for the teacher costs the server nothing
        setProgress("Đang tạo file bản sao…");
        const { paperFileNames, safeFileName, saveBlob, zipPapers } =
          await import("@/lib/offline/download");
        const names = paperFileNames(papers.map((p) => nameOf.get(p.studentId!) ?? ""));
        const zip = zipPapers(names.map((name, i) => ({ name, bytes: copies[i]! })));
        saveBlob(zip as BlobPart, `${safeFileName(title)}.zip`, "application/zip");
      }
      setProgress("");
      onSaved(testId);
    } catch (e) {
      setError(message(e));
      setProgress("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          <ArrowLeft /> Danh sách
        </Button>
        <h2 className="text-lg font-semibold">Chấm điểm & trả bài mới</h2>
      </div>
      <section className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Lớp</span>
          <select
            className="h-9 rounded-md border bg-background px-2"
            value={classId}
            disabled={!!pages}
            onChange={(e) => setClassId(e.target.value)}
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Tên bài kiểm tra</span>
          <Input
            value={title}
            maxLength={200}
            placeholder="Kiểm tra 15 phút lần 2"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Môn</span>
          <Input value={subject} maxLength={100} onChange={(e) => setSubject(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Ngày kiểm tra</span>
          <Input type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
          {/* a big, plain "choose the PDF" area: the browser's own file box is easy to miss on a phone */}
          <label
            className={`flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed px-4 py-3 text-sm transition-colors sm:w-auto sm:min-w-80 ${
              file
                ? "border-emerald-400 bg-emerald-50"
                : "border-blue-300 bg-blue-50/60 hover:bg-blue-50"
            } ${busy ? "pointer-events-none opacity-60" : ""}`}
          >
            <FileUp className={`size-6 shrink-0 ${file ? "text-emerald-600" : "text-blue-600"}`} />
            <span className="min-w-0">
              <b className="block">{file ? file.name : "Bấm để chọn file PDF bài làm cả lớp"}</b>
              <span className="text-xs text-muted-foreground">
                {file
                  ? `${file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`} · bấm để chọn file khác`
                  : "File scan tất cả bài của lớp (.pdf)"}
              </span>
            </span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              aria-label="File PDF bài làm cả lớp"
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setPages(null);
                setPapers([]);
                setHand(null);
                setHandNote("");
              }}
              className="sr-only"
            />
          </label>
          <Button onClick={() => void read()} disabled={!file || busy || !rosterReady}>
            <FileUp /> Đọc file
          </Button>
          {progress && <span className="text-sm text-muted-foreground">{progress}</span>}
        </div>
      </section>

      {error && <p className="error-note">{error}</p>}

      {pages && (
        <>
          <section className="space-y-2">
            <h3 className="font-semibold">1. Tách bài</h3>
            <p className="text-sm text-muted-foreground">
              {withQr
                ? "Bài được tách theo mã QR dán ở trang đầu: trang có mã là trang đầu của em đó, các trang sau thuộc em đó cho tới mã kế tiếp."
                : "File không có mã QR: trang có điểm thầy/cô gõ là trang đầu của một bài (nếu không có điểm gõ, web đoán theo phần in sẵn ở đầu trang); bài được gán theo thứ tự danh sách lớp. Chạm vào một trang để đánh dấu / bỏ đánh dấu trang đầu."}
            </p>
            <div
              className={`rounded-md border p-2 text-sm ${
                papers.length === roster.length - absentCount && !unassigned && !dup.size
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-amber-300 bg-amber-50 text-amber-900"
              }`}
            >
              {pages.length} trang → {papers.length} bài · lớp có {roster.length} em
              {absentCount > 0 && ` (vắng ${absentCount})`}
              {unassigned > 0 && ` · ${unassigned} bài chưa có tên`}
              {dup.size > 0 && ` · ${dup.size} em bị gán hai bài`}
              {missing.length > 0 &&
                ` · chưa có bài: ${missing
                  .slice(0, 8)
                  .map((s) => s.fullName)
                  .join(", ")}${missing.length > 8 ? "…" : ""}`}
            </div>
            {!withQr && (
              <details className="rounded-md border p-2 text-sm" open={absent.size > 0}>
                <summary className="cursor-pointer font-medium">
                  Học sinh vắng{absent.size > 0 ? ` (${absent.size})` : ""}: tích em không có bài
                </summary>
                <p className="my-1 text-xs text-muted-foreground">
                  Bài được gán theo thứ tự danh sách lớp. Em nào vắng thì tích vào, các bài sau sẽ
                  tự nhảy sang em kế tiếp.
                </p>
                <div className="grid gap-x-3 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                  {roster.map((s, k) => (
                    <label key={s.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={absent.has(s.id)}
                        onChange={() => toggleAbsent(s.id)}
                      />
                      <span
                        className={absent.has(s.id) ? "text-muted-foreground line-through" : ""}
                      >
                        {k + 1}. {s.fullName}
                      </span>
                    </label>
                  ))}
                </div>
              </details>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold">2. Kiểm tra tên và điểm từng bài</h3>
            <p className="text-sm text-muted-foreground">
              Điểm đọc từ chữ thầy/cô gõ vào bài có viền xanh, điểm AI đọc từ chữ viết tay có viền
              tím; ô vàng là chưa có điểm, gõ vào (85 → 8,5). Bấm vào ảnh trang để xem lớn.
            </p>
            <div className="grid gap-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={() => void readHandwriting()} disabled={busy}>
                  <Sparkles /> Đọc điểm viết tay bằng AI
                </Button>
                <span className="text-xs text-muted-foreground">
                  Dùng cho bài chấm bằng bút đỏ trên giấy: AI (Gemini, khóa của thầy/cô) đọc điểm ở
                  đầu mỗi trang. Chỉ ảnh phần đầu trang được gửi đi, không gửi tên học sinh.
                </span>
              </div>
              <AiKeyField />
              {handNote && <p className="text-sm text-violet-800">{handNote}</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {papers.map((p, i) => {
                const v = parsed[i];
                return (
                  <div
                    key={p.group.start}
                    className={`rounded-lg border p-2 ${
                      !p.studentId || (p.studentId && dup.has(p.studentId))
                        ? "border-amber-400"
                        : ""
                    }`}
                  >
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <b className="text-sm">Bài {i + 1}</b>
                      <select
                        className="h-8 min-w-0 flex-1 rounded-md border bg-background px-1 text-sm"
                        aria-label={`Học sinh của bài ${i + 1}`}
                        value={p.studentId ?? ""}
                        onChange={(e) =>
                          setPapers((all) =>
                            all.map((x, k) =>
                              k === i
                                ? { ...x, studentId: e.target.value || null, manual: true }
                                : x,
                            ),
                          )
                        }
                      >
                        <option value="">— chọn học sinh —</option>
                        {roster.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.fullName}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={`Điểm bài ${i + 1}`}
                        inputMode="decimal"
                        value={p.text}
                        placeholder="Điểm"
                        onChange={(e) =>
                          setPapers((all) =>
                            all.map((x, k) =>
                              k === i ? { ...x, text: e.target.value, read: false, ai: false } : x,
                            ),
                          )
                        }
                        onBlur={(e) => {
                          const n = parseScore(e.currentTarget.value);
                          if (typeof n === "number")
                            setPapers((all) =>
                              all.map((x, k) => (k === i ? { ...x, text: formatScore(n) } : x)),
                            );
                        }}
                        className={`h-8 w-16 rounded-md border px-1 text-center font-semibold ${
                          v === "invalid"
                            ? "border-destructive ring-1 ring-destructive"
                            : v === null
                              ? "border-amber-400 bg-amber-50"
                              : p.read
                                ? "border-sky-400 bg-sky-50"
                                : p.ai
                                  ? "border-violet-400 bg-violet-50"
                                  : ""
                        }`}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {pages.slice(p.group.start, p.group.start + p.group.count).map((pg) => (
                        <figure key={pg.index} className="relative m-0">
                          <button
                            type="button"
                            className={`block overflow-hidden rounded border-2 ${
                              firsts[pg.index]
                                ? "border-blue-600"
                                : "border-dashed border-slate-300"
                            }`}
                            title={
                              withQr
                                ? "Xem lớn"
                                : firsts[pg.index]
                                  ? "Trang đầu của bài (chạm để bỏ)"
                                  : "Trang tiếp theo (chạm để làm trang đầu bài mới)"
                            }
                            onClick={() =>
                              withQr ? void openZoom(pg.index) : toggleFirst(pg.index)
                            }
                          >
                            <img
                              src={pg.thumb}
                              alt={`Trang ${pg.index + 1}`}
                              className="h-40 w-auto"
                            />
                          </button>
                          <figcaption className="flex items-center justify-between text-[11px] text-muted-foreground">
                            Trang {pg.index + 1}
                            <button
                              type="button"
                              className="text-primary hover:underline"
                              onClick={() => void openZoom(pg.index)}
                            >
                              <Eye className="inline size-3" /> Xem
                            </button>
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={release}
                onChange={(e) => setRelease(e.target.checked)}
              />
              Trả bài cho học sinh ngay sau khi lưu
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={keepCopy}
                onChange={(e) => setKeepCopy(e.target.checked)}
              />
              Tải một bản sao (.zip) về máy khi lưu
            </label>
            {noScore > 0 && (
              <span className="text-sm text-amber-800">
                <TriangleAlert className="inline size-4" /> {noScore} bài chưa có điểm (vẫn lưu và
                trả bài được)
              </span>
            )}
            <Button
              className="ml-auto"
              onClick={() => void save()}
              disabled={busy || !papers.length}
            >
              <Send /> {busy ? progress || "Đang lưu…" : "Lưu & gửi bài"}
            </Button>
          </section>
        </>
      )}

      <Dialog open={!!zoom} onOpenChange={(o) => !o && setZoom(null)}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogTitle>Trang {zoom ? zoom.index + 1 : ""}</DialogTitle>
          <DialogDescription>Ảnh trang trong file PDF.</DialogDescription>
          {zoom?.url ? (
            <img src={zoom.url} alt={`Trang ${zoom.index + 1}`} className="w-full rounded border" />
          ) : (
            <p className="text-muted-foreground">Đang mở…</p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// One test: its papers and marks, handing back, and writing the marks into a gradebook.

function OfflineDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const load = useServerFn(offlineTestDetail);
  const saveScore = useServerFn(setOfflineScore);
  const setRel = useServerFn(setOfflineRelease);
  const remove = useServerFn(deleteOfflineTest);
  const loadBooks = useServerFn(listBooks);
  const loadBook = useServerFn(bookData);
  const [d, setD] = useState<OfflineTestDetail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [books, setBooks] = useState<{ id: string; label: string }[] | null>(null);
  const [book, setBook] = useState<BookData | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState("");
  const dropFiles = useServerFn(removeOfflineFiles);
  /** correcting on the papers: one student's, or the whole class */
  const [marking, setMarking] = useState<{ only: string | null } | null>(null);
  /** the class's papers were saved to this computer since the page was opened */
  const [copied, setCopied] = useState(false);
  const [freeing, setFreeing] = useState(false);
  const loadAppeals = useServerFn(getAppeals);
  const [asking, setAsking] = useState<string | null>(null);
  const [appeals, setAppeals] = useState<TestAppeals | null>(null);

  // Download from the signed links straight to this computer (the files come from Storage, the
  // app's server only made the links), zipped here: one archive, or one paper.
  async function downloadAll(one: boolean) {
    if (!d) return;
    const rows = d.list.filter((p) => p.url);
    if (!rows.length) return setError("Chưa có bài nào để tải.");
    setError("");
    try {
      const { inParallel } = await import("@/lib/offline/offline");
      const { joinPapers, paperFileNames, safeFileName, saveBlob, zipPapers } =
        await import("@/lib/offline/download");
      const names = paperFileNames(rows.map((p) => p.fullName));
      let got = 0;
      setSaving(`Đang tải 0/${rows.length}…`);
      const files = await inParallel(rows, 4, async (p, i) => {
        const res = await fetch(p.url!);
        if (!res.ok) throw new Error(`Không tải được bài của ${p.fullName}`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        setSaving(`Đang tải ${++got}/${rows.length}…`);
        return { name: names[i]!, bytes };
      });
      const name = `${safeFileName(d.title)} - ${d.className}`;
      if (one) {
        setSaving("Đang gộp thành 1 file…");
        const pdf = await joinPapers(
          files.map((f) => f.bytes),
          name,
        );
        saveBlob(pdf as BlobPart, `${name}.pdf`, "application/pdf");
      } else saveBlob(zipPapers(files) as BlobPart, `${name}.zip`, "application/zip");
      setCopied(true);
      setNotice(
        `Đã tải ${files.length} bài về máy. Hãy mở file kiểm tra, sau đó có thể bấm “Xóa file trên web” cho nhẹ.`,
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving("");
    }
  }

  async function downloadOne(p: { fullName: string; url: string | null }) {
    if (!p.url) return;
    try {
      const res = await fetch(p.url);
      if (!res.ok) throw new Error("Không tải được bài");
      const { saveBlob, safeFileName } = await import("@/lib/offline/download");
      saveBlob(await res.blob(), `${safeFileName(p.fullName)}.pdf`, "application/pdf");
    } catch (e) {
      setError(message(e));
    }
  }

  const refresh = useCallback(async () => {
    try {
      const [r, asked] = await Promise.all([
        load({ data: { testId: id } }),
        loadAppeals({ data: { testId: id } }).catch(() => null),
      ]);
      setD(r);
      setAppeals(asked);
      setTexts(Object.fromEntries(r.list.map((p) => [p.studentId, formatScore(p.score)])));
    } catch (e) {
      setError(message(e));
    }
  }, [load, loadAppeals, id]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function release(at: string | null) {
    try {
      await setRel({ data: { testId: id, releaseAt: at } });
      setNotice(at ? "Đã trả bài: học sinh xem được bài và điểm của mình." : "Đã thu hồi bài.");
      await refresh();
    } catch (e) {
      setError(message(e));
    }
  }

  async function commitScore(studentId: string) {
    const v = parseScore(texts[studentId] ?? "");
    if (v === "invalid") return setError("Điểm phải từ 0 đến 10.");
    const old = d?.list.find((p) => p.studentId === studentId)?.score ?? null;
    if (v === old) return;
    try {
      await saveScore({ data: { testId: id, studentId, score: v } });
      setTexts((t) => ({ ...t, [studentId]: formatScore(v) }));
      await refresh();
    } catch (e) {
      setError(message(e));
    }
  }

  async function chooseBook() {
    if (!d) return;
    try {
      const all = await loadBooks();
      const mine = all
        .filter((b) => b.classId === d.classId)
        .map((b) => ({
          id: b.id,
          label: `${b.subject} · HK${b.semester === 1 ? "I" : "II"} · ${b.schoolYear}`,
        }));
      if (!mine.length)
        return setError(
          `Lớp ${d.className} chưa có sổ điểm cá nhân. Hãy tạo sổ ở mục Sổ điểm cá nhân.`,
        );
      if (mine.length === 1) return openBook(mine[0]!.id);
      setBooks(mine);
    } catch (e) {
      setError(message(e));
    }
  }

  async function openBook(bookId: string) {
    setBooks(null);
    try {
      setBook(await loadBook({ data: { bookId } }));
    } catch (e) {
      setError(message(e));
    }
  }

  if (!d)
    return (
      <div className="space-y-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft /> Danh sách
        </Button>
        {error ? (
          <p className="error-note">{error}</p>
        ) : (
          <p className="text-muted-foreground">Đang tải…</p>
        )}
      </div>
    );
  if (marking)
    return (
      <Suspense fallback={<p className="text-muted-foreground">Đang mở…</p>}>
        <MarkingRoom
          id={id}
          test={{
            date: dateText(d.testDate),
            only: marking.only,
            list: d.list.flatMap((p) =>
              p.url ? [{ studentId: p.studentId, url: p.url, score: p.score }] : [],
            ),
          }}
          onBack={() => {
            setMarking(null);
            void refresh();
          }}
        />
      </Suspense>
    );
  const size = d.list.reduce((s, p) => s + p.bytes, 0) / 1024 / 1024;
  const files = d.list.some((p) => p.url);
  const released = !!d.releasedAt && new Date(d.releasedAt) <= new Date();
  const marks = Object.fromEntries(
    d.list.flatMap((p) => (p.score === null ? [] : [[p.studentId, formatScore(p.score)]])),
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft /> Danh sách
        </Button>
        <div className="mr-auto">
          <h2 className="text-lg font-semibold">{d.title}</h2>
          <p className="text-sm text-muted-foreground">
            Lớp {d.className}
            {d.subject && ` · ${d.subject}`} · {dateText(d.testDate)} · {d.list.length} bài ·{" "}
            {releaseText(d.releasedAt)}
          </p>
        </div>
        {released ? (
          <Button variant="outline" onClick={() => void release(null)}>
            <Undo2 /> Thu hồi bài
          </Button>
        ) : (
          <Button onClick={() => void release(new Date().toISOString())}>
            <Send /> Trả bài ngay
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => setMarking({ only: null })}
          disabled={!!saving || !files}
        >
          <PenLine /> Chấm, sửa trên bài
        </Button>
        <Button
          variant="outline"
          onClick={() => void downloadAll(true)}
          disabled={!!saving || !files}
        >
          <Download /> {saving || "Tải cả lớp (1 file PDF)"}
        </Button>
        <Button
          variant="outline"
          title="Mỗi em một file PDF, gói trong một file .zip"
          onClick={() => void downloadAll(false)}
          disabled={!!saving || !files}
        >
          <Download /> Tải từng em (.zip)
        </Button>
        {files && (
          <Button variant="outline" disabled={!!saving} onClick={() => setFreeing(true)}>
            <Eraser /> Xóa file trên web ({size < 1 ? "dưới 1" : Math.round(size)} MB)
          </Button>
        )}
        <Button variant="outline" onClick={() => void chooseBook()}>
          <BookCheck /> Ghi điểm vào sổ
        </Button>
        <Button
          variant="outline"
          className="border-red-200 text-red-700 hover:bg-red-50"
          onClick={() => {
            if (
              !window.confirm(
                `Xóa "${d.title}" và toàn bộ bài đã gửi cho học sinh? Điểm đã ghi vào sổ vẫn giữ.`,
              )
            )
              return;
            remove({ data: { testId: id } })
              .then(onBack)
              .catch((e) => setError(message(e)));
          }}
        >
          <Trash2 /> Xóa
        </Button>
      </div>
      {notice && <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-800">{notice}</p>}
      {error && <p className="error-note">{error}</p>}
      {appeals && (released || appeals.list.length > 0) && (
        <Suspense fallback={null}>
          <TeacherAppeals
            testId={id}
            data={appeals}
            papers={d.list}
            open={asking}
            onOpen={setAsking}
            onMark={(only) => setMarking({ only })}
            onChanged={async (m) => {
              if (m)
                setNotice(
                  `Điểm của ${m.name}: ${formatScore(m.from) || "trống"} → ${formatScore(m.to) || "trống"}. Nếu điểm bài này đã ghi vào sổ, hãy bấm “Ghi điểm vào sổ” để cập nhật.`,
                );
              await refresh();
            }}
          />
        </Suspense>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-2">#</th>
              <th className="p-2">Học sinh</th>
              <th className="p-2">Số trang</th>
              <th className="p-2">Điểm</th>
              <th className="p-2">Bài làm</th>
            </tr>
          </thead>
          <tbody>
            {d.list.map((p, i) => (
              <tr key={p.studentId} className="border-t">
                <td className="p-2 text-muted-foreground">{i + 1}</td>
                <td className="p-2">{p.fullName}</td>
                <td className="p-2">{p.pages}</td>
                <td className="p-2">
                  <input
                    aria-label={`Điểm của ${p.fullName}`}
                    inputMode="decimal"
                    className="h-8 w-16 rounded-md border px-1 text-center font-semibold"
                    value={texts[p.studentId] ?? ""}
                    onChange={(e) => setTexts((t) => ({ ...t, [p.studentId]: e.target.value }))}
                    onBlur={() => void commitScore(p.studentId)}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  />
                </td>
                <td className="p-2">
                  {p.url ? (
                    <span className="flex gap-3">
                      <button
                        type="button"
                        className="font-medium text-primary hover:underline"
                        aria-label={`Sửa trên bài ${p.fullName}`}
                        onClick={() => setMarking({ only: p.studentId })}
                      >
                        Sửa trên bài
                      </button>
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        Xem bài
                      </a>
                      <button
                        type="button"
                        className="text-primary hover:underline"
                        onClick={() => void downloadOne(p)}
                      >
                        Tải về
                      </button>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      {p.gone ? "đã xóa file, còn điểm" : p.uploaded ? "" : "chưa gửi được"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d.missing.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Không có bài: {d.missing.map((s) => s.fullName).join(", ")}
        </p>
      )}

      <Dialog open={freeing} onOpenChange={setFreeing}>
        <DialogContent className="max-w-md">
          <DialogTitle>Xóa file bài làm trên web?</DialogTitle>
          <DialogDescription>
            File của {d.list.filter((p) => p.url).length} bài bị xóa hẳn, học sinh không mở xem bài
            được nữa. Tên bài kiểm tra và điểm từng em vẫn giữ, học sinh vẫn thấy điểm.
          </DialogDescription>
          {!copied && (
            <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900">
              Bạn chưa tải bài về máy trong lần mở này. Nên tải trước rồi hãy xóa.
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setFreeing(false)}>
              Hủy
            </Button>
            {!copied && (
              <Button
                onClick={() => {
                  setFreeing(false);
                  void downloadAll(true);
                }}
              >
                Tải về trước
              </Button>
            )}
            <Button
              variant="destructive"
              onClick={() => {
                setFreeing(false);
                setSaving("Đang xóa…");
                dropFiles({ data: { testId: id } })
                  .then(() => {
                    setNotice("Đã xóa file bài làm trên web. Điểm vẫn giữ.");
                    return refresh();
                  })
                  .catch((e) => setError(message(e)))
                  .finally(() => setSaving(""));
              }}
            >
              Xóa file
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!books} onOpenChange={(o) => !o && setBooks(null)}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Chọn sổ điểm</DialogTitle>
          <DialogDescription>Lớp {d.className} có nhiều sổ điểm.</DialogDescription>
          <div className="grid gap-2">
            {books?.map((b) => (
              <Button key={b.id} variant="outline" onClick={() => void openBook(b.id)}>
                {b.label}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      {book && (
        <BulkEntryDialog
          data={book}
          initialTexts={marks}
          title={`Ghi điểm: ${d.title}`}
          onClose={() => setBook(null)}
          onSaved={(msg) => {
            setBook(null);
            setNotice(msg);
          }}
        />
      )}
    </div>
  );
}
