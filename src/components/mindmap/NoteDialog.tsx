import { X } from "lucide-react";
import { MathText } from "@/components/MathText";
import { createPortal } from "react-dom";

/** The longer words behind a node. In full screen it has to live inside the full-screen box. */
export function NoteDialog({
  text,
  container,
  onClose,
}: {
  text: string;
  container?: HTMLElement | null;
  onClose: () => void;
}) {
  return createPortal(
    <div
      className="fixed inset-0 z-[70] grid place-items-center bg-black/40 p-4"
      onClick={onClose}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div
        role="dialog"
        aria-label="Ghi chú"
        className="relative max-h-[80vh] w-full max-w-2xl overflow-auto rounded-xl bg-card p-6 text-lg shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          autoFocus
          aria-label="Đóng ghi chú"
          className="absolute right-3 top-3 rounded p-1 hover:bg-muted"
          onClick={onClose}
        >
          <X size={20} />
        </button>
        <MathText text={text} className="whitespace-pre-line" />
      </div>
    </div>,
    container ?? document.body,
  );
}
