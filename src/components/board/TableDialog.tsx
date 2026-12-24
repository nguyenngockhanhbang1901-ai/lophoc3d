// Bảng biến thiên, bảng xét dấu for the whiteboard: the form of the slide editor.
import type { VarTable } from "@/lib/slides/var-table";
import { TableForm } from "../slides/SpecialDialogs";

export function TableDialog({
  kind,
  onDraw,
  onClose,
}: {
  kind: "vartable" | "signtable";
  onDraw: (t: VarTable, blank: boolean) => void;
  onClose: () => void;
}) {
  return (
    <TableForm el={null} kind={kind} onSave={() => undefined} onClose={onClose} onBoard={onDraw} />
  );
}
