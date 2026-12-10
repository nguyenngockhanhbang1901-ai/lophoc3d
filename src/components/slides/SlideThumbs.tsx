// Left column of the editor, as in PowerPoint: every slide as a small picture, grouped by
// activity (Hoạt động). Click to open, drag to reorder inside an activity.
import { memo, useState } from "react";
import { ArrowDown, ArrowUp, ClipboardList, Plus, Trash2 } from "lucide-react";
import type { Activity, Slide } from "@/lib/slides/types";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { SlideCanvas } from "./SlideCanvas";

const Thumb = memo(function Thumb({ slide }: { slide: Slide }) {
  return <SlideCanvas slide={slide} step={999} lite />;
});

export function SlideThumbs({
  activities,
  currentId,
  onOpen,
  onRename,
  onMoveActivity,
  onDeleteActivity,
  onMoveSlide,
  onAddSlide,
  onAddActivity,
}: {
  activities: readonly Activity[];
  currentId: string | null;
  onOpen: (slideId: string) => void;
  onRename: (activityId: string, title: string) => void;
  onMoveActivity: (from: number, to: number) => void;
  onDeleteActivity: (activity: Activity) => void;
  onMoveSlide: (activityId: string, from: number, to: number) => void;
  onAddSlide: (activityId: string) => void;
  onAddActivity: () => void;
}) {
  const [drag, setDrag] = useState<{ activityId: string; index: number } | null>(null);
  let n = 0;
  return (
    <aside className="ppt-thumbs" aria-label="Hoạt động và slide">
      {activities.map((a, ai) => (
        <section key={a.id} className="ppt-thumbs-group" aria-label={`Hoạt động ${ai + 1}`}>
          <div className="ppt-thumbs-head">
            <Input
              aria-label={`Tên hoạt động ${ai + 1}`}
              className="h-7 px-1.5 text-xs font-semibold"
              value={a.title}
              maxLength={150}
              onChange={(e) => onRename(a.id, e.target.value)}
            />
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={`Đưa hoạt động ${ai + 1} lên`}
              disabled={ai === 0}
              onClick={() => onMoveActivity(ai, ai - 1)}
            >
              <ArrowUp />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={`Đưa hoạt động ${ai + 1} xuống`}
              disabled={ai === activities.length - 1}
              onClick={() => onMoveActivity(ai, ai + 1)}
            >
              <ArrowDown />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={`Xóa hoạt động ${ai + 1}`}
              disabled={activities.length <= 1}
              onClick={() => onDeleteActivity(a)}
            >
              <Trash2 />
            </Button>
          </div>
          <ol className="ppt-thumbs-list">
            {a.slides.map((s, si) => {
              n += 1;
              const label =
                s.elements
                  .find((e) => e.text.trim())
                  ?.text.trim()
                  .replace(/\s+/g, " ")
                  .slice(0, 40) || "Slide trống";
              return (
                <li
                  key={s.id}
                  draggable
                  onDragStart={() => setDrag({ activityId: a.id, index: si })}
                  onDragOver={(e) => {
                    if (drag?.activityId === a.id) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (drag?.activityId === a.id) onMoveSlide(a.id, drag.index, si);
                    setDrag(null);
                  }}
                  onDragEnd={() => setDrag(null)}
                >
                  <span className="ppt-thumb-no" aria-hidden="true">
                    {n}
                    {s.game ? <ClipboardList aria-label="Có bài tập" /> : null}
                  </span>
                  <button
                    type="button"
                    className="ppt-thumb"
                    aria-current={s.id === currentId ? "true" : undefined}
                    aria-label={`${si + 1}. ${label}`}
                    title={label}
                    onClick={() => onOpen(s.id)}
                  >
                    <Thumb slide={s} />
                  </button>
                </li>
              );
            })}
          </ol>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-full text-xs"
            onClick={() => onAddSlide(a.id)}
          >
            <Plus />
            Thêm slide
          </Button>
        </section>
      ))}
      <Button variant="outline" size="sm" className="w-full" onClick={onAddActivity}>
        <Plus />
        Thêm hoạt động
      </Button>
    </aside>
  );
}
