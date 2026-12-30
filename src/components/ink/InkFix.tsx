// Beside the marks: the lines the AI read on this photo while marking it, for the teacher to correct
// where they are wrong. Nothing else to do: approving the marks takes the lines that are left.
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { keyOf, type InkItem } from "@/lib/ink/ink";
import { inkHwRef, readInkModel } from "@/lib/ink/ink.functions";
import { START, type InkModel } from "@/lib/ink/model";
import { InkReview } from "./InkReview";

export function InkFixButton({
  url,
  title,
  path,
  photoId,
  className,
}: {
  url: string;
  title: string;
  /** a photo of "Chấm bài viết tay" */
  path?: string;
  /** a photo of a homework, by its id */
  photoId?: string;
  className?: string;
}) {
  const hwRef = useServerFn(inkHwRef);
  const loadModel = useServerFn(readInkModel);
  const [item, setItem] = useState<InkItem | null>(null);
  const [model, setModel] = useState<InkModel>(START);
  const [error, setError] = useState("");

  async function open() {
    setError("");
    try {
      const [m, ref] = await Promise.all([
        loadModel().catch(() => START),
        path
          ? Promise.resolve({ path, title, key: keyOf("mark", path) })
          : hwRef({ data: { id: photoId! } }),
      ]);
      if (!ref) throw new Error("Không tìm thấy ảnh này");
      setModel(m);
      setItem({
        key: ref.key,
        src: path ? "mark" : "hw",
        path: ref.path,
        title: path ? title : ref.title,
        sub: "",
        at: 0,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <Button size="sm" variant="outline" className={className} onClick={open} type="button">
        <Type />
        Chữ AI đọc
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
      {item && (
        <InkReview
          item={item}
          urlOf={async () => url}
          readOne={async () => {
            throw new Error("Đọc lại ở mục Chấm bài tự luận.");
          }}
          canRead={false}
          model={model}
          plain
          onSaved={() => undefined}
          onNext={() => setItem(null)}
          onClose={() => setItem(null)}
        />
      )}
    </>
  );
}
