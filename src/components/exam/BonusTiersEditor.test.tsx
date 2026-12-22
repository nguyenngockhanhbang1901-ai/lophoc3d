import { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BonusTiersEditor, defaultTiers, tiersProblem } from "./BonusTiersEditor";
import { tierPoints, tiersText, type BonusTier } from "@/lib/exam/assignment";

let last: BonusTier[] = [];
function Harness() {
  const [tiers, setTiers] = useState(defaultTiers(10));
  last = tiers;
  return <BonusTiersEditor tiers={tiers} scale={10} onChange={setTiers} />;
}

describe("các mức cộng / trừ", () => {
  it("starts with two steps, takes more, and changes or removes them", () => {
    render(<Harness />);
    expect(screen.getByText("Áp dụng: từ 5: +1 · dưới 5: −1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thêm mức" }));
    fireEvent.change(screen.getByLabelText("Mức 1: từ điểm"), { target: { value: "8" } });
    expect(screen.getByText("Áp dụng: từ 8: +2 · từ 5 đến dưới 8: +1 · dưới 5: −1")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Còn lại: số điểm"), { target: { value: "0.5" } });
    expect(last.at(-1)).toEqual({ from: 0, points: -0.5 });
    fireEvent.change(screen.getByLabelText("Còn lại: cộng hay trừ"), { target: { value: "none" } });
    expect(last.at(-1)).toEqual({ from: 0, points: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Bỏ mức 1" }));
    expect(last).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Mức 1: từ điểm"), { target: { value: "12" } });
    expect(screen.getByText(/không được lớn hơn 10/)).toBeTruthy();
  });

  it("gives the points of the highest step reached, in any order", () => {
    const tiers = [
      { from: 0, points: -1 },
      { from: 8, points: 2 },
      { from: 5, points: 1 },
    ];
    expect([0, 4.99, 5, 7.9, 8, 10].map((s) => tierPoints(s, tiers))).toEqual([-1, -1, 1, 1, 2, 2]);
    expect(tierPoints(3, [{ from: 5, points: 1 }])).toBe(0);
    expect(tiersText([{ from: 2.5, points: 0 }])).toBe("từ 2,5: 0");
    expect(tiersProblem([...tiers, { from: 5, points: 3 }], 10)).toMatch("cùng một điểm");
  });
});
