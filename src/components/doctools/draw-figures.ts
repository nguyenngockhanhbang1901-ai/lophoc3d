// TikZ pictures and tables of variation drawn in the browser: TeX runs in a worker (public/tikz),
// its SVG gets the fonts it names and becomes a PNG sharp enough to print.
import regular from "@/assets/fonts/tinos-latin-400-normal.woff2?url";
import vietnamese from "@/assets/fonts/tinos-vietnamese-400-normal.woff2?url";
import type { Drawn } from "@/lib/latex/docx";
import type { Figure } from "@/lib/latex/parse";
import { texJob, texProblem, wordOf } from "@/lib/latex/tikz";

type Reply = { type?: string; uid?: number; payload?: unknown; error?: { message?: string } };
const TIMEOUT_MS = 60_000;
/** Pixels for a point: 288 dots an inch. */
const SHARP = 4;

let engine: {
  call: (method: string, ...args: unknown[]) => Promise<unknown>;
  end: () => void;
} | null = null;
let ready: Promise<unknown> | null = null;
function start() {
  const worker = new Worker("/tikz/worker.js");
  const waiting = new Map<number, [(v: unknown) => void, (e: Error) => void]>();
  let uid = 0;
  let begun: () => void;
  const up = new Promise<void>((resolve) => (begun = resolve));
  let broken: Error | null = null;
  worker.onerror = () => {
    broken = new Error("Không tải được bộ vẽ hình TikZ, hãy kiểm tra mạng rồi thử lại");
    waiting.forEach(([, no]) => no(broken!));
    waiting.clear();
    begun();
  };
  worker.onmessage = (e: MessageEvent<Reply>) => {
    const m = e.data;
    if (m?.type === "init") return begun();
    const one = m?.uid === undefined ? undefined : waiting.get(m.uid);
    if (!one) return;
    if (m.type === "result") one[0](m.payload);
    else if (m.type === "error") one[1](new Error(m.error?.message ?? "TeX dừng giữa chừng"));
    else return;
    waiting.delete(m.uid!);
  };
  return {
    async call(method: string, ...args: unknown[]) {
      await up;
      if (broken) throw broken;
      return new Promise<unknown>((yes, no) => {
        const id = ++uid;
        waiting.set(id, [yes, no]);
        worker.postMessage({ type: "run", uid: id, method, args });
      });
    },
    end: () => worker.terminate(),
  };
}
/** Stops the worker: a picture that never ends cannot be stopped otherwise. */
export function endFigures() {
  engine?.end();
  engine = null;
  ready = null;
}
async function tex(code: string, options: object): Promise<string> {
  engine ??= start();
  ready ??= engine.call("load", `${location.origin}/tikz`);
  await ready;
  let timer = 0;
  const late = new Promise<never>((_, no) => {
    timer = window.setTimeout(() => no(new Error("late")), TIMEOUT_MS);
  });
  try {
    return (await Promise.race([engine.call("texify", code, options), late])) as string;
  } catch (e) {
    if (e instanceof Error && e.message === "late") {
      endFigures();
      throw new Error("hình phức tạp quá, vẽ hơn 1 phút chưa xong", { cause: e });
    }
    throw e;
  } finally {
    window.clearTimeout(timer);
  }
}

const fonts = new Map<string, Promise<string>>();
const asDataUrl = (url: string): Promise<string> => {
  const had = fonts.get(url);
  if (had) return had;
  const got = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error("Không tải được phông chữ của hình");
      return r.arrayBuffer();
    })
    .then((b) => {
      let s = "";
      for (const c of new Uint8Array(b)) s += String.fromCharCode(c);
      return `data:font/woff2;base64,${btoa(s)}`;
    });
  got.catch(() => fonts.delete(url));
  fonts.set(url, got);
  return got;
};

