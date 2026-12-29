import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  LockKeyhole,
  Maximize,
  MonitorCheck,
  RotateCcw,
  Send,
  ShieldAlert,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  assignmentRules,
  attemptPulse,
  attemptQuestion,
  attemptView,
  myAssignments,
  reportLeave,
  saveAnswer,
  skipStationStep,
  submitAttempt,
  type AssignmentRules,
  type AttemptView,
  type DropInfo,
  type MyAssignment,
} from "@/lib/exam/attempt.functions";
import { ScreenShield } from "./ScreenShield";
import { focusWatch } from "@/lib/exam/screen-shield";
import { ReviewView } from "./StudentHistory";
import {
  DROP_OUTCOME_LABEL,
  DROP_THRESHOLD_MS,
  HEARTBEAT_MS,
  LOCAL_HEARTBEAT_MS,
  hasChatBubbles,
  isMobileUserAgent,
  isPhoneUserAgent,
  type ViolationKind,
} from "@/lib/exam/anticheat";
import {
  ATTEMPT_LABEL,
  WINDOW_LABEL,
  answerComplete,
  questionFetchable,
  kindNumbering,
  type StudentQuestion,
} from "@/lib/exam/assignment";
import type { StudentAnswer } from "@/lib/exam/grading";
import { isNetworkError, isRefusal, untilAnswered, withTimeout } from "@/lib/exam/request";
import { mixAhead, resumeExam, startExam, type Started } from "@/lib/exam/local-client";
import type { LocalRun } from "@/lib/exam/local-run";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import { formatPoints } from "@/lib/exam/matrix";
import { OptionMediaView, ProtectedMath, QuestionMediaView } from "./ExamMath";
import {
  formatSeconds,
  stationPosition,
  stationSteps,
  stepAnswered,
  type StationItem,
} from "@/lib/exam/station";

const TZ = "Asia/Ho_Chi_Minh";
function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}
/** longest wait for one request before it is tried again (hand-in: grading takes longer) */
const REQUEST_MS = 8_000;
const SUBMIT_MS = 25_000;

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}
function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(sec).padStart(2, "0")}`;
}

/** A random key for this browser tab; the server keeps a paper on the tab that started it. */
let memoryDeviceKey = "";
function examDeviceKey(): string {
  const make = () => {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  };
  try {
    let key = sessionStorage.getItem("exam-device") ?? "";
    if (!/^[0-9a-f]{32}$/.test(key)) {
      key = make();
      sessionStorage.setItem("exam-device", key);
    }
    return key;
  } catch {
    memoryDeviceKey ||= make();
    return memoryDeviceKey;
  }
}

function fullscreenSupported(): boolean {
  return (
    typeof document !== "undefined" &&
    !!document.documentElement.requestFullscreen &&
    document.fullscreenEnabled !== false
  );
}
function enterFullscreen() {
  if (fullscreenSupported() && !document.fullscreenElement)
    void document.documentElement.requestFullscreen().catch(() => undefined);
}
/** Phones and tablets, including iPads that present themselves as a Mac. */
function onMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    isMobileUserAgent(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

/** A phone with a touch screen (a laptop browser pretending to be a phone usually has none). */
function onPhone(): boolean {
  if (typeof navigator === "undefined") return false;
  return isPhoneUserAgent(navigator.userAgent) && navigator.maxTouchPoints > 0;
}

function seconds(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút ${s % 60} giây`;
}

/** Milliseconds to add to Date.now() to get the server's clock. */
function useServerClock(serverNow: string | undefined) {
  // The time is state, never read while drawing. React may throw a drawing away when no state
  // changed and forget its effects with it: with Date.now() in here such a drawing could be the
  // first to see a new question open, and the screen then stayed on the old one.
  const [time, setTime] = useState(() => ({ offset: 0, at: Date.now() }));
  useLayoutEffect(() => {
    if (!serverNow) return;
    const at = Date.now();
    setTime({ offset: new Date(serverNow).getTime() - at, at });
  }, [serverNow]);
  useEffect(() => {
    const t = window.setInterval(() => setTime((v) => ({ ...v, at: Date.now() })), 500);
    return () => window.clearInterval(t);
  }, []);
  return time.at + time.offset;
}

const PART: Record<string, string> = { mcq: "Phần I", tf: "Phần II", short: "Phần III" };

// ---------------------------------------------------------------- list

