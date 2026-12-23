// The phone as the lesson's remote: next and back, notes, timer, names, a laser pad, and the
// camera that reads the answer cards. No sign-in: the QR code's key is the only way in.
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Dices,
  Presentation,
  Timer,
  Vote,
  Zap,
} from "lucide-react";
import { readCards, type Letter } from "@/lib/slides/cards";
import { clockText } from "@/lib/slides/ink";
import {
  isShowKey,
  linkPhone,
  type LinkStatus,
  type ShowCommand,
  type ShowLink,
  type ShowState,
} from "@/lib/slides/show-link";
import { MathText } from "../MathText";
import { Button } from "../ui/button";

export function ShowRemote({ showKey }: { showKey: string }) {
  const link = useRef<ShowLink | null>(null);
  const [status, setStatus] = useState<LinkStatus>("connecting");
  const [state, setState] = useState<ShowState | null>(null);
  const [ended, setEnded] = useState(false);
  const [laser, setLaser] = useState(false);
  const [timers, setTimers] = useState(false);
  const [now, setNow] = useState(Date.now());
  const ok = isShowKey(showKey);
  useEffect(() => {
    if (!ok) return;
    const l = linkPhone(
      showKey,
      (m) => {
        if (m?.kind === "state") {
          setState(m.state);
          setEnded(false);
        } else if (m?.kind === "ended") setEnded(true);
      },
      setStatus,
    );
    link.current = l;
    return () => {
      link.current = null;
      l.close();
    };
  }, [showKey, ok]);
  const send = useCallback(
    (command: ShowCommand) => link.current?.send({ kind: "command", command }),
    [],
  );
  // ask until the show answers, and again when the phone is picked up after a while
  useEffect(() => {
    if (status !== "on" || ended) return;
    send({ do: "hello" });
    const t = window.setInterval(() => !state && send({ do: "hello" }), 2000);
    const wake = () => document.visibilityState === "visible" && send({ do: "hello" });
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [status, state, send, ended]);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, []);
  // the phone must not go dark in the teacher's hand
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      void (navigator as { wakeLock?: { request: (t: "screen") => Promise<typeof lock> } }).wakeLock
        ?.request("screen")
        .then((l) => (lock = l))
        .catch(() => undefined);
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  const note = (text: string) => (
    <main className="grid min-h-dvh place-items-center bg-slate-900 p-6 text-center text-white">
      <p className="max-w-xs text-lg">{text}</p>
    </main>
  );
  if (!ok) return note("Hãy quét mã QR trên màn hình trình chiếu để điều khiển bài giảng.");
  if (ended) return note("Buổi trình chiếu đã kết thúc.");
  if (!state)
    return note(
      status === "off"
        ? "Chưa nối được, hãy kiểm tra mạng của điện thoại."
        : "Đang nối với màn hình trình chiếu…",
    );
  const left = state.timerEnd ? (state.timerEnd - now) / 1000 : null;
  const small = "min-w-0 !px-1 h-14 flex-1 flex-col gap-0.5 text-xs [&_svg]:size-5";
  return (
    <main className="flex min-h-dvh select-none flex-col gap-3 bg-slate-900 p-3 text-white">
      <header className="flex items-center justify-between text-sm">
        <b>
          Slide {state.slide + 1}/{state.count}
        </b>
        {left !== null && (
          <span className={`font-mono text-lg ${left <= 0 ? "text-red-400" : ""}`}>
            {clockText(left)}
          </span>
        )}
        <span className={status === "on" ? "text-emerald-400" : "text-amber-300"}>
          {status === "on" ? "● Đã nối" : "● Đang nối lại"}
        </span>
      </header>
      {state.vote ? (
        <CardCamera seen={state.vote.seen} size={state.vote.cards} send={send} />
      ) : laser ? (
        <LaserPad send={send} />
      ) : (
        <section className="flex-1 overflow-y-auto rounded-xl bg-slate-800 p-4">
          <p className="text-lg font-semibold">
            <MathText text={state.title || "(Slide không có chữ)"} />
          </p>
          {state.next && (
            <p className="mt-1 text-sm text-slate-400">
              Tiếp theo: <MathText text={state.next} />
            </p>
          )}
          {state.notes && (
            <p className="mt-4 whitespace-pre-wrap border-t border-slate-700 pt-3 text-base">
              <MathText text={state.notes} />
            </p>
          )}
        </section>
      )}
      <div className="flex gap-2">
        <Button
          variant={laser ? "default" : "secondary"}
          className={small}
          disabled={!!state.vote}
          onClick={() => {
            setLaser((v) => !v);
            send({ do: "laser", at: null });
          }}
        >
          <Zap />
          Laser
        </Button>
        <Button
          variant={state.board ? "default" : "secondary"}
          className={small}
          onClick={() => send({ do: "board", on: !state.board })}
        >
          <Presentation />
          Bảng
        </Button>
        <Button
          variant={timers ? "default" : "secondary"}
          className={small}
          onClick={() => setTimers((v) => !v)}
        >
          <Timer />
          Giờ
        </Button>
        <Button variant="secondary" className={small} onClick={() => send({ do: "call" })}>
          <Dices />
          Gọi tên
        </Button>
        <Button
          variant={state.vote ? "default" : "secondary"}
          className={small}
          onClick={() => send({ do: "vote", on: !state.vote })}
        >
          <Vote />
          Quét thẻ
        </Button>
      </div>
      {timers && (
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 5, 10].map((m) => (
            <Button
              key={m}
              variant="secondary"
              className="flex-1"
              onClick={() => {
                send({ do: "timer", seconds: m * 60 });
                setTimers(false);
              }}
            >
              {m} phút
            </Button>
          ))}
          <Button
            variant="secondary"
            onClick={() => {
              send({ do: "timer-off" });
              setTimers(false);
            }}
          >
            Tắt
          </Button>
        </div>
      )}
      <div className="grid grid-cols-[1fr_2fr] gap-3">
        <Button
          variant="secondary"
          className="h-24 [&_svg]:size-9"
          aria-label="Lùi"
          onClick={() => send({ do: "prev" })}
        >
          <ChevronLeft />
        </Button>
        <Button
          className="h-24 text-xl [&_svg]:size-9"
          disabled={state.at >= state.last}
          onClick={() => send({ do: "next" })}
        >
          Tiếp
          <ChevronRight />
        </Button>
      </div>
    </main>
  );
}

