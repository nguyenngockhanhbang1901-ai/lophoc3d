// Bảng biến thiên, bảng xét dấu for the whiteboard: the form of the slide editor.
import type { VarTable } from "@/lib/slides/var-table";
import { TableForm } from "../slides/SpecialDialogs";

/** the table put on the board last, kept until the page is closed */
const last: Partial<Record<"vartable" | "signtable", VarTable>> = {};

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
    <TableForm
      el={null}
      kind={kind}
      again={last[kind]}
      onSave={() => undefined}
      onClose={onClose}
      onBoard={(t, blank) => {
        last[kind] = t;
        onDraw(t, blank);
      }}
    />
  );
}
