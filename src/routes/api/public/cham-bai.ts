// Called by the clock (Lovable's own schedule, every two minutes): goes on with homework that waits
// to be marked. Anybody may call it: it takes nothing in, tells nothing, does only what is due and
// only once at a time. The clock hangs up after five seconds, so the host is asked to let the work
// go on (waitUntil); ai-job.server.ts copes with being cut off.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/cham-bai")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { tick } = await import("@/lib/homework/ai-job.server");
        const text = new TextEncoder();
        // "Tự trừ điểm không làm bài" of homework that just closed: quick, beside the marking
        const { penaltyTick } = await import("@/lib/homework/penalty.server");
        const penalty = penaltyTick().catch((e: unknown) => {
          console.error("tru-diem", e);
          return 0;
        });
        const work = Promise.all([
          tick()
            .catch((e: unknown) => {
              console.error("cham-bai", e);
              return "loi";
            })
            .then(async (said) => {
              // homework first; the written parts of paper exams when there is none to mark
              if (said !== "ok") return said;
              const { essayTick } = await import("@/lib/exam/essay-job.server");
              return (
                (await essayTick().catch((e: unknown) => {
                  console.error("cham-tu-luan", e);
                  return "loi-tu-luan";
                })) || said
              );
            }),
          penalty,
        ]).then(([said]) => said);
        (request as Request & { waitUntil?: (p: Promise<unknown>) => void }).waitUntil?.(work);
        const body = new ReadableStream<Uint8Array>({
          async start(c) {
            const beat = setInterval(() => {
              try {
                c.enqueue(text.encode("."));
              } catch {
                /* nobody listens any more */
              }
            }, 10_000);
            const said = await work;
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