export function AssignedList({
  token,
  student = "",
  onOpen,
  onFix,
}: {
  token: string;
  /** login name: papers mixed on this device are kept per student */
  student?: string;
  onOpen: (assignmentId: string) => void;
  /** "Sửa bài" of this exam */
  onFix?: (assignmentId: string) => void;
}) {
  const load = useServerFn(myAssignments);
  const [rows, setRows] = useState<MyAssignment[] | null>(null);
  const [serverNow, setServerNow] = useState<string>();
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    untilAnswered(() => load({ data: { token } }), { ms: 10_000, tries: 4 })
      .then((r) => {
        setRows(r.assignments);
        setServerNow(r.serverNow);
      })
      .catch((e) => setError(message(e)));
  }, [load, token]);
  // faster while something is scheduled, so an early hand-out shows up quickly
  const anyScheduled = (rows ?? []).some((a) => new Date(a.opensAt).getTime() > Date.now());
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, anyScheduled ? 10_000 : 30_000);
    return () => window.clearInterval(t);
  }, [refresh, anyScheduled]);
  const now = useServerClock(serverNow);
  // papers that can be mixed now are, one at a time, so they are ready when the exam opens
  const [mixed, setMixed] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!student) return;
    let live = true;
    void (async () => {
      for (const a of rows ?? [])
        if (live && a.mix) {
          const ok = await mixAhead(token, student, a);
          if (live) setMixed((m) => (m[a.id] === ok ? m : { ...m, [a.id]: ok }));
        }
    })();
    return () => {
      live = false;
    };
  }, [rows, token, student]);
  if (error && !rows) return <p className="error-note">{error}</p>;
  if (rows === null) return <p className="p-4 text-muted-foreground">Đang tải…</p>;
  if (!rows.length)
    return (
      <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Chưa có bài nào được giao. Khi giáo viên giao bài, bài sẽ hiện ở đây.
      </p>
    );
  return (
    <ul className="grid gap-3">
      {rows.map((a) => {
        const opensIn = new Date(a.opensAt).getTime() - now;
        const state =
          opensIn > 0 ? "scheduled" : new Date(a.closesAt).getTime() <= now ? "closed" : "open";
        return (
          <li
            key={a.id}
            className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4"
          >
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{a.title}</div>
              <div className="text-sm text-muted-foreground">
                {a.questionCount} câu ·{" "}
                {a.stationSeconds != null
                  ? `chạy trạm ${formatSeconds(a.stationSeconds)}`
                  : `${a.durationMinutes} phút`}{" "}
                · mở {formatTime(a.opensAt)} · đóng {formatTime(a.closesAt)}
              </div>
              <div className="mt-1 text-sm">
                <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                  {WINDOW_LABEL[state]}
                </span>
                {state === "scheduled" && <span>Mở sau {clock(opensIn)}</span>}
                {a.mix && student && (
                  <span className="ml-2 text-muted-foreground">
                    {mixed[a.id] ? "Đã trộn đề xong" : "Đang trộn đề, chọn câu hỏi…"}
                  </span>
                )}
                {a.inProgressId && <span className="text-amber-800">Đang làm dở</span>}
                {!a.inProgressId && a.lastStatus && (
                  <span>
                    {ATTEMPT_LABEL[a.lastStatus]}
                    {a.lastScore !== null && ` · ${formatPoints(a.lastScore)}/${a.scale} điểm`}
                  </span>
                )}
                <span className="ml-2 text-muted-foreground">
                  Đã làm {a.attemptsUsed}/{a.maxAttempts} lần
                </span>
                {a.grant && !a.inProgressId && (
                  <span className="ml-2 font-medium text-green-700">
                    Được giáo viên cho làm lại
                    {a.grant.expiresAt ? ` đến ${formatTime(a.grant.expiresAt)}` : ""}
                  </span>
                )}
              </div>
            </div>
            {a.fix && onFix && (
              <div className="grid w-full gap-1 text-center sm:w-auto sm:justify-items-end">
                <Button onClick={() => onFix(a.id)}>
                  Sửa bài ({a.fix.total} câu sai)
                  <ArrowRight />
                </Button>
                <span className="text-xs text-muted-foreground">
                  Đã gửi {a.fix.done}/{a.fix.total} · hạn {formatTime(a.fix.closesAt)}
                </span>
              </div>
            )}
            {a.fix && onFix ? null : state === "closed" && !a.inProgressId && !a.canStart ? (
              // nothing left to do here: the paper is looked back at in Kết quả học tập
              <span className="text-xs text-muted-foreground">
                Đã đóng · xem lại bài ở mục Kết quả học tập
              </span>
            ) : (
              <Button
                onClick={() => onOpen(a.id)}
                variant={
                  a.inProgressId || (state !== "scheduled" && a.canStart) ? "default" : "outline"
                }
              >
                {a.inProgressId
                  ? "Làm tiếp"
                  : state !== "scheduled" && a.canStart
                    ? a.attemptsUsed > 0 || a.lastStatus
                      ? "Làm đề mới"
                      : "Vào làm bài"
                    : "Xem"}
                <ArrowRight />
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------- rules screen

export function ExamFlow({
  token,
  assignmentId,
  studentName,
  studentUsername,
  onExit,
}: {
  token: string;
  assignmentId: string;
  studentName: string;
  studentUsername: string;
  onExit: () => void;
}) {
  const [started, setStarted] = useState<Started | null>(null);
  // a paper being taken on this device goes on by itself, with or without a network
  const [looking, setLooking] = useState(true);
  useEffect(() => {
    let live = true;
    resumeExam(token, studentUsername, assignmentId)
      .then(async (run) => {
        if (!live || !run) return;
        await run.reopened();
        // also when that closed the paper: the screen then says so and sends it
        if (live) setStarted({ attemptId: run.attemptId, run });
      })
      .catch(() => undefined)
      .finally(() => live && setLooking(false));
    return () => {
      live = false;
    };
  }, [token, studentUsername, assignmentId]);
  if (started)
    return (
      <ExamRunner
        key={started.attemptId}
        token={token}
        assignmentId={assignmentId}
        attemptId={started.attemptId}
        local={started.run}
        onRestart={setStarted}
        studentName={studentName}
        studentUsername={studentUsername}
        onExit={onExit}
      />
    );
  if (looking) return <p className="p-4 text-muted-foreground">Đang tải…</p>;
  return (
    <RulesScreen
      token={token}
      assignmentId={assignmentId}
      studentName={studentName}
      studentUsername={studentUsername}
      onStart={setStarted}
      onExit={onExit}
    />
  );
}

function RulesScreen({
  token,
  assignmentId,
  studentName,
  studentUsername,
  onStart,
  onExit,
}: {
  token: string;
  assignmentId: string;
  studentName: string;
  studentUsername: string;
  onStart: (started: Started) => void;
  onExit: () => void;
}) {
  const loadRules = useServerFn(assignmentRules);
  const [rules, setRules] = useState<AssignmentRules | null>(null);
  const [agreed, setAgreed] = useState(false);
  // chat bubbles cannot be seen or closed by a web page: the student is asked to turn them off
  const bubbles = hasChatBubbles(navigator.userAgent);
  const [bubblesOff, setBubblesOff] = useState(false);
  const [check, setCheck] = useState<{ fullscreen: boolean; online: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const [slow, setSlow] = useState(false);
  const refresh = useCallback(() => {
    untilAnswered(() => loadRules({ data: { token, assignmentId } }), {
      ms: REQUEST_MS,
      stopped: () => !alive.current,
      onRetry: () => setSlow(true),
    })
      .then((r) => {
        setRules(r);
        setSlow(false);
      })
      .catch((e) => alive.current && setError(message(e)));
  }, [loadRules, token, assignmentId]);
  useEffect(refresh, [refresh]);
  const now = useServerClock(rules?.serverNow);
  const opensIn = rules ? new Date(rules.opensAt).getTime() - now : 0;
  // (what the screen says never tells that the paper is on the device: that is the teacher's)
  // the paper comes onto the device by itself while the rules are read, asked for again until it
  // is there; it stays locked until the exam is started
  const mix = rules?.mix ?? null;
  const [paper, setPaper] = useState<"none" | "loading" | "ready">("none");
  useEffect(() => {
    if (!mix) return setPaper("none");
    let live = true;
    setPaper("loading");
    void (async () => {
      for (let n = 1; live; n++) {
        if (await mixAhead(token, studentUsername, { id: assignmentId, mix })) {
          if (live) setPaper("ready");
          return;
        }
        await new Promise((res) => window.setTimeout(res, Math.min(n * 1_500, 10_000)));
      }
    })();
    return () => {
      live = false;
    };
  }, [mix, token, studentUsername, assignmentId]);
  const [again, setAgain] = useState(false);
  // reload when the countdown reaches the opening time
  const reloaded = useRef(false);
  useEffect(() => {
    if (rules?.state === "scheduled" && opensIn <= 0 && !reloaded.current) {
      reloaded.current = true;
      refresh();
    }
  }, [opensIn, rules?.state, refresh]);
  // the teacher may hand the paper out early ("Giao bài ngay"): look again every few seconds
  const waiting = rules?.state === "scheduled";
  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(refresh, 5_000);
    return () => window.clearInterval(t);
  }, [waiting, refresh]);

  if (error && !rules)
    return (
      <div className="grid gap-3">
        <p className="error-note">{error}</p>
        <Button variant="outline" onClick={onExit}>
          <ArrowLeft />
          Quay lại
        </Button>
      </div>
    );
  if (!rules)
    return (
      <p className="p-4 text-muted-foreground">
        {slow ? "Mạng chậm, đang tự tải lại… Em cứ để yên trang này." : "Đang tải…"}
      </p>
    );
  const s = rules.settings;
  const n = s.network;
  const e = s.editRule;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const mobileBlocked = s.devices === "computer" && onMobileDevice();
  const phoneOnlyBlocked = s.devices === "phone" && !onPhone();
  const ruleList = [
    ...(s.devices === "computer"
      ? ["Bài này chỉ được làm trên máy tính (không làm trên điện thoại, máy tính bảng)."]
      : []),
    ...(s.devices === "phone"
      ? [
          "Bài này chỉ được làm trên điện thoại (không làm trên máy tính, laptop, máy tính bảng). Nếu trình duyệt đang bật “Trang web cho máy tính” thì em tắt đi.",
        ]
      : []),
    "Phải làm bài ở chế độ toàn màn hình; thoát toàn màn hình là một lần cảnh báo.",
    `Không chuyển tab, không mở ứng dụng khác, không mở bong bóng chat (Zalo, Messenger); mỗi lần là một cảnh báo. Quá ${s.maxWarnings} lần cảnh báo thì bị tự động thu bài.`,
    ...(rules.stationSeconds != null
      ? [
          `Bài làm theo kiểu chạy trạm: mỗi câu (câu đúng/sai: mỗi ý) có thời gian riêng, đồng hồ của câu hiện ở góc trên. Hết giờ của câu thì bài tự chuyển sang câu (ý) tiếp theo; làm xong sớm thì em bấm “Sang câu tiếp”. Câu đã qua không sửa lại được. Tổng thời gian tối đa ${formatSeconds(rules.stationSeconds)}; hết câu cuối bài tự nộp.`,
        ]
      : [
          "Làm lần lượt từng câu, không được bỏ qua câu. Câu đã làm quay lại sửa được, câu chưa tới không xem trước được.",
        ]),
    ...(e.enabled && rules.stationSeconds == null
      ? [
          `Làm xong quá nhanh (dưới ${pct(e.fastShare)} thời gian) rồi sửa đáp án trên ${pct(e.fastLimit)} số câu, hoặc sửa trên ${pct(e.slowLimit)} số câu, bị coi là gian lận: hệ thống nhắc “Bài thi có dấu hiệu gian lận” một lần, sửa tiếp thì lượt làm bị hủy và phải làm lại đề mới.`,
        ]
      : []),
    rules.networkRule === false
      ? "Giữ kết nối mạng trong suốt bài làm; mỗi lần mất kết nối đều được ghi lại để giáo viên xem."
      : `Mất kết nối dưới ${formatPoints(n.shortMinutes)} phút được làm tiếp (tối đa ${n.freeDrops} lần). Mất quá ${formatPoints(n.shortMinutes)} phút, hoặc từ lần thứ ${n.freeDrops + 1}, thì làm lại đề mới. Mất quá ${formatPoints(n.longMinutes)} phút, hoặc quá ${n.uncountedDrops} lần, thì lượt đó tính vào số lần làm bài.`,
    `Hệ thống tự cho làm lại tối đa ${s.autoRetakes} lần. Hơn nữa, hoặc bài đã quá giờ đóng, phải chờ giáo viên cấp quyền.`,
    "Hết giờ hệ thống tự nộp bài.",
    "Không sao chép, không chụp đề; tên và mã học sinh hiện chìm trên đề.",
    "Màn hình tự chuyển đen khi em chụp màn hình, mở công cụ AI hoặc ứng dụng khác.",
    "Bị thu bài do vi phạm thì chỉ được thi lại khi giáo viên cấp quyền.",
    "Mỗi lượt làm chỉ trên một thiết bị; đang làm thì không đăng nhập được ở máy khác.",
    "Toàn bộ quá trình làm bài được ghi lại để giáo viên xem.",
    s.review === "none"
      ? "Sau khi nộp, em thấy điểm; giáo viên không mở phần xem lại đáp án."
      : s.review === "paper_then_key"
        ? "Sau khi nộp, em thấy điểm và được xem lại bài làm (chưa hiện đáp án); khi giáo viên đóng bài thì xem được đáp án."
        : s.review === "paper"
          ? "Sau khi nộp, em thấy điểm và được xem lại bài làm của mình (không hiện đáp án, không biết câu nào đúng/sai)."
          : s.review === "after_close"
            ? "Sau khi nộp, em thấy điểm; xem lại đáp án sau khi bài đóng."
            : "Sau khi nộp, em thấy điểm và được xem lại đáp án.",
  ];
  const parts = (["mcq", "tf", "short"] as const)
    .filter((k) => rules.partCounts[k])
    .map(
      (k) =>
        `${rules.partCounts[k]} ${k === "mcq" ? "trắc nghiệm" : k === "tf" ? "đúng/sai" : "trả lời ngắn"}`,
    );
  const resume = rules.inProgressId;

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <Button variant="ghost" size="sm" className="w-fit" onClick={onExit}>
        <ArrowLeft />
        Bài được giao
      </Button>
      <div className="rounded-lg border bg-card p-4">
        <h1 className="text-xl font-semibold">{rules.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {rules.className && `Lớp ${rules.className} · `}
          {rules.questionCount} câu ({parts.join(", ")}) ·{" "}
          {rules.stationSeconds != null
            ? `chạy trạm ${formatSeconds(rules.stationSeconds)}`
            : `${rules.durationMinutes} phút`}{" "}
          · mở {formatTime(rules.opensAt)} · đóng {formatTime(rules.closesAt)} · đã làm{" "}
          {rules.attemptsUsed}/{rules.maxAttempts} lần
        </p>
        {rules.state === "scheduled" && opensIn > 0 && (
          <div className="mt-4 rounded-md bg-amber-50 p-4 text-center">
            <div className="text-sm">Bài mở sau</div>
            <div className="font-mono text-3xl font-semibold">{clock(opensIn)}</div>
          </div>
        )}
      </div>

      <div className="rounded-lg border bg-card p-4">
        <h2 className="mb-2 font-semibold">Quy tắc làm bài</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">
          {ruleList.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ol>
      </div>

      <div className="grid gap-3 rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setCheck({ fullscreen: fullscreenSupported(), online: navigator.onLine })
            }
          >
            <MonitorCheck />
            Kiểm tra thiết bị
          </Button>
          {check && (
            <span className="flex flex-wrap gap-3 text-sm">
              <span className={check.fullscreen ? "text-green-700" : "text-destructive"}>
                <Maximize className="mr-1 inline" size={14} />
                {check.fullscreen ? "Toàn màn hình: được" : "Thiết bị không hỗ trợ toàn màn hình"}
              </span>
              <span className={check.online ? "text-green-700" : "text-destructive"}>
                <Wifi className="mr-1 inline" size={14} />
                {check.online ? "Có kết nối mạng" : "Không có mạng"}
              </span>
            </span>
          )}
        </div>
        {!resume && (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={agreed}
              onChange={(ev) => setAgreed(ev.target.checked)}
            />
            <span>Em đã đọc và đồng ý với các quy tắc làm bài ở trên.</span>
          </label>
        )}
        {!resume && bubbles && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <p className="font-semibold">Tắt bong bóng chat trước khi làm bài</p>
            <ol className="mt-1 list-decimal space-y-1 pl-5">
              <li>Kéo các bong bóng Zalo, Messenger đang hiện xuống dấu X để đóng.</li>
              <li>
                Mở Cài đặt của điện thoại, tìm chữ “bong bóng” hoặc “thông báo nổi” rồi tắt đi. Hoặc
                bật chế độ Không làm phiền.
              </li>
            </ol>
            <p className="mt-1">Đang làm bài mà mở bong bóng chat là bị một lần cảnh báo.</p>
            <label className="mt-2 flex items-start gap-2 font-medium">
              <input
                type="checkbox"
                className="mt-1"
                checked={bubblesOff}
                onChange={(ev) => setBubblesOff(ev.target.checked)}
              />
              <span>Em đã tắt bong bóng chat.</span>
            </label>
          </div>
        )}
        {error && <p className="error-note">{error}</p>}
        {rules.blocked && !resume && (
          <p className="text-sm text-muted-foreground">{rules.blocked}.</p>
        )}
        {mobileBlocked && (
          <p className="error-note">
            Bài này chỉ làm trên máy tính. Em hãy đăng nhập bằng máy tính để làm bài.
          </p>
        )}
        {phoneOnlyBlocked && (
          <p className="error-note">
            Bài này chỉ làm trên điện thoại. Em hãy đăng nhập bằng điện thoại để làm bài.
          </p>
        )}
        {paper !== "none" && !resume && (
          <p
            className={`flex items-center gap-2 text-sm ${paper === "ready" ? "text-green-700" : "text-muted-foreground"}`}
            aria-live="polite"
          >
            {paper === "ready" ? <CheckCircle2 size={16} /> : <Wifi size={16} />}
            {paper === "ready"
              ? "Đã trộn đề xong, vào làm là có ngay."
              : "Đang trộn đề, chọn câu hỏi… Em cứ để yên trang này."}
          </p>
        )}
        <Button
          size="lg"
          disabled={
            busy ||
            mobileBlocked ||
            phoneOnlyBlocked ||
            (!resume && (!agreed || (bubbles && !bubblesOff) || !rules.canStart || opensIn > 0))
          }
          onClick={() => {
            setBusy(true);
            setAgain(false);
            setError("");
            // full screen must be asked for inside the click
            enterFullscreen();
            startExam({
              token,
              assignmentId,
              student: studentUsername,
              studentName,
              device: examDeviceKey(),
              onRetry: () => setAgain(true),
            })
              .then(onStart)
              .catch((err) => {
                setError(message(err));
                refresh();
              })
              .finally(() => setBusy(false));
          }}
        >
          {busy
            ? again
              ? "Mạng chậm, đang tự thử lại…"
              : "Đang trộn đề, chọn câu hỏi…"
            : resume
              ? "Làm tiếp"
              : "Bắt đầu làm bài"}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- runner

/** What the exam screen asks: the server, or the paper running on this device. */
function useExamCalls(local: LocalRun | null) {
  const viewFn = useServerFn(attemptView);
  const questionFn = useServerFn(attemptQuestion);
  const saveFn = useServerFn(saveAnswer);
  const submitFn = useServerFn(submitAttempt);
  const pulseFn = useServerFn(attemptPulse);
  const leaveFn = useServerFn(reportLeave);
  const skipFn = useServerFn(skipStationStep);
  const server = { viewFn, questionFn, saveFn, submitFn, pulseFn, leaveFn, skipFn };
  const latest = useRef(server);
  latest.current = server;
  const here = useMemo(() => {
    if (!local) return null;
    const calls: Omit<typeof server, "submitFn"> & {
      submitFn: (
        ...args: Parameters<typeof submitFn>
      ) => Promise<Awaited<ReturnType<typeof submitFn>> & { waiting?: boolean }>;
    } = {
      // once the server has the closed paper it also knows whether the student may start again
      viewFn: (a) => (local.sent ? latest.current.viewFn(a).catch(local.view) : local.view()),
      questionFn: (a) => local.question(a.data.index),
      saveFn: (a) => local.save(a.data.index, a.data.answer as StudentAnswer),
      submitFn: () => local.submit(),
      pulseFn: () => local.pulse(),
      leaveFn: (a) => local.leave(a.data.kind, a.data.awayMs),
      skipFn: (a) => local.skip(a.data.stepNo, (a.data.answer as StudentAnswer | null) ?? null),
    };
    return calls;
  }, [local]);
  return here ?? { ...server, submitFn };
}

function ExamRunner({
  token,
  assignmentId,
  attemptId,
  local,
  onRestart,
  studentName,
  studentUsername,
  onExit,
}: {
  token: string;
  assignmentId: string;
  attemptId: string;
  /** the paper runs on this device: it answers in the server's place */
  local: LocalRun | null;
  onRestart: (started: Started) => void;
  studentName: string;
  studentUsername: string;
  onExit: () => void;
}) {
  const { viewFn, questionFn, saveFn, submitFn, pulseFn, leaveFn, skipFn } = useExamCalls(local);
  /** the step being ended by "Sang câu tiếp"; never blocks the button of a later step */
  const [skipping, setSkipping] = useState<number | null>(null);
  const [skipSlow, setSkipSlow] = useState(false);
  const [questionTry, setQuestionTry] = useState(0);
  const device = useMemo(() => examDeviceKey(), []);
  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const [dropNotice, setDropNotice] = useState<DropInfo | null>(null);
  const [editWarning, setEditWarning] = useState(false);
  const [violations, setViolations] = useState(0);
  /** the student left the exam (tab, window or full screen) and has not come back yet */
  const [away, setAway] = useState<{ kind: ViolationKind; count: number | null } | null>(null);
  /** full screen is required but not on, without it being a violation (start, after reload) */
  const [needFullscreen, setNeedFullscreen] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [view, setView] = useState<AttemptView | null>(null);
  /** the question picked; "chạy trạm" shows the one the clock is on instead */
  const [picked, setIndex] = useState(0);
  const [questions, setQuestions] = useState<Map<number, StudentQuestion>>(new Map());
  const [answers, setAnswers] = useState<(StudentAnswer | null)[]>([]);
  const [shortDraft, setShortDraft] = useState("");
  /** đúng/sai: the one statement on screen; later ones open as earlier ones are answered */
  const [pickedStep, setTfStep] = useState(0);
  const answersNow = useRef(answers);
  answersNow.current = answers;
  /** questions open on screen: the server's count, or one more while that answer is on its way */
  const [reached, setReached] = useState(0);
  /** questions the server has opened (it also serves the single next one ahead) */
  const [openedThere, setOpened] = useState(0);
  const [saving, setSaving] = useState(0);
  const [offline, setOffline] = useState(false);
  /** no answer from the server; a paper running on this device needs none, so says nothing */
  const noNetwork = useCallback(() => {
    if (local) return;
    setOffline(true);
    setOfflineSince((x) => x ?? Date.now());
  }, [local]);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    status: AttemptView["status"];
    score: number | null;
    correctCount: number | null;
    /** closed here, the server does not have it yet */
    waiting?: boolean;
  } | null>(null);
  const pending = useRef(new Map<number, StudentAnswer>());
  const submitting = useRef(false);

  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => void (gone.current = true);
  }, []);
  const loadView = useCallback(
    (first: boolean) =>
      untilAnswered(() => viewFn({ data: { token, attemptId, device } }), {
        ms: REQUEST_MS,
        stopped: () => gone.current,
      })
        .then((v) => {
          setView(v);
          setViolations(v.violationCount);
          if (v.drop) setDropNotice(v.drop);
          if (first) {
            setReached(v.reachedIndex);
            setOpened(v.reachedIndex);
            setAnswers(v.answers.length ? v.answers : v.kinds.map(() => null));
            setIndex(Math.min(v.reachedIndex, v.kinds.length - 1));
          }
          if (v.status !== "in_progress")
            setResult({
              status: v.status,
              score: v.score,
              correctCount: v.correctCount,
              waiting: !!local && !local.sent,
            });
        })
        .catch((e) => setError(message(e))),
    [viewFn, token, attemptId, device, local],
  );
  useEffect(() => {
    void loadView(true);
  }, [loadView]);
  /** the server closed the paper (connection rule, edit rule, violations): show why */
  const closedByServer = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    void loadView(false);
  }, [loadView]);

  const now = useServerClock(view?.serverNow);
  const clockNow = useRef(0);
  const clockAt = useRef(0);
  clockNow.current = now;
  clockAt.current = Date.now();
  // a closed paper of this device: once the server has it, show the score and what comes next
  const closedHere = !!local && !!result;
  useEffect(() => {
    if (!local || !closedHere) return;
    let live = true;
    void local.whenSent().then(async (r) => {
      await local.forget();
      if (!live) return;
      setResult({ status: r.status, score: r.score, correctCount: r.correctCount });
      void loadView(false);
    });
    const t = window.setInterval(() => void local.sync(), 5_000);
    const online = () => void local.sync();
    window.addEventListener("online", online);
    return () => {
      live = false;
      window.clearInterval(t);
      window.removeEventListener("online", online);
    };
  }, [local, closedHere, loadView]);
  const left = view ? new Date(view.deadlineAt).getTime() - now : 0;
  const total = view?.kinds.length ?? 0;
  // "chạy trạm": the clock decides which question (and đúng/sai statement) is open
  const stationItems = useMemo<StationItem[] | null>(
    () =>
      view?.station
        ? view.kinds.map((kind, i) => ({ kind, stationSeconds: view.station!.seconds[i] ?? [] }))
        : null,
    [view?.station, view?.kinds],
  );
  const station =
    stationItems && view?.station
      ? stationPosition(stationItems, new Date(view.station.startedAt).getTime(), now)
      : null;
  const stationIndex = station ? Math.min(station.reachedIndex, Math.max(0, total - 1)) : -1;
  const stationStepCount = useMemo(
    () => (stationItems ? stationSteps(stationItems).length : 0),
    [stationItems],
  );
  const stationStatement = station?.step?.statement ?? null;
  // straight from the clock, so the question on screen is always the one whose time is running
  const index = station ? stationIndex : picked;
  const tfStep = stationStatement ?? pickedStep;
  const opened = Math.max(openedThere, stationIndex);
  const stationAt = useRef(-1);
  stationAt.current = stationIndex;
  useEffect(() => {
    if (stationIndex < 0) return;
    setReached((x) => Math.max(x, stationIndex));
  }, [stationIndex]);
  const numbers = useMemo(() => kindNumbering(view?.kinds ?? []), [view?.kinds]);
  const highCopy = view?.settings.antiCopy === "high";

  // the question on screen and the next one ahead (locked until reached), each fetched once,
  // so moving on shows the next question at once instead of waiting for the server
  const requested = useRef(new Set<number>());
  useEffect(() => {
    if (!view || result) return;
    for (const i of [index, opened, opened + 1]) {
      if (!questionFetchable(i, opened, view.kinds.length) || requested.current.has(i)) continue;
      requested.current.add(i);
      withTimeout(questionFn({ data: { token, attemptId, index: i, device } }), REQUEST_MS)
        .then((q) => setQuestions((m) => new Map(m).set(i, q)))
        .catch((e) => {
          requested.current.delete(i);
          // whatever went wrong it is asked for again: a question must never need a reload
          if (!/kết thúc|thiết bị khác|đăng nhập/i.test(message(e)))
            window.setTimeout(() => setQuestionTry((n) => n + 1), 1500);
          else if (i === index) setError(message(e));
        });
    }
  }, [view, index, opened, questionFn, token, attemptId, result, device, questionTry]);

  useEffect(() => {
    const a = answers[index];
    setShortDraft(a?.kind === "short" ? a.text : "");
  }, [index, answers]);

  // opening a question shows its first unanswered statement (or a when all are answered)
  const stationMode = !!view?.station;
  useEffect(() => {
    if (stationMode) return;
    const a = answersNow.current[index];
    const first = a?.kind === "tf" ? a.choices.findIndex((c) => c === null) : 0;
    setTfStep(first < 0 ? 0 : first);
  }, [index, stationMode]);

  // when each question was first in front of the student, told with the next signal, so the
  // teacher can see it was opened even when nothing was chosen
  const seen = useRef(new Set<number>());
  const opens = useRef<{ index: number; t: number }[]>([]);
  const shownNow = !!view && !result && !stationMode && questions.has(index);
  useEffect(() => {
    if (!shownNow || seen.current.has(index)) return;
    seen.current.add(index);
    if (local) local.opened(index);
    else opens.current.push({ index, t: Date.now() });
  }, [shownNow, index, local]);
  /** what to send of it, and what to do once it has arrived */
  const takeOpens = useCallback(() => {
    const sent = [...opens.current];
    return {
      data: sent.length
        ? { opens: sent.map((o) => ({ index: o.index, ago: Math.max(0, Date.now() - o.t) })) }
        : {},
      done: () => {
        opens.current = opens.current.filter((o) => !sent.includes(o));
      },
    };
  }, []);

  const finishRef = useRef<() => Promise<void>>(async () => undefined);
  const finish = useCallback(async () => {
    if (submitting.current) return;
    submitting.current = true;
    try {
      // answers still on their way go first, in order, so the paper graded is the one on screen
      await Promise.all([...inflight.current.values()]);
      for (const [i, a] of [...pending.current])
        await withTimeout(
          saveFn({ data: { token, attemptId, index: i, answer: a, device } }),
          REQUEST_MS,
        )
          .then(() => pending.current.get(i) === a && pending.current.delete(i))
          .catch(() => undefined);
      const r = await withTimeout(
        submitFn({ data: { token, attemptId, device, ...takeOpens().data } }),
        SUBMIT_MS,
      );
      if (r.status === "submitted" || r.status === "timeout") {
        setResult(r);
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      } else closedByServer();
    } catch (e) {
      setError(message(e));
      submitting.current = false;
    }
  }, [saveFn, submitFn, token, attemptId, device, closedByServer, takeOpens]);

  finishRef.current = finish;
  // time up: hand in automatically
  useEffect(() => {
    if (view && !result && left <= 0) void finish();
  }, [left, view, result, finish]);

  // one save at a time per question, always the newest answer: quick taps (A, then B, then C)
  // can never reach the server out of order, and taps made while a save runs are folded into one
  const inflight = useRef(new Map<number, Promise<void>>());
  const send = useCallback(
    (i: number, a: StudentAnswer) => {
      pending.current.set(i, a);
      if (inflight.current.has(i)) return inflight.current.get(i)!;
      // the answer that opens this question goes first, or the server would refuse this one
      // ("chạy trạm": the clock opens questions, so nothing waits for an earlier one)
      const before = stationMode ? undefined : inflight.current.get(i - 1);
      const run = (async () => {
        setSaving((n) => n + 1);
        try {
          if (before) await before;
          for (;;) {
            const latest = pending.current.get(i);
            if (!latest) return;
            try {
              const r = await withTimeout(
                saveFn({ data: { token, attemptId, index: i, answer: latest, device } }),
                REQUEST_MS,
              );
              if (pending.current.get(i) === latest) pending.current.delete(i);
              setOffline(false);
              setOfflineSince(null);
              if (r.drop) setDropNotice(r.drop);
              if (r.status !== "in_progress") {
                pending.current.clear();
                closedByServer();
                return;
              }
              setOpened((x) => Math.max(x, r.reachedIndex));
              setReached((x) => Math.max(x, r.reachedIndex));
              if (r.editWarning) setEditWarning(true);
            } catch (e) {
              const text = message(e);
              if (/hết thời gian của câu/i.test(text)) {
                // "chạy trạm": the step closed before this answer arrived; it is not kept
                if (pending.current.get(i) === latest) pending.current.delete(i);
                continue;
              }
              if (stationMode && i < stationAt.current) {
                // the question is over on the clock: nothing left to save for it
                pending.current.delete(i);
                return;
              }
              if (/hết giờ|kết thúc/i.test(text)) {
                void finishRef.current();
                return;
              }
              if (/thiết bị khác/i.test(text)) {
                setError(text);
                return;
              }
              // the server did answer, only not with a yes: that is not a lost connection
              if (!isRefusal(e)) noNetwork();
              // keep the newest answer and try again shortly
              await new Promise((res) => window.setTimeout(res, 3000));
            }
          }
        } finally {
          inflight.current.delete(i);
          setSaving((n) => n - 1);
        }
      })();
      inflight.current.set(i, run);
      return run;
    },
    [saveFn, token, attemptId, device, closedByServer, stationMode, noNetwork],
  );

  // heartbeat: tells the server the screen is still here; a gap is a lost connection
  const active = !!view && !result;
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    // a slow answer is waited for, never asked for again on top
    let asking = false;
    const beat = () => {
      if (asking) return;
      asking = true;
      const told = takeOpens();
      withTimeout(pulseFn({ data: { token, attemptId, device, ...told.data } }), REQUEST_MS)
        .then((r) => {
          told.done();
          if (stopped) return;
          setOffline(false);
          setOfflineSince(null);
          if (r.drop) setDropNotice(r.drop);
          // the paper on this device keeps the right time even if the phone's clock is changed
          if (local) {
            const at = new Date(r.serverNow).getTime();
            if (Math.abs(at - clockNow.current - (Date.now() - clockAt.current)) > 2_000)
              setView((v) => (v ? { ...v, serverNow: r.serverNow } : v));
          }
          if (r.status !== "in_progress") closedByServer();
        })
        .catch((e) => {
          if (stopped) return;
          const text = message(e);
          if (/thiết bị khác/i.test(text)) setError(text);
          else if (!isRefusal(e)) noNetwork();
        })
        .finally(() => {
          asking = false;
        });
    };
    // not all phones of a class in the same second
    const t = window.setInterval(
      beat,
      local ? LOCAL_HEARTBEAT_MS + Math.random() * 2_000 : HEARTBEAT_MS,
    );
    window.addEventListener("offline", noNetwork);
    window.addEventListener("online", beat);
    return () => {
      stopped = true;
      window.clearInterval(t);
      window.removeEventListener("offline", noNetwork);
      window.removeEventListener("online", beat);
    };
  }, [active, pulseFn, token, attemptId, device, closedByServer, local, noNetwork, takeOpens]);

  // leaving the exam: one violation per episode, whichever events signal it
  const awayRef = useRef(false);
  const fullscreenArmed = useRef(false);
  const leave = useCallback(
    (kind: ViolationKind) => {
      if (awayRef.current) return;
      awayRef.current = true;
      setAway({ kind, count: null });
      leaveFn({ data: { token, attemptId, device, kind, awayMs: null } })
        .then((r) => {
          setViolations(r.violationCount);
          setAway((x) => (x ? { ...x, count: r.violationCount } : x));
          if (r.status !== "in_progress") closedByServer();
        })
        .catch(() => undefined);
    },
    [leaveFn, token, attemptId, device, closedByServer],
  );
  useEffect(() => {
    if (!active) return;
    const fs = fullscreenSupported();
    if (fs && !document.fullscreenElement) setNeedFullscreen(true);
    else if (fs) fullscreenArmed.current = true;
    const onVisibility = () => {
      if (document.hidden) leave("tab_hidden");
    };
    const onBlur = () => leave("window_blur");
    const onFullscreen = () => {
      if (document.fullscreenElement) {
        fullscreenArmed.current = true;
        setNeedFullscreen(false);
      } else if (fullscreenArmed.current) leave("fullscreen_exit");
      else setNeedFullscreen(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFullscreen);
    // a chat bubble opened over the page may take the focus without a blur event
    const watch = focusWatch();
    const t = window.setInterval(() => {
      if (watch.look(document.hasFocus(), Date.now())) leave("window_blur");
    }, 250);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [active, leave]);
  function comeBack() {
    enterFullscreen();
    awayRef.current = false;
    setAway(null);
    local?.back();
  }

  // no copying, saving, printing or viewing source while the paper is open
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ["c", "x", "a", "p", "s", "u"].includes(k))
        e.preventDefault();
      if (k === "f12" || ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c"].includes(k)))
        e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);

  async function newExam() {
    setRestarting(true);
    setError("");
    enterFullscreen();
    try {
      onRestart(
        await startExam({
          token,
          assignmentId,
          student: studentUsername,
          studentName,
          device: examDeviceKey(),
        }),
      );
    } catch (e) {
      setError(message(e));
      setRestarting(false);
    }
  }

  /**
   * "Sang câu tiếp": end the open step now. The answer on screen goes with the request, and a
   * request that gets lost is sent again while the step is still open.
   */
  const draftReady =
    !!station?.step && view?.kinds[station.step.index] === "short" && shortDraft.trim() !== "";
  const stepReady =
    draftReady || (!!station && stepAnswered(answers[stationIndex], stationStatement));
  const stepNow = useRef(-1);
  stepNow.current = station?.step ? station.stepNo : -1;
  async function skipStep() {
    if (!station?.step || skipping === station.stepNo) return;
    const { stepNo } = station;
    const at = station.step.index;
    // a number typed in but not confirmed yet goes along: tapping "Sang câu tiếp" confirms it
    const typed: StudentAnswer | null = draftReady
      ? { kind: "short", text: shortDraft.trim() }
      : null;
    if (typed) answer(typed);
    setSkipping(stepNo);
    setSkipSlow(false);
    setError("");
    try {
      // a save on its way normally arrives first; a stuck one is not waited for
      const saved = inflight.current.get(at);
      if (saved) await Promise.race([saved, new Promise((res) => window.setTimeout(res, 1500))]);
      while (stepNow.current === stepNo) {
        try {
          const sent = typed ?? answersNow.current[at] ?? null;
          const r = await withTimeout(
            skipFn({ data: { token, attemptId, device, stepNo, answer: sent } }),
            REQUEST_MS,
          );
          // recorded with the step: a save still trying to get through has nothing more to do
          if (pending.current.get(at) === sent) pending.current.delete(at);
          setOffline(false);
          setOfflineSince(null);
          setView((v) =>
            v ? { ...v, station: r.station, deadlineAt: r.deadlineAt, serverNow: r.serverNow } : v,
          );
          if (r.status !== "in_progress") closedByServer();
          return;
        } catch (e) {
          if (isRefusal(e)) throw e;
          setSkipSlow(true);
          await new Promise((res) => window.setTimeout(res, 1000));
        }
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setSkipping((x) => (x === stepNo ? null : x));
      setSkipSlow(false);
    }
  }

  function answer(a: StudentAnswer) {
    if (station && (station.done || index !== stationIndex)) return;
    setAnswers((list) => {
      const next = [...list];
      next[index] = a;
      return next;
    });
    // answering the newest question opens the next one on screen right away; the server
    // follows when the save arrives (and refuses anything out of order)
    if (index === reached && answerComplete(a))
      setReached((x) => Math.max(x, Math.min(index + 1, total)));
    void send(index, a);
  }

  if (error && !view)
    return (
      <div className="grid gap-3">
        <p className="error-note">{error}</p>
        <Button variant="outline" onClick={onExit}>
          Quay lại
        </Button>
      </div>
    );
  if (!view) return <p className="p-4 text-muted-foreground">Đang tải bài làm…</p>;

  if (result && result.status !== "submitted" && result.status !== "timeout")
    return (
      <ClosedScreen
        status={result.status}
        score={
          result.score === null ? null : `${formatPoints(result.score)}/${view.settings.scale}`
        }
        title={view.title}
        drop={dropNotice}
        retake={view.retake}
        restarting={restarting}
        error={error}
        onNewExam={() => void newExam()}
        onExit={onExit}
      />
    );

  if (result)
    return (
      <div className="mx-auto grid max-w-md gap-4 py-8 text-center">
        <CheckCircle2 className="mx-auto text-green-600" size={48} />
        <h1 className="text-xl font-semibold">
          {result.status === "timeout" ? "Hết giờ, bài đã được nộp" : "Em đã nộp bài"}
        </h1>
        <p className="text-muted-foreground">{view.title}</p>
        {result.waiting && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Đang gửi bài về máy chủ… Em giữ trang này mở và kiểm tra kết nối mạng; gửi xong sẽ hiện
            “Đã gửi bài”.
          </p>
        )}
        {!result.waiting && <p className="text-sm font-medium text-green-700">Đã gửi bài.</p>}
        {result.score !== null && (
          <div className="rounded-lg border bg-card p-6">
            <div className="text-sm text-muted-foreground">Điểm</div>
            <div className="text-4xl font-bold">
              {formatPoints(result.score)}
              <span className="text-xl font-normal text-muted-foreground">
                /{view.settings.scale}
              </span>
            </div>
            {result.correctCount !== null && (
              <div className="mt-1 text-sm">
                Đúng hoàn toàn {result.correctCount}/{total} câu
              </div>
            )}
            <div className="mt-1 text-xs text-muted-foreground">{ATTEMPT_LABEL[result.status]}</div>
          </div>
        )}
        {view.settings.review === "immediate" && (
          <Button variant="outline" onClick={() => setReviewing(true)}>
            Xem lại bài làm và đáp án
          </Button>
        )}
        {(view.settings.review === "paper" || view.settings.review === "paper_then_key") && (
          <Button variant="outline" onClick={() => setReviewing(true)}>
            Xem lại bài làm
          </Button>
        )}
        {view.settings.review === "after_close" && (
          <p className="text-sm text-muted-foreground">
            Em xem lại đáp án được sau giờ đóng bài, trong mục Lịch sử làm bài.
          </p>
        )}
        <Button onClick={onExit}>Về trang bài được giao</Button>
        <Dialog open={reviewing} onOpenChange={setReviewing}>
          <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto text-left">
            {reviewing && <ReviewView token={token} attemptId={attemptId} />}
          </DialogContent>
        </Dialog>
      </div>
    );

  const q = questions.get(index);
  const current = answers[index] ?? null;
  const done = (i: number) => answerComplete(answers[i]);
  const canNext = index < total - 1 && index + 1 <= reached;
  const lowTime = left < 60_000;
  // the paper is hidden only once the silence counts as a lost connection for the server too: one
  // slow request must not take the question away while its clock is running
  const lost = offline && offlineSince !== null && Date.now() - offlineSince >= DROP_THRESHOLD_MS;

  return (
    <div
      // the phone browser must not translate the paper: it would freeze the text on screen
      translate="no"
      className="exam-sheet notranslate relative mx-auto grid max-w-6xl select-none gap-4 pb-14"
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      <style>{"@media print { body { display: none !important; } }"}</style>
      <ScreenShield active={active} />
      {offline && !lost && (
        <div className="fixed inset-x-0 top-2 z-40 mx-auto w-fit rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 shadow">
          Mạng yếu, đang kết nối lại… Em cứ làm bài tiếp.
        </div>
      )}
      {lost && (
        <Cover>
          <WifiOff className="mx-auto text-destructive" size={44} />
          <h2 className="text-xl font-semibold">Mất kết nối mạng</h2>
          <p>
            Đã mất {seconds(offlineSince ? Date.now() - offlineSince : 0)}. Đề được ẩn cho đến khi
            có mạng lại; câu trả lời đã chọn được lưu khi kết nối trở lại.
          </p>
          <p className="text-sm text-muted-foreground">
            Mất dưới {formatPoints(view.settings.network.shortMinutes)} phút thì được làm tiếp; lâu
            hơn sẽ phải làm đề mới.
          </p>
        </Cover>
      )}
      {!lost && away && (
        <Cover black>
          <ShieldAlert className="mx-auto text-destructive" size={44} />
          <h2 className="text-xl font-semibold">Em đã rời khỏi bài thi</h2>
          <p>
            {away.kind === "fullscreen_exit"
              ? "Em đã thoát chế độ toàn màn hình."
              : away.kind === "tab_hidden"
                ? "Em đã chuyển sang tab hoặc ứng dụng khác."
                : "Em đã mở bong bóng chat, thanh thông báo hoặc ứng dụng khác."}{" "}
            Đây là lần cảnh báo thứ {away.count ?? violations + 1}
            {` / ${view.settings.maxWarnings}`}. Quá {view.settings.maxWarnings} lần, bài sẽ bị thu.
          </p>
          <Button size="lg" onClick={comeBack}>
            Tiếp tục làm bài
          </Button>
        </Cover>
      )}
      {!lost && !away && needFullscreen && (
        <Cover>
          <Maximize className="mx-auto" size={44} />
          <h2 className="text-xl font-semibold">Bật toàn màn hình để làm bài</h2>
          <p className="text-sm text-muted-foreground">
            Bài thi phải làm ở chế độ toàn màn hình. Thoát toàn màn hình khi đang làm là một lần
            cảnh báo.
          </p>
          <Button size="lg" onClick={enterFullscreen}>
            <Maximize />
            Vào toàn màn hình
          </Button>
        </Cover>
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden opacity-[0.07]"
      >
        <div className="flex h-full flex-wrap content-start gap-x-16 gap-y-12 p-6 text-lg font-semibold [transform:rotate(-20deg)]">
          {Array.from({ length: 40 }, (_, i) => (
            <span key={i}>
              {studentName} · {studentUsername}
            </span>
          ))}
        </div>
      </div>
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 rounded-[14px] border bg-card px-4 py-3 shadow-sm">
        <BookOpen size={18} className="hidden shrink-0 text-primary sm:block" />
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          <div className="truncate font-semibold text-[color:var(--site-navy)]">{view.title}</div>
          <div className="text-xs text-muted-foreground">
            {studentName} · đã làm {answers.filter((a) => answerComplete(a)).length}/{total} câu
            {violations > 0 && (
              <span className="text-destructive">
                {" "}
                · cảnh báo {violations}/{view.settings.maxWarnings}
              </span>
            )}
          </div>
        </div>
        <span
          className={`hidden items-center gap-1.5 text-xs font-medium sm:flex ${offline ? "text-destructive" : "text-emerald-700"}`}
        >
          {offline ? <WifiOff size={14} /> : <Wifi size={14} />}
          {offline
            ? "Mất kết nối, đang thử lưu lại"
            : saving > 0
              ? "Đang lưu…"
              : "Đã lưu · kết nối ổn định"}
        </span>
        {station && !station.done && (
          <div
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-lg font-semibold ${station.leftMs < 5_000 ? "border-red-200 bg-red-50 text-red-700" : "border-amber-300 bg-amber-50 text-amber-800"}`}
            aria-live="polite"
            title="Thời gian còn lại của câu (ý) này"
          >
            <span className="font-sans text-xs font-medium">
              {stationStatement !== null ? `Ý ${STATEMENT_LETTERS[stationStatement]}` : "Câu này"}
            </span>
            {clock(station.leftMs)}
          </div>
        )}
        <div
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-lg font-semibold ${lowTime && !station ? "border-red-200 bg-red-50 text-red-700" : "border-primary/30 text-primary"} ${station ? "text-sm" : ""}`}
          aria-live="polite"
          title={station ? "Thời gian còn lại của cả bài" : undefined}
        >
          <Clock size={station ? 14 : 17} />
          {clock(left)}
        </div>
      </header>

      <div className={`grid gap-4 ${q?.media ? "lg:grid-cols-[1.15fr_1fr]" : ""}`}>
        {q?.media && (
          <section className="relative rounded-[14px] border bg-card p-3 shadow-sm">
            <div className="mb-2 text-xs font-semibold text-[color:var(--site-navy)]">Hình vẽ</div>
            <div className="exam-grid-bg grid min-h-72 place-items-center rounded-xl p-3">
              <QuestionMediaView media={q.media} />
            </div>
          </section>
        )}
        <article className="relative rounded-[14px] border bg-card p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <nav aria-label="Các câu" className="flex flex-wrap gap-1.5">
              {view.kinds.map((k, i) => {
                const locked = i > reached || (stationMode && i !== index);
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={locked}
                    onClick={() => setIndex(i)}
                    title={`${PART[k]} · câu ${numbers[i]}${locked ? " (chưa mở)" : ""}`}
                    className={`exam-circle ${i === index ? "border-primary bg-primary text-primary-foreground" : done(i) ? "border-emerald-300 bg-emerald-50 text-emerald-800" : locked ? "cursor-not-allowed bg-muted text-muted-foreground opacity-50" : ""}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </nav>
            <span className="status-pill bg-violet-50 text-violet-700">
              {PART[view.kinds[index] ?? "mcq"]}
            </span>
          </div>
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-orange-600">
            Câu {index + 1} / {total}
            <span className="ml-2 font-normal normal-case tracking-normal text-muted-foreground">
              · câu {numbers[index]} của {PART[view.kinds[index] ?? "mcq"]} (
              {formatPoints(view.points[index] ?? 0)} điểm)
            </span>
          </div>
          {!q ? (
            <p className="text-muted-foreground">Đang tải câu hỏi…</p>
          ) : (
            <div className="grid gap-3">
              <ProtectedMath text={q.stem} protect={highCopy} />
              {q.kind === "mcq" && (
                <div className="grid gap-2" role="radiogroup">
                  {q.options.map((o, i) => {
                    const chosen = current?.kind === "mcq" && current.choice === i;
                    return (
                      <button
                        key={i}
                        type="button"
                        role="radio"
                        aria-checked={chosen}
                        onClick={() => answer({ kind: "mcq", choice: i })}
                        className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition ${chosen ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted"}`}
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-sm font-semibold ${chosen ? "border-primary bg-primary text-primary-foreground" : ""}`}
                        >
                          {OPTION_LETTERS[i]}
                        </span>
                        <div className="min-w-0 flex-1">
                          <ProtectedMath text={o} protect={highCopy} />
                          <OptionMediaView media={q.optionMedia?.[i]} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              {q.kind === "tf" &&
                (() => {
                  const choices =
                    current?.kind === "tf" ? current.choices : [null, null, null, null];
                  // a statement opens once every statement before it has an answer
                  const opened = (i: number) =>
                    stationMode
                      ? i === stationStatement && index === stationIndex
                      : choices.slice(0, i).every((c) => c !== null);
                  const step = Math.min(tfStep, q.statements.length - 1);
                  const st = q.statements[step] ?? "";
                  return (
                    <div className="grid gap-2">
                      <nav aria-label="Các ý" className="flex gap-1.5">
                        {q.statements.map((_, i) => (
                          <button
                            key={i}
                            type="button"
                            disabled={!opened(i)}
                            aria-current={i === step}
                            onClick={() => setTfStep(i)}
                            title={opened(i) ? "" : "Trả lời ý trước để mở ý này"}
                            className={`h-8 min-w-8 rounded-md border px-2 text-sm font-semibold ${i === step ? "border-primary bg-primary text-primary-foreground" : choices[i] !== null && choices[i] !== undefined ? "border-emerald-300 bg-emerald-50 text-emerald-800" : opened(i) ? "hover:bg-muted" : "cursor-not-allowed bg-muted text-muted-foreground opacity-50"}`}
                          >
                            {STATEMENT_LETTERS[i]}
                          </button>
                        ))}
                      </nav>
                      <div
                        key={step}
                        className="flex flex-wrap items-start gap-2 rounded-md border p-3"
                      >
                        <span className="font-semibold">{STATEMENT_LETTERS[step]})</span>
                        {/* on a phone the statement has the whole width, the buttons go below */}
                        <div className="min-w-0 grow basis-[calc(100%-2.25rem)] sm:basis-0">
                          <ProtectedMath text={st} protect={highCopy} />
                          <OptionMediaView media={q.optionMedia?.[step]} />
                        </div>
                        <div className="flex w-full gap-2 sm:w-auto sm:gap-1">
                          {[true, false].map((v) => (
                            <button
                              key={String(v)}
                              type="button"
                              aria-pressed={choices[step] === v}
                              onClick={() => {
                                const next = [...choices];
                                next[step] = v;
                                answer({ kind: "tf", choices: next });
                                if (!stationMode && step < q.statements.length - 1)
                                  window.setTimeout(() => setTfStep(step + 1), 250);
                              }}
                              className={`flex-1 rounded-md border px-3 py-2 text-sm sm:flex-none sm:py-1 ${choices[step] === v ? (v ? "border-green-600 bg-green-600 text-white" : "border-red-600 bg-red-600 text-white") : "hover:bg-muted"}`}
                            >
                              {v ? "Đúng" : "Sai"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {stationMode
                          ? "Mỗi ý có thời gian riêng: hết giờ của ý, bài tự chuyển sang ý tiếp theo và ý đã qua không sửa lại được."
                          : "Các ý hiện lần lượt a, b, c, d: chọn Đúng hoặc Sai để mở ý tiếp theo. Bấm vào chữ cái để xem lại ý đã làm."}
                      </p>
                    </div>
                  );
                })()}
              {q.kind === "short" && (
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (shortDraft.trim()) answer({ kind: "short", text: shortDraft.trim() });
                  }}
                >
                  <Input
                    className="w-48 font-mono text-lg"
                    inputMode="decimal"
                    maxLength={50}
                    placeholder="Nhập đáp án"
                    value={shortDraft}
                    onChange={(e) => setShortDraft(e.target.value)}
                  />
                  <Button
                    type="submit"
                    variant={
                      current?.kind === "short" &&
                      current.text === shortDraft.trim() &&
                      shortDraft.trim()
                        ? "outline"
                        : "default"
                    }
                  >
                    {current?.kind === "short" &&
                    current.text === shortDraft.trim() &&
                    shortDraft.trim()
                      ? "Đã xác nhận"
                      : "Xác nhận"}
                  </Button>
                  <span className="w-full text-xs text-muted-foreground">
                    Số thập phân dùng dấu phẩy hoặc dấu chấm đều được; không dùng dấu ngăn cách hàng
                    nghìn.
                  </span>
                </form>
              )}
            </div>
          )}
          <p className="mt-4 flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-[11px] text-muted-foreground">
            <LockKeyhole size={12} />
            {stationMode
              ? "Chạy trạm: hết giờ của câu, bài tự chuyển sang câu tiếp theo; câu đã qua không sửa lại được."
              : "Làm lần lượt từng câu, không bỏ qua câu hỏi."}
          </p>
        </article>
      </div>

      {stationMode ? (
        <div className="flex items-center gap-3 rounded-[14px] border bg-card p-3 text-sm shadow-sm">
          <Clock size={16} className="shrink-0 text-amber-700" />
          <span className="min-w-0 flex-1">
            {station && !station.done
              ? `Câu ${index + 1}/${total}${stationStatement !== null ? `, ý ${STATEMENT_LETTERS[stationStatement]}` : ""}: tự chuyển sau ${clock(station.leftMs)}.`
              : "Đã hết các câu, bài đang được nộp…"}{" "}
            {index === total - 1 && "Đây là câu cuối, hết giờ bài tự nộp."}
            {/* why the button does not work: a phone shows no tooltip */}
            {station && !station.done && (
              <span className="block text-xs text-muted-foreground" aria-live="polite">
                {skipping === station.stepNo
                  ? skipSlow
                    ? "Mạng chậm, đang thử chuyển lại…"
                    : "Đang chuyển…"
                  : !stepReady
                    ? q?.kind === "short"
                      ? "Nhập đáp án để sang tiếp."
                      : "Chọn đáp án để sang tiếp."
                    : "Bấm nút bên cạnh để sang tiếp ngay."}
              </span>
            )}
          </span>
          {station && !station.done && (
            <Button
              disabled={skipping === station.stepNo || !stepReady}
              title={
                stepReady
                  ? "Sang câu (ý) sau ngay; câu (ý) này không quay lại sửa được nữa"
                  : "Trả lời câu (ý) này rồi mới sang tiếp được"
              }
              onClick={() => void skipStep()}
            >
              {station.stepNo >= stationStepCount - 1 ? (
                <>
                  <Send />
                  Nộp bài
                </>
              ) : (
                <>
                  {stationStatement !== null && stationStatement < 3
                    ? "Sang ý tiếp"
                    : "Sang câu tiếp"}
                  <ArrowRight />
                </>
              )}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-[14px] border bg-card p-3 shadow-sm">
          <Button variant="outline" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            <ArrowLeft />
            Quay lại
          </Button>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{
                width: `${Math.round((answers.filter((a) => answerComplete(a)).length / Math.max(1, total)) * 100)}%`,
              }}
            />
          </div>
          {index < total - 1 ? (
            <Button
              disabled={!canNext}
              onClick={() => setIndex(index + 1)}
              title={canNext ? "" : "Trả lời câu này để sang câu tiếp"}
            >
              Câu tiếp theo
              <ArrowRight />
            </Button>
          ) : (
            <Button disabled={!done(index)} onClick={() => setConfirmSubmit(true)}>
              <Send />
              Nộp bài
            </Button>
          )}
        </div>
      )}
      {error && <p className="error-note">{error}</p>}

      <Dialog open={editWarning} onOpenChange={setEditWarning}>
        <DialogContent>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <ShieldAlert />
            Bài thi có dấu hiệu gian lận
          </DialogTitle>
          <DialogDescription>
            Em đã sửa đáp án của nhiều câu sau khi làm xong. Nếu tiếp tục sửa, lượt làm này sẽ bị
            hủy và em phải làm lại một đề mới từ đầu.
          </DialogDescription>
          <div className="flex justify-end">
            <Button onClick={() => setEditWarning(false)}>Tôi đã hiểu</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!dropNotice && dropNotice.outcome === "continue"}
        onOpenChange={(o) => !o && setDropNotice(null)}
      >
        <DialogContent>
          <DialogTitle className="flex items-center gap-2">
            <Wifi />
            Đã kết nối lại
          </DialogTitle>
          <DialogDescription>
            {dropNotice &&
              `Em bị mất kết nối ${seconds(dropNotice.durationMs)} (lần thứ ${dropNotice.dropNumber}). Em được làm tiếp bài; thời gian làm bài vẫn chạy trong lúc mất mạng.`}
          </DialogDescription>
          <div className="flex justify-end">
            <Button onClick={() => setDropNotice(null)}>Làm tiếp</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmSubmit} onOpenChange={setConfirmSubmit}>
        <DialogContent>
          <DialogTitle>Nộp bài?</DialogTitle>
          <DialogDescription>
            Em đã làm {answers.filter((a) => answerComplete(a)).length}/{total} câu, còn{" "}
            {clock(left)}. Sau khi nộp không sửa được nữa.
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmSubmit(false)}>
              Làm tiếp
            </Button>
            <Button
              onClick={() => {
                setConfirmSubmit(false);
                void finish();
              }}
            >
              Nộp bài
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Cover({ children, black = false }: { children: React.ReactNode; black?: boolean }) {
  return (
    <div
      role="alertdialog"
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${black ? "bg-black" : "bg-background/95"}`}
    >
      <div className="grid max-w-md gap-3 rounded-lg border bg-card p-6 text-center shadow-lg">
        {children}
      </div>
    </div>
  );
}

const CLOSED_TITLE: Partial<Record<AttemptView["status"], string>> = {
  violation: "Bài đã bị thu do vi phạm",
  cancelled_network: "Lượt làm bị hủy do mất kết nối",
  cancelled_edit: "Lượt làm bị hủy do sửa đáp án",
};

function ClosedScreen({
  status,
  score,
  title,
  drop,
  retake,
  restarting,
  error,
  onNewExam,
  onExit,
}: {
  status: AttemptView["status"];
  score: string | null;
  title: string;
  drop: DropInfo | null;
  retake: AttemptView["retake"];
  restarting: boolean;
  error: string;
  onNewExam: () => void;
  onExit: () => void;
}) {
  return (
    <div className="mx-auto grid max-w-md gap-4 py-8 text-center">
      <ShieldAlert className="mx-auto text-destructive" size={48} />
      <h1 className="text-xl font-semibold">{CLOSED_TITLE[status] ?? "Bài làm đã kết thúc"}</h1>
      <p className="text-muted-foreground">{title}</p>
      <div className="rounded-lg border bg-card p-4 text-sm">
        {status === "cancelled_network" && drop && (
          <p>
            Em mất kết nối {seconds(drop.durationMs)} (lần thứ {drop.dropNumber}):{" "}
            {DROP_OUTCOME_LABEL[drop.outcome].toLowerCase()}.
          </p>
        )}
        {status === "cancelled_network" && !drop && (
          <p>Em mất kết nối quá lâu hoặc quá nhiều lần.</p>
        )}
        {status === "cancelled_edit" && (
          <p>
            Em đã sửa đáp án quá nhiều câu sau khi làm xong. Lượt này bị hủy và tính vào số lần làm.
          </p>
        )}
        {status === "violation" && (
          <p>
            Em đã rời khỏi bài thi quá số lần cho phép. Bài đã được thu và chấm điểm
            {score && `: ${score} điểm`}.
          </p>
        )}
        {retake?.allowed ? (
          <p className="mt-2 font-medium">Em được làm lại một đề mới, đủ thời gian làm bài.</p>
        ) : (
          retake?.reason && <p className="mt-2 font-medium">{retake.reason}.</p>
        )}
      </div>
      {error && <p className="error-note">{error}</p>}
      {retake?.allowed && (
        <Button size="lg" disabled={restarting} onClick={onNewExam}>
          <RotateCcw />
          {restarting ? "Đang chuẩn bị đề…" : "Làm đề mới"}
        </Button>
      )}
      <Button variant="outline" onClick={onExit}>
        Về trang bài được giao
      </Button>
    </div>
  );
}
