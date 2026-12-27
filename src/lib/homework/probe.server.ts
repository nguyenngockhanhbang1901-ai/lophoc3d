// Temporary: how long may work go on here after the caller has hung up? Removed once measured.
import { readKept, writeKept } from "@/lib/kept/kept.server";

export async function probe(request: Request): Promise<Response | null> {
  const r = request as Request & {
    waitUntil?: (p: Promise<unknown>) => void;
    runtime?: { cloudflare?: { context?: { waitUntil?: (p: Promise<unknown>) => void } } };
  };
  const later =
    r.waitUntil ?? r.runtime?.cloudflare?.context?.waitUntil?.bind(r.runtime.cloudflare.context);
  const inner = new URL(request.url).searchParams.get("do");
  const n = ((await readKept("hw-probe.json").catch(() => null)) as { n: number } | null)?.n ?? 0;
  const run = async (name: string) => {
    const start = Date.now();
    for (let i = 0; i < 60; i++) {
      await writeKept(`hw-probe-${name}.json`, {
        sec: (Date.now() - start) / 1000,
        later: !!later,
      });
      await new Promise((done) => setTimeout(done, 4000));
    }
  };
  const held = (work: Promise<unknown>) =>
    new Response(
      new ReadableStream<Uint8Array>({
        async start(c) {
          const t = setInterval(() => {
            try {
              c.enqueue(new Uint8Array([46]));
            } catch {
              /* gone */
            }
          }, 1000);
          await work;
          clearInterval(t);
          try {
            c.close();
          } catch {
            /* gone */
          }
        },
      }),
    );
  if (inner && /^[a-z]$/.test(inner) && n < 6) return held(run(`inner-${inner}`));
  if (n >= 3) return null;
  await writeKept("hw-probe.json", { n: n + 1 });
  if (n === 0) return held(run("held"));
  if (n === 1) {
    const work = run("later");
    later?.(work);
    return new Response("ok");
  }
  const url = new URL(request.url);
  url.searchParams.set("do", "a");
  const chain = (async () => {
    const answer = await fetch(url, { method: "POST" }).catch((e: unknown) => String(e));
    await writeKept("hw-probe-self.json", {
      status: typeof answer === "string" ? answer : answer.status,
    });
    if (typeof answer !== "string") await answer.text().catch(() => undefined);
  })();
  later?.(chain);
  return new Response("ok");
}
