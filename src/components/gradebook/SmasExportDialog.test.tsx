import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SmasExportDialog } from "./SmasExportDialog";
import { defaultPick, exportSlots } from "@/lib/gradebook/smas-plan";

const cols = [
  { key: "tx1", kind: "tx" as const, label: "TX1", smasCode: "TX1" },
  { key: "tx2", kind: "tx" as const, label: "TX2", smasCode: "TX2" },
  { key: "gk", kind: "gk" as const, label: "GK", smasCode: "DDGgk" },
  { key: "tx3", kind: "tx" as const, label: "TX3" },
];
const slots = exportSlots(cols, { tx1: "E", tx2: "F", gk: "I" });

describe("SmasExportDialog", () => {
  it("lets the teacher put another book column into a SMAS column, refusing one used twice", () => {
    const onExport = vi.fn();
    render(
      <SmasExportDialog
        columns={cols}
        slots={slots}
        filled={{ tx1: 30, tx2: 0, tx3: 28 }}
        initial={defaultPick(cols, slots)}
        onClose={() => undefined}
        onExport={onExport}
      />,
    );
    // GK has nothing to choose: not listed
    expect(screen.queryByLabelText("Cột GK của SMAS")).toBeNull();
    expect(screen.getByText(/Không xuất: TX3 \(28 điểm\)/)).toBeTruthy();
    const tx2 = screen.getByLabelText("Cột TX2 của SMAS");
    fireEvent.change(tx2, { target: { value: "tx1" } });
    expect(screen.getByText(/đang được chọn cho nhiều cột SMAS/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Xuất file SMAS" })).toHaveProperty("disabled", true);
    fireEvent.change(tx2, { target: { value: "tx3" } });
    fireEvent.click(screen.getByRole("button", { name: "Xuất file SMAS" }));
    expect(onExport).toHaveBeenCalledWith({ E: "tx1", F: "tx3", I: "gk" });
  });
});