function LaserPad({ send }: { send: (c: ShowCommand) => void }) {
  const last = useRef(0);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture?.(e.pointerId);
    // the channel takes only so many messages a second
    if (Date.now() - last.current < 70) return;
    last.current = Date.now();
    const b = e.currentTarget.getBoundingClientRect();
    const at = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    send({
      do: "laser",
      at: [at((e.clientX - b.left) / b.width), at((e.clientY - b.top) / b.height)],
    });
  };
  const off = () => {
    last.current = 0;
    send({ do: "laser", at: null });
  };
  useEffect(() => () => send({ do: "laser", at: null }), [send]);
  return (
    <div className="grid flex-1 place-items-center">
      <div
        className="grid aspect-video w-full touch-none place-items-center rounded-xl border-2 border-dashed border-red-400 bg-slate-800 text-slate-400"
        onPointerDown={move}
        onPointerMove={(e) => e.buttons && move(e)}
        onPointerUp={off}
        onPointerCancel={off}
      >
        Rê ngón tay ở đây để chỉ lên slide
      </div>
    </div>
  );
}

/** Reads the cards several times a second; a card counts once two pictures agree on its letter. */
function CardCamera({
  seen,
  size,
  send,
}: {
  seen: number[];
  size: number;
  send: (c: ShowCommand) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const marks = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let stop = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    const canvas = document.createElement("canvas");
    const before = new Map<number, Letter>();
    const sent = new Map<number, Letter>();
    const tick = () => {
      const v = video.current;
      if (stop || !v) return;
      if (v.videoWidth) {
        const scale = Math.min(1, 1920 / Math.max(v.videoWidth, v.videoHeight));
        const w = Math.round(v.videoWidth * scale);
        const h = Math.round(v.videoHeight * scale);
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(v, 0, 0, w, h);
          const px = ctx.getImageData(0, 0, w, h).data;
          const data = new Uint8Array(w * h);
          for (let i = 0; i < data.length; i++)
            data[i] = (px[i * 4]! * 77 + px[i * 4 + 1]! * 150 + px[i * 4 + 2]! * 29) >> 8;
          const cards = readCards({ data, width: w, height: h });
          const fresh: Record<number, Letter> = {};
          for (const c of cards) {
            if (before.get(c.no) === c.letter && sent.get(c.no) !== c.letter) {
              sent.set(c.no, c.letter);
              fresh[c.no] = c.letter;
            }
            before.set(c.no, c.letter);
          }
          if (Object.keys(fresh).length) {
            send({ do: "cards", answers: fresh });
            navigator.vibrate?.(30);
          }
          const m = marks.current;
          const g = m?.getContext("2d");
          if (m && g) {
            m.width = w;
            m.height = h;
            g.lineWidth = Math.max(3, w / 300);
            g.font = `bold ${Math.round(w / 38)}px sans-serif`;
            for (const c of cards) {
              const done = sent.has(c.no);
              g.strokeStyle = g.fillStyle = done ? "#22c55e" : "#facc15";
              g.beginPath();
              c.corners.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
              g.closePath();
              g.stroke();
              if (done) g.fillText("✓", c.corners[0]![0], c.corners[0]![1] - 6);
            }
          }
        }
      }
      timer = window.setTimeout(tick, 120);
    };
    navigator.mediaDevices
      ?.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      })
      .then((s) => {
        stream = s;
        if (stop || !video.current) return s.getTracks().forEach((t) => t.stop());
        video.current.srcObject = s;
        void video.current.play().catch(() => undefined);
        tick();
      })
      .catch(() =>
        setError("Không mở được camera. Hãy cho phép trang này dùng camera rồi thử lại."),
      );
    return () => {
      stop = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [send, turn]);
  return (
    <section className="relative flex-1 overflow-hidden rounded-xl bg-black">
      <video
        ref={video}
        playsInline
        muted
        className="absolute inset-0 h-full w-full object-contain"
      />
      <canvas ref={marks} className="absolute inset-0 h-full w-full object-contain" />
      <p className="absolute left-2 top-2 rounded-full bg-black/60 px-3 py-1 text-sm">
        <Camera size={14} className="mr-1 inline" />
        Đã quét {seen.filter((n) => n <= size).length}/{size}
      </p>
      <Button
        size="sm"
        variant="secondary"
        className="absolute right-2 top-2"
        onClick={() => setTurn((n) => n + 1)}
      >
        Quét lại
      </Button>
      {error && (
        <p className="absolute inset-x-4 top-1/3 rounded-lg bg-red-900/90 p-3 text-center">
          {error}
        </p>
      )}
      <p className="absolute inset-x-0 bottom-2 text-center text-xs text-slate-300">
        Lia điện thoại chậm qua cả lớp. Khung xanh là đã nhận.
      </p>
    </section>
  );
}
