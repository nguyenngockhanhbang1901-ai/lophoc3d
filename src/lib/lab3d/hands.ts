// Browser only: finding hands in the camera picture with Google's MediaPipe. The library and its
// model are fetched from outside only when the teacher turns the camera on (never bundled: the
// site's server must not carry them) and run in a worker, apart from the drawing. The pictures
// never leave the computer.
import type { Hand } from "./gesture";

const VERSION = "1.5.0";
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

/** What the worker runs. Kept as text, so that no build step ever sees the library. */
const WORKER = `
let finder = null;
async function start() {
  const { FilesetResolver, HandLandmarker } = await import(${JSON.stringify(`${LIB}/vision_bundle.mjs`)});
  const files = await FilesetResolver.forVisionTasks(${JSON.stringify(`${LIB}/wasm`)}, true);
  const make = (delegate) => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: ${JSON.stringify(MODEL)}, delegate },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  try { finder = await make("GPU"); } catch (e) { finder = await make("CPU"); }
}
self.onmessage = async (e) => {
  if (e.data === "start") {
    try { await start(); self.postMessage({ ready: true }); }
    catch (err) { self.postMessage({ error: String((err && err.message) || err) }); }
    return;
  }
  const { picture, at } = e.data;
  let hands = [];
  try { hands = finder ? finder.detectForVideo(picture, at).landmarks : []; } catch (err) { /* this picture is skipped */ }
  picture.close();
  self.postMessage({ hands: hands.map((h) => h.map((p) => ({ x: p.x, y: p.y, z: p.z }))) });
};
`;

export interface HandCamera {
  stop: () => void;
}
const WHY: Record<string, string> = {
  NotAllowedError:
    "Trình duyệt chưa được phép dùng camera. Bấm biểu tượng ổ khóa cạnh địa chỉ web để cho phép.",
  NotFoundError: "Máy này không có camera.",
  NotReadableError: "Camera đang được ứng dụng khác dùng.",
};

/** Turns the camera on and tells the hands it sees, about 15 times a second. */
export async function watchHands(
  video: HTMLVideoElement,
  tell: (hands: Hand[], ratio: number) => void,
  status: (text: string) => void,
  /** switched off again while it was still starting */
  off?: AbortSignal,
): Promise<HandCamera> {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error("Trình duyệt này không mở được camera.");
  status("Đang mở camera…");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      audio: false,
    });
  } catch (e) {
    throw new Error(WHY[(e as Error).name] ?? "Không mở được camera.");
  }
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const url = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
  const worker = new Worker(url, { type: "module" });
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    worker.terminate();
    URL.revokeObjectURL(url);
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  const early = () => {
    if (off?.aborted) throw new Error("");
  };
  try {
    early();
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    status("Đang tải phần nhận bàn tay (lần đầu khoảng 20 MB)…");
    early();
    await new Promise<void>((done, fail) => {
      off?.addEventListener("abort", () => fail(new Error("")), { once: true });
      const late = setTimeout(
        () => fail(new Error("Tải phần nhận bàn tay quá lâu, hãy kiểm tra mạng.")),
        90_000,
      );
      worker.onerror = () => {
        clearTimeout(late);
        fail(new Error("Trình duyệt này không chạy được phần nhận bàn tay."));
      };
      worker.onmessage = (e: MessageEvent<{ ready?: boolean; error?: string }>) => {
        clearTimeout(late);
        if (e.data.ready) done();
        else fail(new Error("Không tải được phần nhận bàn tay, hãy kiểm tra mạng rồi thử lại."));
      };
      worker.postMessage("start");
    });
  } catch (e) {
    stop();
    throw e;
  }
  status("");
  const GAP = 66;
  let sent = 0;
  async function next() {
    if (stopped) return;
    if (document.hidden || video.readyState < 2) {
      timer = setTimeout(() => void next(), 300);
      return;
    }
    sent = performance.now();
    try {
      const picture = await createImageBitmap(video);
      worker.postMessage({ picture, at: sent }, [picture]);
    } catch {
      timer = setTimeout(() => void next(), GAP);
    }
  }
  worker.onerror = null;
  worker.onmessage = (e: MessageEvent<{ hands?: Hand[] }>) => {
    if (stopped) return;
    tell(e.data.hands ?? [], video.videoWidth / (video.videoHeight || 1) || 4 / 3);
    // a slow computer simply sees fewer pictures
    timer = setTimeout(() => void next(), Math.max(0, GAP - (performance.now() - sent)));
  };
  void next();
  return { stop };
}
