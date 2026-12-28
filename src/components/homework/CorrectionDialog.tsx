// "Sửa bài tập" of an online exam (teacher): the deadline and note before turning it on.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { AssignmentSummary } from "@/lib/exam/assignments.functions";
import { SHOW_KEY, SHOW_KEY_LABEL, type ShowKey } from "@/lib/homework/homework";
import { MODE_LABEL, MODES, type Mode } from "@/lib/homework/ai-review";
import { fromLocalInput, toLocalInput } from "./local-time";

/** 21:00 (Việt Nam) two days after the exam closes, or after today when it is already over. */
export function defaultDeadline(examCloses: string, now = Date.now()): string {
  const d = new Date(Math.max(now, new Date(examCloses).getTime()) + 2 * 86_400_000 + 7 * 3600_000);
  d.setUTCHours(21 - 7, 0, 0, 0);
  return d.toISOString();
}

export function CorrectionDialog({
  assignment: a,
  busy,
  error,
  onClose,
  onSave,
}: {
  assignment: AssignmentSummary;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (v: {
    closesAt: string;
    note: string;
    showKey: ShowKey;
    mode: Mode;
    /** "Tự trừ điểm không làm bài" when turning it on */
    penalty: boolean;
  }) => void;
}) {
  const [closesAt, setClosesAt] = useState(a.correction?.closesAt ?? defaultDeadline(a.closesAt));
  const [note, setNote] = useState(a.correction?.note ?? "");
  const [showKey, setShowKey] = useState<ShowKey>(a.correction?.showKey ?? "after_close");
  const [mode, setMode] = useState<Mode>(a.correction?.mode ?? "tell");
  const [penalty, setPenalty] = useState(true);
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogTitle>Sửa bài tập · {a.title}</DialogTitle>
        <DialogDescription>
          Mỗi học sinh lớp {a.className} chỉ thấy những câu mình làm sai hoặc bỏ trống, làm lại ra
          vở rồi chụp ảnh gửi từng câu.{" "}
          {a.state === "closed"
            ? "Học sinh thấy ngay sau khi lưu."
            : "Học sinh thấy khi bài thi đã đóng."}
        </DialogDescription>
        {error && <p className="error-note">{error}</p>}
        <div className="grid gap-3">
          <label className="grid gap-1 text-sm">
            Hạn nộp bài sửa
            <Input
              type="datetime-local"
              value={toLocalInput(closesAt)}
              onChange={(e) => e.target.value && setClosesAt(fromLocalInput(e.target.value))}
            />
          </label>
          <fieldset className="grid gap-2 text-sm">
            <legend className="mb-1">Chấm bài sửa</legend>
            {MODES.map((m) => (
              <label key={m} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="fix-mode"
                  className="size-4"
                  checked={mode === m}
                  onChange={() => setMode(m)}
                />
                {MODE_LABEL[m]}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1 text-sm">
            Đáp án, lời giải ở phần sửa bài
            <select
              className="entry-select"
              value={showKey}
              onChange={(e) => setShowKey(e.target.value as ShowKey)}
            >
              {SHOW_KEY.map((k) => (
                <option key={k} value={k}>
                  {k === "after_close" ? "Cho xem sau hạn nộp" : SHOW_KEY_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Lời nhắn cho học sinh (không bắt buộc)
            <Input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
          </label>
          {!a.correction && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={penalty}
                onChange={(e) => setPenalty(e.target.checked)}
              />
              <span>
                Tự trừ điểm không làm bài: hết hạn, em sửa dưới một nửa số câu hoặc không gửi gì sẽ
                chờ thầy cô xác nhận; đồng ý thì trừ vào mục Không làm bài tập của sổ điểm cá nhân.
              </span>
            </label>
          )}
          <p className="text-xs text-muted-foreground">
            Trong thời gian sửa bài, mục xem lại bài thi của học sinh tạm ẩn đáp án để các em không
            chép lại.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Hủy
            </Button>
            <Button
              disabled={busy}
              onClick={() => onSave({ closesAt, note, showKey, mode, penalty })}
            >
              {busy ? "Đang lưu…" : a.correction ? "Lưu" : "Bật sửa bài tập"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
