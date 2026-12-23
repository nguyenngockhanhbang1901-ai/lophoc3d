import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BoardViewer } from "@/components/board/BoardViewer";

export const Route = createFileRoute("/xem-sua-bai")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Xem sửa bài · Lớp Học Số" }, { name: "robots", content: "noindex" }],
  }),
  component: WatchPage,
});

function WatchPage() {
  // the key stays after "#", out of addresses kept by servers on the way
  const [key, setKey] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    const on = () => setKey(window.location.hash.slice(1));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return <BoardViewer key={key} shareKey={key} />;
}
