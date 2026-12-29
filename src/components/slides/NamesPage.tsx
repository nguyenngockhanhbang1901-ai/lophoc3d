// "Gọi tên ngẫu nhiên" on a page of its own (Tiện ích): the same panel as on the board, big, with
// its settings and history underneath, out of the class's sight when only the panel is projected.
import { useRef, useState } from "react";
import { History, Maximize, Settings } from "lucide-react";
import { Button } from "../ui/button";
import { CallHistory } from "./CallHistory";
import { NameCaller } from "./NameCaller";
import { NameSettingsForm } from "./NameSettings";
import { useCallLog } from "./use-call-log";
import { useNames } from "./use-names";
import "./slides.css";

export function NamesPage() {
  const names = useNames();
  const [tab, setTab] = useState<"settings" | "history">("settings");
  const calls = useCallLog(names.classId, tab === "history");
  const stage = useRef<HTMLDivElement>(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div ref={stage} className="names-stage">
        <NameCaller names={names} calls={calls} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void stage.current?.requestFullscreen?.().catch(() => undefined)}>
          <Maximize />
          Chiếu toàn màn hình
        </Button>
        <p className="text-sm text-muted-foreground">
          Khi chiếu toàn màn hình, lớp chỉ thấy bảng gọi tên, không thấy cài đặt và lịch sử bên
          dưới. Bấm Esc để thoát.
        </p>
      </div>
      <section className="rounded-lg border bg-card p-4">
        <div className="mb-4 flex flex-wrap gap-2" role="tablist">
          {(
            [
              ["settings", "Cài đặt", Settings],
              ["history", "Lịch sử gọi", History],
            ] as const
          ).map(([id, label, Icon]) => (
            <Button
              key={id}
              role="tab"
              aria-selected={tab === id}
              variant={tab === id ? "default" : "outline"}
              onClick={() => setTab(id)}
            >
              <Icon />
              {label}
            </Button>
          ))}
        </div>
        {tab === "settings" ? (
          <NameSettingsForm n={names} />
        ) : (
          <CallHistory key={names.classId} calls={calls} students={names.students} />
        )}
      </section>
    </div>
  );
}
