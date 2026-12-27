// Handwriting → printed formulas: the AI copies, the teacher reads it over, then it replaces the
// writing. A formula already on the board opens here to be changed.
import { withKeys } from "@/lib/ai/keys";
import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import type { BoardStroke } from "@/lib/board/board";
import { mend, plainOf, readLines } from "@/lib/board/formula";
import { boxOf } from "@/lib/board/shapes";
import { askMarking } from "@/lib/marking/ai";
import { askMarkingAi } from "@/lib/marking/marking.functions";
import { AiKeyField } from "@/components/ai/KeyManager";
import { useHomeroomAi } from "../homeroom/AiDraft";
import { mathHtml } from "../slides/rich";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Textarea } from "../ui/textarea";
import { inkPicture } from "./draw";
import { measureFormula } from "./Formulas";

export function FormulaDialog({
  strokes,
  onClose,
  onDone,
}: {
  strokes: BoardStroke[];
  onClose: () => void;
  onDone: (made: BoardStroke[]) => void;
}) {
  const old = strokes.length === 1 && strokes[0]!.x !== undefined ? strokes[0]! : null;
  const ai = useHomeroomAi();
  const ask = useServerFn(askMarkingAi);
  const [picture] = useState(() => (old ? "" : inkPicture(strokes)));
  const [text, setText] = useState(old?.x ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  async function read() {
    setBusy(true);
    setError("");
    try {
      const data = {
        task: "formula" as const,
        model: "careful" as const,
        prompt: "Chép lại chữ viết tay trong ảnh.",
        images: [picture],
      };
      const r = await withKeys(ai.apiKey, async (apiKey) => {
        const first = await ask({ data: { ...data, apiKey } });
        return first.locationBlocked ? askMarking({ ...data, apiKey }) : first;
      });
      if (r.error) throw new Error(r.error);
      const lines = readLines(r.text);
      if (!lines.length) throw new Error("AI chưa đọc được phần này. Bạn viết rõ hơn hoặc gõ tay.");
      if (!gone.current) setText(lines.join("\n"));
    } catch (e) {
      if (!gone.current) setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
    } finally {
      if (!gone.current) setBusy(false);
    }
  }
  const lines = text
    .split("\n")
    .map((l) => mend(l.trim()))
    .filter(Boolean)
    .slice(0, 20);
  async function put() {
    const b = boxOf(strokes)!;
    // as large as the writing was, line for line
    const size =
      old?.w ?? Math.round(Math.min(54, Math.max(24, (b.h / Math.max(1, lines.length)) * 0.62)));
    // black or the colour most of it was written in
    const count = new Map<string, number>();
    for (const s of strokes) if (!s.m) count.set(s.c, (count.get(s.c) ?? 0) + s.p.length);
    const c = [...count].sort((x, y) => y[1] - x[1])[0]?.[0] ?? "#0f172a";
    let y = b.y;
    const made: BoardStroke[] = [];
    for (const x of lines) {
      const m = await measureFormula(x, size);
      made.push({
        id: crypto.randomUUID().slice(0, 13),
        c,
        w: size,
        x,
        t: plainOf(x),
        b: m,
        p: [Math.round(b.x), Math.round(y)],
      });
      y += m[1] + size * 0.35;
    }
    onDone(made);
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>{old ? "Sửa công thức" : "Đổi chữ viết tay thành công thức in"}</DialogTitle>
        <DialogDescription>
          {old
            ? "Công thức đặt giữa hai dấu $."
            : "AI chép lại đúng những gì đã viết. Thầy cô đọc lại, sửa nếu cần rồi mới thay lên bảng."}
        </DialogDescription>
        {!old && (
          <>
            <img
              src={`data:image/jpeg;base64,${picture}`}
              alt="Phần chữ viết tay đã chọn"
              className="max-h-52 w-full rounded border bg-white object-contain"
            />
            <AiKeyField />
            <Button
              className="justify-self-start"
              variant={text ? "outline" : "default"}
              disabled={busy || !ai.apiKey.trim()}
              onClick={() => void read()}
            >
              <Sparkles /> {busy ? "AI đang đọc…" : text ? "Đọc lại" : "AI đọc chữ viết"}
            </Button>
          </>
        )}
        {error && <p className="error-note">{error}</p>}
        {(text || old) && (
          <>
            <div
              className="grid gap-2 overflow-x-auto rounded-md border bg-white p-3 text-xl"
              aria-label="Xem trước"
            >
              {lines.map((l, i) => (
                <div key={i} dangerouslySetInnerHTML={{ __html: mathHtml(l) }} />
              ))}
            </div>
            <Textarea
              rows={Math.min(8, lines.length + 1)}
              aria-label="Nội dung, mỗi dòng một công thức"
              className="font-mono text-sm"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Hủy
          </Button>
          <Button disabled={busy || !lines.length} onClick={() => void put()}>
            {old ? "Lưu" : "Thay chữ viết tay"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
