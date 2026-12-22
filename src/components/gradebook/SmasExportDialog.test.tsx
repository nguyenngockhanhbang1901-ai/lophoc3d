import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SmasExportDialog } from "./SmasExportDialog";
import { BEST, defaultPick, exportSlots } from "@/lib/gradebook/smas-plan";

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
        students={[]}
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
    expect(onExport).toHaveBeenCalledWith({ E: "tx1", F: "tx3", I: "gk" }, []);
  });

  it("keeps the first column and takes the highest marks of the others, with a preview", () => {
    const six = [1, 2, 3, 4, 5, 6].map((n) => ({
      key: `tx${n}`,
      kind: "tx" as const,
      label: `TX${n}`,
    }));
    const four = exportSlots(six, { tx1: "E", tx2: "F", tx3: "G", tx4: "H" });
    const onExport = vi.fn();
    render(
      <SmasExportDialog
        columns={six}
        slots={four}
        filled={{}}
        initial={defaultPick(six, four)}
        students={[
          { id: "a", name: "An", values: { tx1: 7, tx2: 1, tx3: 9, tx4: 5, tx5: 6, tx6: 8 } },
        ]}
        onClose={() => undefined}
        onExport={onExport}
      />,
    );
    const row = () => screen.getByText("An").closest("tr")!.textContent;
    fireEvent.click(screen.getByRole("button", { name: "Giữ cột đầu, còn lại lấy lớn nhất" }));
    expect(row()).toBe("An7,0 TX19,0 TX36,0 TX58,0 TX6");
    fireEvent.click(screen.getByLabelText("TX3")); // not considered
    expect(row()).toBe("An7,0 TX15,0 TX46,0 TX58,0 TX6");
    fireEvent.click(screen.getByRole("button", { name: "Xuất file SMAS" }));
    expect(onExport).toHaveBeenCalledWith({ E: "tx1", F: BEST, G: BEST, H: BEST }, ["tx3"]);
  });
});
