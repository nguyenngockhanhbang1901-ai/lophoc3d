// Taking the pictures of a class's papers on the phone: a few pages for one student, then the next.
import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "../ui/button";
import { shrink, type Photo } from "./photos";

const MOST = 12;

export function CameraCapture({
  first,
  onPaper,
  onClose,
}: {
  /** number of the first paper taken now */
  first: number;
  onPaper: (pages: Photo[]) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [pages, setPages] = useState<Photo[]>([]);
  const [count, setCount] = useState(0);
  const [single, setSingle] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Trình duyệt này không mở được camera. Hãy dùng nút Chọn ảnh hoặc PDF.");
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
          "Không mở được camera. Hãy cho phép trang dùng camera (biểu tượng cạnh địa chỉ web), hoặc dùng nút Chọn ảnh hoặc PDF.",
        ),
      );
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const send = (list: Photo[]) => {
    if (!list.length) return;
    onPaper(list);
    setPages([]);
    setCount((c) => c + 1);
  };
  const shoot = async () => {
    const v = video.current;
    if (!v?.videoWidth || busy || pages.length >= MOST) return;
    setBusy(true);
    try {
      const p = await shrink(v, v.videoWidth, v.videoHeight);
      navigator.vibrate?.(30);
      if (single) send([p]);
      else setPages((l) => [...l, p]);
    } catch {
      setError("Chưa chụp được, hãy bấm lại.");
    } finally {
      setBusy(false);
    }
  };
  const leave = () => {
    send(pages);
    onClose();
  };

  return (
    <div className="camera-screen" role="dialog" aria-label="Chụp bài làm">
      <div className="flex items-center gap-2 p-3">
        <button type="button" className="p-1" aria-label="Đóng camera" onClick={leave}>
          <X />
        </button>
        <p className="flex-1 text-center font-semibold">
          Bài thứ {first + count}
          {pages.length > 0 && `, ${pages.length} trang`}
        </p>
        <span className="w-8" />
      </div>
      <div className="relative min-h-0">
        <video ref={video} playsInline muted />
        {error && (
          <p role="alert" className="absolute inset-x-4 top-4 rounded-md bg-red-700 p-3 text-sm">
            {error}
          </p>
        )}
      </div>
      <div className="grid gap-3 p-4">
        {pages.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pt-2">
            {pages.map((p, i) => (
              <span key={p.url} className="relative shrink-0">
                <img src={p.url} alt={`Trang ${i + 1}`} className="h-16 rounded border" />
                <button
                  type="button"
                  aria-label={`Bỏ trang ${i + 1}`}
                  className="absolute -right-2 -top-2 rounded-full bg-white p-0.5 text-black"
                  onClick={() => setPages((l) => l.filter((x) => x !== p))}
                >
                  <X size={14} />
                </button>
              </span>
            ))}
          </div>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={single}
            onChange={(e) => {
              setSingle(e.target.checked);
              if (e.target.checked) send(pages);
            }}
          />
          Mỗi em 1 trang: chụp xong tự sang em tiếp theo
        </label>
        <div className="flex items-center justify-between gap-3">
          <span className="flex w-28 items-center gap-1 text-sm">
            {!single && pages.length > 0 && (
              <>
                <Plus size={16} />
                Chụp thêm trang
              </>
            )}
          </span>
          <button
            type="button"
            className="camera-shot"
            aria-label="Chụp"
            disabled={busy || pages.length >= MOST}
            onClick={() => void shoot()}
          />
          <Button className="w-28" disabled={!pages.length} onClick={() => send(pages)}>
            Em tiếp theo
          </Button>
        </div>
      </div>
    </div>
  );
}
