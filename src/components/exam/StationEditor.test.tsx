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

describe("chạy trạm: nội dung từng câu", () => {
  it("shows each question's content next to its time, and says so for bank-drawn ones", () => {
    const body = {
      stem: "Nội dung câu một",
      media: null,
      explanation: "",
      data: { kind: "mcq", options: ["A1", "B1", "C1", "D1"], correct: 0 },
    } as const;
    render(
      <StationEditor
        kinds={["mcq", "mcq"]}
        questions={[body as never, null]}
        station={stationSettingsSchema.parse({ enabled: true, perSlot: { "0": 20, "1": 40 } })}
        locked={false}
        onChange={() => undefined}
      />,
    );
    expect(screen.getByText(/Nội dung câu một/)).toBeTruthy();
    expect(screen.getByText(/Câu rút ngẫu nhiên từ ngân hàng/)).toBeTruthy();
    expect(screen.getByLabelText("Câu 1")).toHaveProperty("value", "20");
    expect(screen.getByLabelText("Câu 2")).toHaveProperty("value", "40");
  });
});

describe("chạy trạm: gõ thời gian", () => {
  it("lets the teacher clear the box and type a new number", () => {
    let last = stationSettingsSchema.parse({});
    render(<Harness onState={(s) => (last = s)} />);
    fireEvent.click(screen.getByLabelText(/Chạy trạm/));
    fireEvent.click(screen.getByLabelText("Riêng từng câu, từng ý"));
    const box = screen.getByLabelText("Câu 1") as HTMLInputElement;
    const type = (value: string) => fireEvent.change(box, { target: { value } });
    fireEvent.focus(box);
    type("3");
    type("");
    expect(box.value).toBe("");
    type("1");
    expect(box.value).toBe("1");
    type("120");
    fireEvent.blur(box);
    expect(last.perSlot["0"]).toBe(120);
    // left empty: back to the time it had; too small: the shortest allowed
    fireEvent.focus(box);
    type("12");
    type("");
    fireEvent.blur(box);
    expect(box.value).toBe("120");
    fireEvent.focus(box);
    type("1");
    fireEvent.blur(box);
    expect(last.perSlot["0"]).toBe(3);
  });
});
