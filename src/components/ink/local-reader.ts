// Browser only: the teacher's own reading model, run on this computer with transformers.js (WebGPU
// when the browser has it, otherwise WebAssembly). Its files are downloaded once from where the
// teacher keeps them and stay in the browser's cache, so it then reads without a network and
// without any API. Nothing read here leaves the computer.
import { cropOf } from "@/lib/ink/ink";
import { findLines, HF, type Box, type InkModel } from "@/lib/ink/model";

/** Loaded in the browser from the CDN, never bundled: the site's server must not carry it. */
const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0/dist/transformers.min.js";
type Lib = {
  pipeline: (task: string, model: string, options: unknown) => Promise<unknown>;
  RawImage: { fromCanvas: (c: OffscreenCanvas) => unknown };
};
let lib: Promise<Lib> | null = null;
const library = () => (lib ??= import(/* @vite-ignore */ LIB) as Promise<Lib>);

type Reader = (
  images: unknown[],
) => Promise<{ generated_text: string }[] | { generated_text: string }[][]>;
let held: { key: string; reader: Promise<{ read: Reader; device: string }> } | null = null;

const hasGpu = () => typeof navigator !== "undefined" && "gpu" in navigator;

/** The model, loaded once per page; `onStatus` tells how the download goes. */
export function loadReader(m: InkModel, onStatus: (s: string) => void) {
  const key = `${m.host}|${m.repo}`;
  if (held?.key === key) return held.reader;
  const reader = (async () => {
    const { pipeline } = await library();
    const env = {
      allowLocalModels: false,
      allowRemoteModels: true,
      remoteHost: m.host || HF,
      // a plain folder of files (not Hugging Face): <host><repo>/config.json …
      ...(m.host ? { remotePathTemplate: "{model}/" } : {}),
    };
    const loaded = new Map<string, number>();
    const progress = (p: { status?: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status === "progress" && p.file && p.total) {
        loaded.set(p.file, p.loaded ?? 0);
        const mb = [...loaded.values()].reduce((s, v) => s + v, 0) / 1e6;
        onStatus(`Đang tải mô hình về máy… ${mb.toFixed(0)} MB (chỉ tải lần đầu)`);
      }
    };
    const make = (device: "webgpu" | "wasm") =>
      pipeline("image-to-text", m.repo, {
        device,
        dtype: device === "webgpu" ? "fp32" : "q8",
        env,
        progress_callback: progress,
      } as never);
    let device: "webgpu" | "wasm" = hasGpu() ? "webgpu" : "wasm";
    let pipe;
    try {
      pipe = await make(device);
    } catch (e) {
      if (device !== "webgpu") throw e;
      device = "wasm";
      pipe = await make(device);
    }
    onStatus(
      `Mô hình đã sẵn sàng (${device === "webgpu" ? "chạy bằng card đồ họa" : "chạy bằng CPU"}).`,
    );
    return { read: pipe as unknown as Reader, device };
  })();
  held = { key, reader };
  reader.catch(() => {
    if (held?.key === key) held = null;
  });
  return reader;
}

/** The photo in grey, about 900 px wide, for finding lines. */
function grayOf(bmp: ImageBitmap) {
  const k = Math.min(1, 900 / bmp.width);
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++)
    g[i] = (px[i * 4]! * 30 + px[i * 4 + 1]! * 59 + px[i * 4 + 2]! * 11) / 100;
  return { g, w, h };
}
export function linesOf(bmp: ImageBitmap): Box[] {
  const { g, w, h } = grayOf(bmp);
  return findLines(g, w, h);
}

/** What the model reads in each box, a few lines at a time. */
export async function readBoxes(
  read: Reader,
  bmp: ImageBitmap,
  boxes: readonly Box[],
  onStatus?: (s: string) => void,
  stopped?: () => boolean,
): Promise<string[]> {
  const { RawImage } = await library();
  const out: string[] = [];
  const BATCH = 4;
  for (let i = 0; i < boxes.length; i += BATCH) {
    if (stopped?.()) break;
    onStatus?.(`Đang đọc dòng ${i + 1}/${boxes.length}…`);
    const part = boxes.slice(i, i + BATCH).map((b) => {
      const r = cropOf(b, bmp.width, bmp.height);
      const c = new OffscreenCanvas(r.w, r.h);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, r.w, r.h);
      ctx.drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      return RawImage.fromCanvas(c);
    });
    const got = await read(part);
    for (const g of got) {
      const one = Array.isArray(g) ? g[0] : g;
      out.push((one?.generated_text ?? "").trim());
    }
  }
  return out;
}
