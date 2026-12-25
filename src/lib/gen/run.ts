// Works through a job of "Sinh đề bằng AI": writes the missing questions, has the new ones solved
// again, then has solutions and types read; a question of another type than its sample is written
// once more. onItems is called after every request, and what it was given is never lost.
import { FREE, StoppedError, type FreeGemini } from "@/lib/ai/gemini-free";
import {
  CHECK_BATCH,
  CHECK_SYSTEM,
  checkPrompt,
  GEN_SYSTEM,
  LIKE_SYSTEM,
  readCheck,
  readMade,
  readReview,
  REVIEW_SYSTEM,
  reviewPrompt,
  withCheck,
  withReview,
  writeBatches,
  writePrompt,
  type Item,
  type Job,
} from "./gen";

export interface RunOptions {
  ask: FreeGemini["ask"];
  /** the sample's picture as base64 JPEG, none when it cannot be read */
  picture: (item: Item) => Promise<string | null>;
  onItems: (items: Item[]) => Promise<void> | void;
  onStatus: (text: string) => void;
  stopped: () => boolean;
}

export async function runJob(job: Job, o: RunOptions): Promise<Item[]> {
  let items = job.items;
  const set = async (changed: Map<string, Item>) => {
    if (!changed.size) return;
    items = items.map((i) => changed.get(i.spec.id) ?? i);
    await o.onItems(items);
  };
  const made = () => items.flatMap((i) => (i.made ? [i.made.body] : []));
  const status = (what: string) => (text: string) => o.onStatus(`${what}. ${text}`);

  const write = async (off?: ReadonlyMap<string, string>) => {
    const missing = items.filter((i) => !i.made);
    const byId = new Map(missing.map((i) => [i.spec.id, i]));
    for (const batch of writeBatches(missing.map((i) => i.spec))) {
      if (o.stopped()) throw new StoppedError();
      const images: string[] = [];
      const sent = [];
      for (const spec of batch) {
        const image = spec.sample?.media ? await o.picture(byId.get(spec.id)!) : null;
        if (image) images.push(image);
        // a picture that cannot be sent must not be announced, or the numbers would be wrong
        sent.push(
          image || !spec.sample ? spec : { ...spec, sample: { ...spec.sample, media: null } },
        );
      }
      const before = made();
      const reply = await o.ask({
        task: "write",
        // by request the teacher's words decide; like a sample, the sample does
        system: sent.some((x) => x.sample) ? LIKE_SYSTEM : GEN_SYSTEM,
        plain: true,
        prompt: writePrompt(sent, job, before, off),
        images,
        model: job.writer,
        only: !job.fallback,
        onStatus: status(`Đã có ${before.length}/${items.length} câu`),
        stopped: o.stopped,
      });
      const got = readMade(reply.text, sent, before);
      await set(
        new Map(
          got.flatMap((g, i) =>
            g
              ? [
                  [
                    batch[i]!.id,
                    {
                      ...byId.get(batch[i]!.id)!,
                      keep: false,
                      made: {
                        ...g,
                        lite: !FREE[reply.model].strong,
                        check: { kind: "unchecked" as const },
                        edited: false,
                        by: reply.model,
                        review: null,
                      },
                    },
                  ] as const,
                ]
              : [],
          ),
        ),
      );
    }
  };

  /** The models that wrote these: somebody else is to look at them. */
  const writers = (l: Item[]) => [...new Set(l.flatMap((i) => (i.made?.by ? [i.made.by] : [])))];

  const check = async () => {
    const open = items.filter((i) => i.made && !i.made.edited && i.made.check.kind === "unchecked");
    for (let at = 0; at < open.length; at += CHECK_BATCH) {
      if (o.stopped()) throw new StoppedError();
      // a question that needs its picture is solved with it
      const batch = open.slice(at, at + CHECK_BATCH);
      const { images, notes } = await figures(batch);
      const bodies = batch.map((i) => i.made!.body);
      const reply = await o.ask({
        task: "check",
        system: CHECK_SYSTEM,
        prompt: [notes, checkPrompt(bodies)].filter(Boolean).join("\n\n"),
        images,
        model: job.checker,
        only: !job.fallback,
        avoid: writers(batch),
        onStatus: status(`Giải lại để kiểm tra đáp án, ${at}/${open.length} câu`),
        stopped: o.stopped,
      });
      const checks = readCheck(reply.text, bodies);
      await set(new Map(batch.map((i, k) => [i.spec.id, withCheck(i, checks[k]!)])));
    }
  };

  const review = async () => {
    const open = items.filter((i) => i.made && !i.made.edited && !i.made.review);
    for (let at = 0; at < open.length; at += CHECK_BATCH) {
      if (o.stopped()) throw new StoppedError();
      const batch = open.slice(at, at + CHECK_BATCH);
      const { images, notes } = await figures(batch);
      const reply = await o.ask({
        task: "check",
        system: REVIEW_SYSTEM,
        plain: true,
        prompt: [
          notes,
          reviewPrompt(batch.map((i) => ({ body: i.made!.body, sample: i.spec.sample }))),
        ]
          .filter(Boolean)
          .join("\n\n"),
        images,
        model: job.checker,
        only: !job.fallback,
        avoid: writers(batch),
        onStatus: status(`Đọc lại lời giải và đối chiếu dạng bài, ${at}/${open.length} câu`),
        stopped: o.stopped,
      });
      const got = readReview(reply.text, batch.length);
      await set(new Map(batch.map((i, k) => [i.spec.id, withReview(i, got[k] ?? null)])));
    }
  };
  async function figures(batch: Item[]) {
    const images: string[] = [];
    const notes: string[] = [];
    for (const [i, item] of batch.entries()) {
      const image = item.made!.figure ? await o.picture(item) : null;
      if (image) notes.push(`Câu ${i + 1} dùng hình ${images.push(image)}.`);
    }
    return { images, notes: notes.join(" ") };
  }

  // a question that did not come out is asked for once more, together with the others that did not
  await write();
  await write();
  await check();
  await review();
  const off = items.filter((i) => i.made?.review?.offType && !i.made.edited);
  if (off.length) {
    // once more; what is of another type again stays, unticked, with the reason
    const old = new Map(off.map((i) => [i.spec.id, i]));
    items = items.map((i) => (old.has(i.spec.id) ? { ...i, made: null, keep: false } : i));
    try {
      await write(new Map(off.map((i) => [i.spec.id, i.made!.review!.offType])));
    } finally {
      items = items.map((i) => (i.made ? i : (old.get(i.spec.id) ?? i)));
      await o.onItems(items);
    }
    await check();
    await review();
  }
  return items;
}
