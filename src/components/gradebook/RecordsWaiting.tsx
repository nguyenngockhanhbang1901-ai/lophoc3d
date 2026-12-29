// On every page of the teacher: marks given in class that the server does not have yet.
import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";
import { drain, startOutbox, useOutbox } from "@/lib/gradebook/outbox";
import { Button } from "../ui/button";

export function RecordsWaiting() {
  const list = useOutbox();
  const [, tick] = useState(0);
  useEffect(() => startOutbox(), []);
  // an ordinary save takes a second: only what takes longer is worth a word
  const late = list.filter((e) => e.tries > 0 || Date.now() - e.at > 6000).length;
  useEffect(() => {
    if (!list.length) return;
    const t = window.setInterval(() => tick((n) => n + 1), 3000);
    return () => window.clearInterval(t);
  }, [list.length]);
  if (!late) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900"
    >
      <CloudOff className="size-5" />
      <span className="min-w-0 flex-1">
        <b>{list.length} lượt điểm cộng/trừ chưa gửi được.</b> Web đã giữ lại trên máy này và đang
        tự gửi lại, thầy cô không cần nhập lại.
      </span>
      <Button size="sm" variant="outline" onClick={() => drain(true)}>
        Gửi ngay
      </Button>
    </div>
  );
}
