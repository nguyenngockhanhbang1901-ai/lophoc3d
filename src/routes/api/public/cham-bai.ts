// Called by the clock (pg_cron, every two minutes): goes on with homework that waits to be marked.
// Anybody may call it: it takes nothing in, tells nothing, does only what is due and only once at a
// time. Written to while it works, so that nobody on the way takes the silence for the end.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/cham-bai")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { probe } = await import("@/lib/homework/probe.server");
        const measured = await probe(request);
        if (measured) return measured;
        const { tick } = await import("@/lib/homework/ai-job.server");
        const text = new TextEncoder();
        const body = new ReadableStream<Uint8Array>({
          async start(c) {
            const beat = setInterval(() => {
              try {
                c.enqueue(text.encode("."));
              } catch {
                /* nobody listens any more */
              }
            }, 10_000);
            let said = "ok";
            try {
              said = await tick();
            } catch (e) {
              console.error("cham-bai", e);
              said = "loi";
            }
            clearInterval(beat);
            try {
              c.enqueue(text.encode(said));
              c.close();
            } catch {
              /* gone */
            }
          },
        });
        return new Response(body, {
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        });
      },
    },
  },
});
