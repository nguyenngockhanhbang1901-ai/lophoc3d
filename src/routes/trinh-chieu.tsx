import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Presenter } from "@/components/slides/Presenter";
import { linkWindows } from "@/lib/slides/show-link";
import type { SlideContent } from "@/lib/slides/types";

// The projector's window of "Hai màn hình": the lesson comes from the teacher's window over a
// channel inside this browser, so nothing is read from the server here.
export const Route = createFileRoute("/trinh-chieu")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Màn chiếu · Lớp Học Số" }, { name: "robots", content: "noindex" }],
  }),
  component: ProjectorPage,
});

function ProjectorPage() {
  const [id] = useState(() => window.location.hash.slice(1));
  const [show, setShow] = useState<{ content: SlideContent; from: string | null } | null>(null);
  useEffect(() => {
    if (!id || show) return;
    const link = linkWindows(id, (m) => {
      if (m.kind === "content") setShow({ content: m.content, from: m.from });
    });
    const ask = () => link.send({ kind: "command", command: { do: "hello" } });
    ask();
    const t = window.setInterval(ask, 1000);
    return () => {
      window.clearInterval(t);
      link.close();
    };
  }, [id, show]);
  if (!show)
    return (
      <main className="grid min-h-screen place-items-center bg-black text-white">
        <p>{id ? "Đang chờ bài giảng…" : "Hãy mở màn chiếu từ trang Soạn bài giảng."}</p>
      </main>
    );
  return (
    <Presenter
      content={show.content}
      startSlideId={show.from ?? undefined}
      windowId={id}
      onClose={() => window.close()}
    />
  );
}
