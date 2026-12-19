import { describe, expect, it } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { StationEditor } from "./StationEditor";
import { stationSettingsSchema, type StationSettings } from "@/lib/exam/station";

function Harness({ onState }: { onState: (s: StationSettings) => void }) {
  const [station, setStation] = useState(stationSettingsSchema.parse({}));
  return (
    <StationEditor
      kinds={["mcq", "mcq", "tf"]}
      station={station}
      locked={false}
      onChange={(s) => {
        setStation(s);
        onState(s);
      }}
    />
  );
}

describe("chạy trạm settings", () => {
  it("sets one time for all, then a time for each question and statement", () => {
    let last = stationSettingsSchema.parse({});
    render(<Harness onState={(s) => (last = s)} />);
    fireEvent.click(screen.getByLabelText(/Chạy trạm/));
    expect(last.enabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Mỗi câu trắc nghiệm 4 lựa chọn"), {
      target: { value: "10" },
    });
    expect(screen.getByText("2 phút 20 giây")).toBeTruthy(); // 10 + 10 + 4 × 30
    fireEvent.click(screen.getByLabelText("Riêng từng câu, từng ý"));
    expect(last.perSlot).toEqual({ "0": 10, "1": 10, "2": [30, 30, 30, 30] });
    fireEvent.change(screen.getByLabelText("Câu 3 ý d"), { target: { value: "45" } });
    expect(last.perSlot["2"]).toEqual([30, 30, 30, 45]);
    fireEvent.click(screen.getByLabelText(/Đồng loạt/));
    expect(last.perSlot).toEqual({});
  });
});
