// The camera of "xoay hình bằng tay": a small mirror picture, and the hands told to the stage. The
// pictures stay on this computer; the part that finds hands is only fetched when it is turned on.
import { useEffect, useRef, useState } from "react";
import { handTracker, type Move } from "@/lib/lab3d/gesture";
import { watchHands } from "@/lib/lab3d/hands";

export function HandCam({
  onMove,
  onFail,
}: {
  onMove: (m: Move) => void;
  onFail: (why: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState("Đang mở camera…");
  const [seen, setSeen] = useState<{ hands: number; hold: number }>({ hands: 0, hold: 0 });
  const told = useRef({ onMove, onFail });
  told.current = { onMove, onFail };
  useEffect(() => {
    const off = new AbortController();
    let stop: (() => void) | undefined;
    const track = handTracker();
    watchHands(
      video.current!,
      (hands, ratio) => {
        const m = track(hands, ratio);
        told.current.onMove(m);
        setSeen((s) =>
          s.hands === hands.length && s.hold === m.holding
            ? s
            : { hands: hands.length, hold: m.holding },
        );
      },
      (t) => !off.signal.aborted && setStatus(t),
      off.signal,
    )
      .then((c) => {
        if (off.signal.aborted) c.stop();
        else stop = c.stop;
      })
      .catch((e: Error) => {
        if (!off.signal.aborted) told.current.onFail(e.message || "Không bật được camera");
      });
    return () => {
      off.abort();
      stop?.();
    };
  }, []);
  return (
    <div className={`lab-eye ${seen.hold ? "hold" : ""}`} data-hold={seen.hold}>
      <video ref={video} muted playsInline aria-label="Hình camera" />
      <p role="status">
        {status ||
          (seen.hold === 2
            ? "Hai nắm tay: phóng to, thu nhỏ"
            : seen.hold === 1
              ? "Đang xoay hình"
              : seen.hands
                ? "Thấy tay. Nắm lại để giữ hình"
                : "Đưa tay vào trước camera")}
      </p>
    </div>
  );
}
