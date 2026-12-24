// Taking the pictures of a class's papers on the phone: one shot is one student's paper and the
// camera moves on to the next name; whoever wrote more gets "Thêm trang".
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, RotateCcw, X } from "lucide-react";
import { shrink, type Photo } from "./photos";

/** A frame to fill: a student of the class, or just the next paper when there is no class. */
export interface Frame {
  key: string;
  name: string;
  pages: number;
}
export const MOST_PAGES = 12;

export function CameraCapture({
  frames,
  start,
  onShot,
  onUndo,
  onClose,
}: {
  /** every student with the pages they have; without a class it grows by one after each paper */
  frames: Frame[];
  /** whose frame to begin with; adding: more pages for a paper that has some */
  start: { key: string; adding: boolean };
  onShot: (key: string, photo: Photo) => void;
  /** takes the last page of that frame away */
  onUndo: (key: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(start.key);
  /** one more page for a student who has some: afterwards back to where the class was */
  const [adding, setAdding] = useState(start.adding);
  const [last, setLast] = useState<{ key: string; url: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Trình duyệt này không mở được camera. Hãy dùng nút Chọn ảnh.");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: "environment", width: { ideal: 3840 }, height: { ideal: 2160 } },
        audio: false,
      })
      .then((s) => {
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
      })
      .catch(() =>
        setError(
          "Không mở được camera. Hãy cho phép trang dùng camera (biểu tượng cạnh địa chỉ web), hoặc dùng nút Chọn ảnh.",
        ),
      );
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const at = Math.max(
    0,
    frames.findIndex((f) => f.key === now),
  );
  const frame = frames[at];
  const lastFrame = last && frames.find((f) => f.key === last.key);
  const missing = frames.filter((f) => !f.pages).length;
  /** the next one without a paper, after this one and then from the top */
  const nextOf = (key: string) => {
    const i = frames.findIndex((f) => f.key === key);
    return [...frames.slice(i + 1), ...frames.slice(0, i)].find((f) => !f.pages)?.key ?? key;
  };
  const go = (key: string | undefined) => {
    if (!key) return;
    setNow(key);
    setAdding(false);
  };
  const full = !!frame && frame.pages >= MOST_PAGES;
  // a frame that has pages is only added to on purpose
  const has = !!frame && frame.pages > 0 && !adding;

  const shoot = async () => {
    const v = video.current;
    if (!v?.videoWidth || busy || !frame || full || has) return;
    setBusy(true);
    try {
      const p = await shrink(v, v.videoWidth, v.videoHeight);
      navigator.vibrate?.(30);
      onShot(frame.key, p);
      setLast({ key: frame.key, url: p.url });
      setNow(nextOf(frame.key));
      setAdding(false);
    } catch {
      setError("Chưa chụp được, hãy bấm lại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="camera-screen" role="dialog" aria-label="Chụp bài làm">
      <div className="flex items-center gap-1 p-2">
        <button type="button" className="p-2" aria-label="Đóng camera" onClick={onClose}>
          <X />
        </button>
        <button
          type="button"
          className="p-2 disabled:opacity-30"
          aria-label="Em trước"
          disabled={at <= 0}
          onClick={() => go(frames[at - 1]?.key)}
        >
          <ChevronLeft />
        </button>
        <select
          aria-label="Đang chụp bài của"
          className="min-w-0 flex-1 rounded-md bg-white/10 px-2 py-2 text-center font-semibold [&>option]:text-black"
          value={frame?.key ?? ""}
          onChange={(e) => go(e.target.value)}
        >
          {frames.map((f, i) => (
            <option key={f.key} value={f.key}>
              {i + 1}. {f.name}
              {f.pages > 0 ? ` (${f.pages} trang)` : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="p-2 disabled:opacity-30"
          aria-label="Em sau (em này vắng)"
          disabled={at >= frames.length - 1}
          onClick={() => go(frames[at + 1]?.key)}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="relative min-h-0">
        <video ref={video} playsInline muted />
        {error && (
          <p role="alert" className="absolute inset-x-4 top-4 rounded-md bg-red-700 p-3 text-sm">
            {error}
          </p>
        )}
        {adding && !error && (
          <p className="absolute inset-x-4 top-3 rounded-md bg-blue-700 p-2 text-center text-sm">
            Chụp trang {(frame?.pages ?? 0) + 1} của {frame?.name}
          </p>
        )}
        {has && !error && (
          <div className="absolute inset-x-4 top-3 flex items-center gap-3 rounded-md bg-slate-800 p-2 text-sm">
            <span className="flex-1">
              {missing ? `Em này đã có ${frame.pages} trang.` : "Cả lớp đã có bài."}
            </span>
            {!full && (
              <button
                type="button"
                className="rounded bg-blue-600 px-3 py-1.5 font-semibold"
                onClick={() => setAdding(true)}
              >
                Thêm trang
              </button>
            )}
          </div>
        )}
      </div>
      <div className="grid gap-3 p-4">
        <div className="flex min-h-24 flex-wrap items-center gap-2 text-sm" aria-live="polite">
          {last && lastFrame ? (
            <>
              <img src={last.url} alt="" className="h-12 w-12 rounded border object-cover" />
              <span className="min-w-0 flex-1 basis-[70%]">
                <b className="block truncate">{lastFrame.name}</b>
                {lastFrame.pages > 0 ? `đã có ${lastFrame.pages} trang` : "đang gửi…"}
              </span>
              <button
                type="button"
                className="flex flex-1 items-center justify-center gap-1 rounded-md bg-white/15 px-2.5 py-2"
                onClick={() => {
                  onUndo(last.key);
                  setNow(last.key);
                  setAdding(lastFrame.pages > 1);
                  setLast(null);
                }}
              >
                <RotateCcw size={16} />
                Chụp lại
              </button>
              <button
                type="button"
                className="flex flex-1 items-center justify-center gap-1 rounded-md bg-blue-600 px-2.5 py-2 font-semibold disabled:opacity-40"
                disabled={lastFrame.pages >= MOST_PAGES}
                onClick={() => {
                  setNow(last.key);
                  setAdding(true);
                }}
              >
                <Plus size={16} />
                Thêm trang
              </button>
            </>
          ) : (
            <span className="text-white/70">
              Mỗi em 1 trang, chụp xong tự sang em tiếp theo. Em viết nhiều hơn thì bấm Thêm trang.
            </span>
          )}
        </div>
        <button
          type="button"
          className="camera-shot justify-self-center disabled:opacity-40"
          aria-label="Chụp"
          disabled={busy || full || has}
          onClick={() => void shoot()}
        />
      </div>
    </div>
  );
}
