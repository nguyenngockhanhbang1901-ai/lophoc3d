// Works through a job of "Sinh đề bằng AI": writes the missing questions, then has the new ones
// solved again. onItems is called after every request, and what it was given is never lost.
import { FREE, StoppedError, type FreeGemini } from "@/lib/ai/gemini-free";
import {
  CHECK_BATCH,
  CHECK_SYSTEM,
  checkPrompt,
  GEN_SYSTEM,
  readCheck,
  readMade,
  withCheck,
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

  // a question that did not come out is asked for once more, together with the others that did not
  for (let turn = 0; turn < 2; turn++) {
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
        system: GEN_SYSTEM,
        prompt: writePrompt(sent, job, before),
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
                      },
                    },
                  ] as const,
                ]
              : [],
          ),
        ),
      );
    }
  }

  const open = items.filter((i) => i.made && !i.made.edited && i.made.check.kind === "unchecked");
  for (let at = 0; at < open.length; at += CHECK_BATCH) {
    if (o.stopped()) throw new StoppedError();
    // a question that needs its picture is solved with it
    const batch = open.slice(at, at + CHECK_BATCH);
    const images: string[] = [];
    const notes: string[] = [];
    for (const [i, item] of batch.entries()) {
      const image = item.made!.figure ? await o.picture(item) : null;
      if (image) notes.push(`Câu ${i + 1} dùng hình ${images.push(image)}.`);
    }
    const bodies = batch.map((i) => i.made!.body);
    const reply = await o.ask({
      task: "check",
      system: CHECK_SYSTEM,
      prompt: [notes.join(" "), checkPrompt(bodies)].filter(Boolean).join("\n\n"),
      images,
      model: job.checker,
      only: !job.fallback,
      onStatus: status(`Giải lại để kiểm tra đáp án, ${at}/${open.length} câu`),
      stopped: o.stopped,
    });
    const checks = readCheck(reply.text, bodies);
    await set(new Map(batch.map((i, k) => [i.spec.id, withCheck(i, checks[k]!)])));
  }
  return items;
}
