// The backup reader: one HTML page that reads handwriting with the teacher's own model without the
// Lớp Học Số site, its accounts or any API. The model comes from a folder on this computer (the
// "mo-hinh-web" folder of the training .zip) or from Hugging Face. Built by training/offline/build.mjs.
import { cropOf } from "../../src/lib/ink/ink";
import { findLines, type Box } from "../../src/lib/ink/model";

const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0/dist/transformers.min.js";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const say = (s: string) => ($("status").textContent = s);

let files = new Map<string, File>();
let reader: ((x: unknown[]) => Promise<unknown>) | null = null;
let readerKey = "";

$<HTMLInputElement>("folder").addEventListener("change", (e) => {
  files = new Map();
  for (const f of (e.target as HTMLInputElement).files ?? []) {
    // "mo-hinh-web/onnx/encoder_model.onnx" → "onnx/encoder_model.onnx"
    const path = (f.webkitRelativePath || f.name).split("/").slice(1).join("/") || f.name;
    files.set(path, f);
  }
  say(
    files.has("config.json")
      ? `Đã chọn thư mục mô hình (${files.size} tệp).`
      : "Thư mục này không có config.json: hãy chọn thư mục mo-hinh-web.",
  );
});

async function load() {
  const repo = $<HTMLInputElement>("repo").value.trim();
  const local = files.has("config.json");
  // a new folder (or the same one trained again) is a new name, so the browser's copy of the old one is not used
  const id = local ? `mo-hinh-${files.size}-${files.get("config.json")!.lastModified}` : repo;
  const key = id;
  if (reader && key === readerKey) return reader;
  if (!local && !/^[\w.-]+\/[\w.-]+$/.test(repo))
    throw new Error("Hãy chọn thư mục mô hình hoặc nhập tên mô hình trên Hugging Face.");
  say("Đang tải thư viện…");
  const { pipeline } = await import(/* @vite-ignore */ LIB);
  const env = local
    ? {
        allowLocalModels: false,
        allowRemoteModels: true,
        remoteHost: "https://mo-hinh.local/",
        remotePathTemplate: "{model}/",
        fetch: async (url: string) => {
          const path = String(url).replace(`https://mo-hinh.local/${id}/`, "");
          const f = files.get(path);
          return f ? new Response(f) : new Response("", { status: 404 });
        },
      }
    : { allowLocalModels: false };
  let ready = false;
  const gpu = "gpu" in navigator;
  const make = (device: string) =>
    pipeline("image-to-text", id, {
      device,
      dtype: device === "webgpu" ? "fp32" : "q8",
      env,
      progress_callback: (p: { status?: string; file?: string }) =>
        p.status === "progress" && say(`Đang nạp ${p.file}…`),
    });
  let pipe;
  try {
    pipe = await make(gpu ? "webgpu" : "wasm");
  } catch (e) {
    if (!gpu) throw e;
    pipe = await make("wasm");
  }
  ready = true;
  reader = pipe;
  readerKey = key;
  return pipe;
}

async function grayOf(bmp: ImageBitmap) {
  const k = Math.min(1, 900 / bmp.width);
  const w = Math.round(bmp.width * k);
  const h = Math.round(bmp.height * k);
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++)
    g[i] = (px[i * 4]! * 30 + px[i * 4 + 1]! * 59 + px[i * 4 + 2]! * 11) / 100;
  return { g, w, h };
}

$<HTMLButtonElement>("go").addEventListener("click", async () => {
  const photo = $<HTMLInputElement>("photo").files?.[0];
  const out = $("out");
  if (!photo) return say("Hãy chọn ảnh bài làm.");
  try {
    const read = await load();
    const bmp = await createImageBitmap(photo, { imageOrientation: "from-image" });
    const { g, w, h } = await grayOf(bmp);
    const boxes: Box[] = findLines(g, w, h);
    out.innerHTML = "";
    const texts: string[] = [];
    const { RawImage } = await import(/* @vite-ignore */ LIB);
    for (let i = 0; i < boxes.length; i++) {
      say(`Đang đọc dòng ${i + 1}/${boxes.length}…`);
      const r = cropOf(boxes[i]!, bmp.width, bmp.height);
      const c = document.createElement("canvas");
      c.width = r.w;
      c.height = r.h;
      c.getContext("2d")!.drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      // one picture in a list can come back as a list of lists
      const got = (await read([RawImage.fromCanvas(c)])) as unknown[];
      const first = (Array.isArray(got[0]) ? got[0][0] : got[0]) as
        { generated_text?: string } | undefined;
      const text = (first?.generated_text ?? "").trim();
      texts.push(text);
      const row = document.createElement("div");
      row.className = "row";
      const p = document.createElement("textarea");
      p.value = text;
      row.append(c, p);
      out.append(row);
    }
    $<HTMLTextAreaElement>("all").value = texts.join("\n");
    say(`Đã đọc ${boxes.length} dòng.`);
  } catch (e) {
    say(`Lỗi: ${(e as Error).message}`);
  }
});
