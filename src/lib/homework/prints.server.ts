// The prints of a homework's photos (ai-mark.ts), made on the server without a canvas and kept, so
// that a photo is opened once however often new ones come.
import { readKept, writeKept } from "@/lib/kept/kept.server";
import { DRAW, printOf, type AiData, type Patch, type Record_ } from "./ai-mark";
import { pairOf } from "./ai-mark";
import { pairsOf, type Known } from "./ai-run";
import { smallJpeg, squareOf } from "./jpeg-small";
import { inParallel } from "@/lib/offline/offline";

/** Work of one call: the processor's time of a request is short. */
const A_CALL = 40;
export const printsFile = (owner: string, id: string) => `${owner}/hw-prints/${id}.json`;

const pack = (a: Float32Array) => {
  let top = 0;
  for (const v of a) top = Math.max(top, v);
  return Buffer.from(Uint8Array.from(a, (v) => (top ? Math.round((v / top) * 255) : 0))).toString(
    "base64",
  );
};
const unpack = (s: string) => Float32Array.from(Buffer.from(s, "base64"));
/** "hash", or "hash|fine|coarse" of a page that has something on it */
export function packKnown(k: Known): string {
  return k.print.blank ? k.hash : `${k.hash}|${pack(k.print.fine)}|${pack(k.print.coarse)}`;
}
export function readKnown(s: string): Known {
  const [hash = "", fine, coarse] = s.split("|");
  const none = new Float32Array(0);
  return fine && coarse
    ? { hash, print: { fine: unpack(fine), coarse: unpack(coarse), blank: false } }
    : { hash, print: { fine: none, coarse: none, blank: true } };
}
async function knownOf(bytes: Uint8Array): Promise<Known> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  const small = smallJpeg(bytes);
  return {
    hash: Buffer.from(digest).toString("hex"),
    print: printOf(small ? squareOf(small, DRAW) : new Uint8ClampedArray(DRAW * DRAW * 4)),
  };
}

/** One step of comparing the photos; false when all are compared. */
export async function compareSome(
  owner: string,
  id: string,
  d: AiData,
  r: Record_,
  load: (url: string) => Promise<Uint8Array | null>,
  save: (p: Patch) => Promise<unknown>,
): Promise<boolean> {
  const done = new Set(r.compared);
  const fresh = d.photos.filter((p) => !done.has(p.id));
  if (!fresh.length) return false;
  const file = printsFile(owner, id);
  const kept = ((await readKept(file)) ?? {}) as Record<string, string>;
  const missing = d.photos.filter((p) => kept[p.id] === undefined);
  if (missing.length) {
    await inParallel(missing.slice(0, A_CALL), 5, async (p) => {
      const bytes = await load(p.url);
      // one that cannot be opened is left out, not tried for ever
      kept[p.id] = bytes ? packKnown(await knownOf(bytes)) : "";
    });
    const there = new Set(d.photos.map((p) => p.id));
    await writeKept(file, Object.fromEntries(Object.entries(kept).filter(([k]) => there.has(k))));
    if (missing.length > A_CALL) return true;
  }
  const got = new Map(Object.entries(kept).map(([k, v]) => [k, readKnown(v)]));
  const pairs = new Set(r.twins.map((t) => pairOf(t.a, t.b)));
  const now = fresh.slice(0, A_CALL);
  await save({
    twins: now.flatMap((p) => pairsOf(p, d.photos, got, pairs)),
    compared: now.map((p) => p.id),
  });
  return fresh.length > A_CALL;
}
