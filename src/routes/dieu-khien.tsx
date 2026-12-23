import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ShowRemote } from "@/components/slides/ShowRemote";

export const Route = createFileRoute("/dieu-khien")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Điều khiển bài giảng · Lớp Học Số" }, { name: "robots", content: "noindex" }],
  }),
  component: RemotePage,
});

function RemotePage() {
  // the key stays after "#": it is never sent to the server
  const [key, setKey] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    const on = () => setKey(window.location.hash.slice(1));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return <ShowRemote key={key} showKey={key} />;
}
