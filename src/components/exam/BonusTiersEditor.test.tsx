import { oddTiers } from "@/lib/exam/assignment";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BonusTiersEditor, defaultTiers, editableTiers, tiersProblem } from "./BonusTiersEditor";
import { tierPoints, tiersText, type BonusTier } from "@/lib/exam/assignment";

let last: BonusTier[] = [];
function Harness() {
  const [tiers, setTiers] = useState(defaultTiers(10));
  last = tiers;
  return <BonusTiersEditor tiers={tiers} scale={10} onChange={setTiers} />;
}
const set = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** the teacher's example */
const ASKED: BonusTier[] = [
  { from: 9, to: 10, points: 2 },
  { from: 0, under: 3.5, points: -2 },
  { from: 3.5, to: 4.9, points: -1 },
];

describe("các khoảng cộng / trừ", () => {
  it("sets the teacher's ranges, everything else left alone", () => {
    render(<Harness />);
    expect(screen.getByText("Áp dụng: từ 5 trở lên: +1 · dưới 5: −1")).toBeTruthy();
    set("Khoảng 1: kiểu", "range");
    set("Khoảng 1: từ điểm", "9");
    set("Khoảng 1: số điểm", "2");
    set("Khoảng 2: dưới điểm", "3.5");
    set("Khoảng 2: số điểm", "2");
    fireEvent.click(screen.getByRole("button", { name: "Thêm khoảng" }));
    expect(last[2]).toEqual({ from: 3.5, to: 8.9, points: 1 }); // the scores still free
    set("Khoảng 3: đến điểm", "4.9");
    set("Khoảng 3: cộng hay trừ", "minus");
    expect(last).toEqual(ASKED);
    expect(
      screen.getByText(
        "Áp dụng: từ 9 đến 10: +2 · từ 3,5 đến 4,9: −1 · dưới 3,5: −2 · còn lại: giữ nguyên",
      ),
    ).toBeTruthy();
    set("Khoảng 3: đến điểm", "9.5");
    expect(screen.getByText(/trùng nhau ở điểm 9/)).toBeTruthy();
    set("Khoảng 3: đến điểm", "12");
    expect(screen.getByText(/không được lớn hơn 10/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Bỏ khoảng 3" }));
    expect(last).toHaveLength(2);
  });

  it("gives each score the points of its range, with no hole between 4,9 and 5", () => {
    const at = (s: number) => tierPoints(s, ASKED);
    expect([0, 3.47, 3.5, 4.9, 4.93, 4.99].map(at)).toEqual([-2, -2, -1, -1, -1, -1]);
    expect([5, 7, 8.99, 9, 10].map(at)).toEqual([0, 0, 0, 2, 2]);
    expect(tiersProblem(ASKED, 10)).toBeNull();
    expect(tiersProblem([{ from: 6, to: 5, points: 1 }], 10)).toMatch("điểm nhỏ đến điểm lớn");
  });

  it("reads the steps saved before as the same ranges", () => {
    const old = [
      { from: 8.5, points: 2 },
      { from: 7, points: 1 },
      { from: 0, points: -1 },
    ];
    const rows = editableTiers(old, 10);
    expect(rows).toEqual([
      { from: 8.5, points: 2 },
      { from: 7, to: 8.4, points: 1 },
      { from: 0, under: 7, points: -1 },
    ]);
    for (const s of [0, 6.99, 7, 8.49, 8.5, 10])
      expect(tierPoints(s, rows)).toBe(tierPoints(s, old));
    expect(tiersText(old)).toBe("từ 8,5 trở lên: +2 · từ 7 đến dưới 8,5: +1 · dưới 7: −1");
  });
});

describe("a range that looks like a slip", () => {
  it("points at a higher score that loses more than a lower one", () => {
    expect(
      oddTiers([
        { from: 7, points: 2.5 },
        { from: 6, to: 6.9, points: -1.5 },
        { from: 5, to: 5.9, points: 1 },
        { from: 3.5, to: 4.9, points: -1 },
        { from: 0, under: 3.5, points: -1.5 },
      ]),
    ).toBe("“từ 6 đến 6,9: −1,5” trong khi điểm thấp hơn “từ 5 đến 5,9: +1”");
    expect(
      oddTiers([
        { from: 9, points: 2 },
        { from: 3.5, to: 4.9, points: -1 },
        { from: 0, under: 3.5, points: -2 },
      ]),
    ).toBeNull();
  });
});
