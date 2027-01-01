// Asked once a day by the standby site's host, so that its free database is not put to sleep. Takes
// nothing in and tells nothing; on the live site it does nothing at all.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/con-song")({
  server: {
    handlers: {
      GET: async () => {
        const { keepAwake } = await import("@/lib/standby/standby.server");
        const ok = await keepAwake().catch(() => false);
        return new Response(ok ? "ok" : "khong", {
          status: ok ? 200 : 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        });
      },
    },
  },
});
