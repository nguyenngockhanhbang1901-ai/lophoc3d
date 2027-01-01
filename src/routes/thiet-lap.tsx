import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { NOT_STANDBY, STANDBY } from "@/lib/standby/standby";

const SetupRoom = lazy(() =>
  import("@/components/standby/SetupRoom").then((m) => ({ default: m.SetupRoom })),
);

export const Route = createFileRoute("/thiet-lap")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Thiết lập · Lớp Học Số" },
      { name: "description", content: "Thiết lập web dự phòng của Lớp Học Số." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <main className="mx-auto max-w-lg p-6">
      {STANDBY ? (
        <Suspense fallback={<p className="text-muted-foreground">Đang tải…</p>}>
          <SetupRoom />
        </Suspense>
      ) : (
        <p>{NOT_STANDBY}</p>
      )}
    </main>
  ),
});
