// The fee book of a class: app-data "<owner>/hr-fees/<class>.json". Money must not be lost when
// two pages write at once or the storage answers with an older copy, so every write is numbered,
// signed and read back; if another one came between, the same operations are applied again.
import { readKept, writeKept } from "@/lib/kept/kept.server";
import { apply, bookSchema, emptyBook, type FeeBook, type Op } from "./fees";

const file = (owner: string, classId: string) => `${owner}/hr-fees/${classId}.json`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function readFees(owner: string, classId: string): Promise<FeeBook> {
  const v = await readKept(file(owner, classId));
  if (v === null) return emptyBook();
  const r = bookSchema.safeParse(v);
  // never taken for an empty book: it would be written over
  if (!r.success) throw new Error("Sổ thu chi bị lỗi, chưa đọc được");
  return r.data;
}

/** `seen`: the number of the newest book the page has had. */
export async function writeFees(
  owner: string,
  classId: string,
  ops: readonly Op[],
  seen: number,
): Promise<FeeBook> {
  let least = seen;
  for (let turn = 0; turn < 6; turn++) {
    const now = await readFees(owner, classId);
    if (now.rev < least) {
      await wait(150 * (turn + 1));
      continue;
    }
    const next: FeeBook = {
      ...ops.reduce(apply, now),
      rev: now.rev + 1,
      stamp: crypto.randomUUID(),
    };
    await writeKept(file(owner, classId), next);
    const back = await readFees(owner, classId);
    if (back.stamp === next.stamp) return next;
    // an older copy read back is not a loss, another writer's newer one is: both are settled by
    // applying the operations again on what is there
    least = back.rev >= next.rev ? back.rev : next.rev;
    await wait(60 + Math.random() * 120);
  }
  throw new Error("Chưa ghi được sổ thu chi, web sẽ thử lại");
}
