// How an older photo of a paper was turned to give the photo now: both made small and grey, the old
// one turned each way, and the turn that fits best is taken only when it plainly fits.
import { likeness, pickTurn } from "@/lib/ink/ink";

const N = 40;
/** The photo turned `quarters` times clockwise, squeezed into N × N grey dots. */
function sample(bmp: ImageBitmap, quarters: number): Float32Array {
  const c = new OffscreenCanvas(N, N);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, N, N);
  ctx.translate(N / 2, N / 2);
  ctx.rotate((quarters * Math.PI) / 2);
  ctx.drawImage(bmp, -N / 2, -N / 2, N, N);
  const px = ctx.getImageData(0, 0, N, N).data;
  const out = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++)
    out[i] = (px[i * 4]! * 30 + px[i * 4 + 1]! * 59 + px[i * 4 + 2]! * 11) / 100;
  return out;
}
/** Quarters clockwise from `older` to `now`, or null when no turn plainly fits. */
export function turnBetween(older: ImageBitmap, now: ImageBitmap): number | null {
  const target = sample(now, 0);
  return pickTurn([0, 1, 2, 3].map((k) => likeness(sample(older, k), target)));
}