async function toPng(svg: string): Promise<Drawn> {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName !== "svg") throw new Error("Không đọc được hình đã vẽ");
  const box = (root.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
  if (box.length !== 4 || !(box[2]! > 0) || !(box[3]! > 0)) throw new Error("Hình trống");
  // a hair of room, so lines on the edge are not cut
  const [x, y, w, h] = [box[0]! - 2, box[1]! - 2, box[2]! + 4, box[3]! + 4];
  const used = new Set<string>();
  for (const t of Array.from(root.getElementsByTagName("text"))) {
    if (t.getAttribute("class") === "vi") {
      t.textContent = wordOf(t.textContent ?? "");
      t.setAttribute("font-family", "VietTinos, 'Times New Roman', serif");
    } else {
      const f = t.getAttribute("font-family");
      if (f && /^[a-z0-9]+$/i.test(f)) used.add(f);
    }
  }
  const faces = await Promise.all([
    ...[...used].map(
      async (f) =>
        `@font-face{font-family:${f};src:url(${await asDataUrl(`/tikz/fonts/${f}.woff2`)})}`,
    ),
    asDataUrl(regular).then((u) => `@font-face{font-family:VietTinos;src:url(${u})}`),
    asDataUrl(vietnamese).then(
      (u) =>
        `@font-face{font-family:VietTinos;src:url(${u});unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}`,
    ),
  ]);
  const style = doc.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = faces.join("");
  root.insertBefore(style, root.firstChild);
  const scale = Math.min(SHARP, 6000 / w, 6000 / h);
  root.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
  root.setAttribute("width", `${w * scale}`);
  root.setAttribute("height", `${h * scale}`);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(root))}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const c = canvas.getContext("2d")!;
  // Safari gives a picture's fonts only from the second drawing on
  for (let i = 0; i < 2; i++) {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (i === 0) await new Promise((r) => setTimeout(r, 30));
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("Không lưu được hình");
  return { data: new Uint8Array(await blob.arrayBuffer()), type: "png", w, h };
}

/** A picture file beside the .tex: PNG and JPEG as they are, others drawn again. */
export async function readPicture(bytes: Uint8Array, name: string): Promise<Drawn> {
  const type = /\.jpe?g$/i.test(name) ? "jpeg" : /\.png$/i.test(name) ? "png" : null;
  const mime = type ? `image/${type}` : /\.svg$/i.test(name) ? "image/svg+xml" : "";
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const [w, h] = [image.naturalWidth || 600, image.naturalHeight || 400];
    const size = { w: w * 0.75, h: h * 0.75 };
    if (type) return { data: bytes, type, ...size };
    const canvas = document.createElement("canvas");
    canvas.width = w * 2;
    canvas.height = h * 2;
    canvas.getContext("2d")!.drawImage(image, 0, 0, w * 2, h * 2);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("Không đọc được hình");
    return { data: new Uint8Array(await blob.arrayBuffer()), type: "png", ...size };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface FigureResult {
  pictures: Map<Figure, Drawn>;
  problems: string[];
}
export async function drawFigures(
  figures: readonly Figure[],
  files: Map<string, { name: string; bytes: Uint8Array }>,
  say: (text: string) => void,
): Promise<FigureResult> {
  const pictures = new Map<Figure, Drawn>();
  const problems: string[] = [];
  for (const [i, f] of figures.entries()) {
    say(`Đang vẽ hình ${i + 1}/${figures.length}…`);
    try {
      if (f.kind === "file") {
        const base = f.name.replace(/^.*\//, "").toLowerCase();
        const found =
          files.get(base) ??
          ["png", "jpg", "jpeg", "svg", "webp", "gif"]
            .map((x) => files.get(`${base}.${x}`))
            .find(Boolean);
        if (!found)
          problems.push(`Hình ${i + 1}: thiếu file ảnh “${f.name}”, hãy chọn kèm file này`);
        else pictures.set(f, await readPicture(found.bytes, found.name));
        continue;
      }
      if (/\\begin\{pspicture\}/.test(f.code)) {
        problems.push(`Hình ${i + 1}: vẽ bằng PSTricks, web chỉ vẽ được TikZ`);
        continue;
      }
      const job = texJob(f);
      try {
        pictures.set(f, await toPng(await tex(job.code, job.options)));
      } catch (e) {
        const why = texProblem(e instanceof Error ? e.message : "");
        if (!(e instanceof Error) || !e.message.includes("! ")) throw e;
        // drawn past the mistake, so the teacher has something to look at
        const again = texJob(f, true);
        pictures.set(f, await toPng(await tex(again.code, again.options)));
        problems.push(`Hình ${i + 1}: ${why}; hình có thể thiếu nét, cần xem lại`);
      }
    } catch (e) {
      const text = e instanceof Error ? e.message : "";
      problems.push(
        `Hình ${i + 1}: ${/did not produce|^!/m.test(text) ? texProblem(text) : text || "không vẽ được"}`,
      );
    }
  }
  return { pictures, problems };
}
