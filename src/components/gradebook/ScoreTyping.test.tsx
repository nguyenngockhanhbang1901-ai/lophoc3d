// Every way a mark gets typed into the gradebook: empty and filled boxes, keys added after the
// old mark (a phone tap leaves the caret at the end) or over a selection, Enter, arrows, a tap
// on another box, the automatic move after a whole mark, and runs down a whole column.
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { typedOver } from "./score-typing";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const fns = vi.hoisted(() => ({ saveScores: vi.fn() }));
vi.mock("@/lib/gradebook/gradebook.functions", () => fns);

import { ScoreGrid } from "./ScoreGrid";
import { defaultColumns } from "@/lib/gradebook/scores";
import type { BookData } from "@/lib/gradebook/gradebook.functions";

const NAMES = ["Lê Văn An", "Trần Thị Bình", "Phạm Văn Cường", "Võ Thị Dung"];
function book(gk: (number | null)[]): BookData {
  return {
    book: {
      id: "b1",
      classId: "c1",
      className: "11A3",
      subject: "Toán",
      semester: 1,
      schoolYear: "2026-2027",
      studentCount: NAMES.length,
      hasSmas: false,
      updatedAt: "",
      columns: defaultColumns(2),
      bonusTarget: "tx2",
      bonusRule: null,
      termFrom: "2026-09-05",
      termTo: "2027-01-14",
    },
    students: NAMES.map((fullName, i) => ({
      id: `s${i}`,
      fullName,
      studentCode: null,
      status: "dang_hoc",
    })),
    scores: gk.flatMap((num, i) =>
      num === null ? [] : [{ studentId: `s${i}`, key: "gk", num, txt: null }],
    ),
    bonus: [],
    subs: [],
    counts: {},
  } as BookData;
}

/** the grid as the gradebook page uses it: saved cells come back into the data */
function Page({ start }: { start: BookData }) {
  const [data, setData] = useState(start);
  return (
    <ScoreGrid
      data={data}
      onChanged={(cells) =>
        setData((d) => ({
          ...d,
          scores: [
            ...d.scores.filter(
              (s) => !cells.some((c) => c.studentId === s.studentId && c.key === s.key),
            ),
            ...cells.filter((c) => c.num !== null || c.txt),
          ],
        }))
      }
      onBonus={() => {}}
      onSubs={() => {}}
    />
  );
}

const box = (i: number) => screen.getByLabelText(`GK – ${NAMES[i]}`) as HTMLInputElement;
/** keys typed with the caret at the end of the box (what a phone tap often leaves) */
function typeAtEnd(el: HTMLInputElement, keys: string) {
  for (const k of keys) fireEvent.change(el, { target: { value: el.value + k } });
}
/** keys typed over the box's selected text */
function typeOverSelection(el: HTMLInputElement, keys: string) {
  let first = true;
  for (const k of keys) {
    fireEvent.change(el, { target: { value: first ? k : el.value + k } });
    first = false;
  }
}
const saved = () =>
  fns.saveScores.mock.calls.map((c) => {
    const cell = c[0].data.cells[0];
    return [cell.studentId, cell.num];
  });

beforeEach(() => {
  fns.saveScores.mockReset();
  fns.saveScores.mockResolvedValue({ saved: 1 });
});

describe("typedOver", () => {
  it.each([
    ["6,0", "6,07", "7"],
    ["6,0", "6,072", "72"],
    ["10,0", "10,08", "8"],
    ["6,0", "76,0", "7"],
    ["6,0", "6,70", "7"],
    ["", "5", "5"],
    ["6,0", "7", "7"],
    ["6,0", "6,", "6,"],
    ["6,0", "", ""],
    ["6,0", "65", "65"],
  ])("%s → %s keeps %s", (before, after, kept) => {
    expect(typedOver(before, after)).toBe(kept);
  });
});

type Step =
  | { type: string; over?: boolean }
  | { key: "Enter" | "ArrowDown" | "ArrowUp" | "Escape" }
  | { tapOther: true };

const cases: {
  name: string;
  start: number | null;
  steps: Step[];
  saves: (number | null)[];
  shows: string;
}[] = [
  { name: "53 on an empty box", start: null, steps: [{ type: "53" }], saves: [5.3], shows: "5,3" },
  { name: "20", start: null, steps: [{ type: "20" }], saves: [2], shows: "2,0" },
  { name: "10", start: null, steps: [{ type: "10" }], saves: [10], shows: "10,0" },
  { name: "05", start: null, steps: [{ type: "05" }], saves: [0.5], shows: "0,5" },
  { name: "99", start: null, steps: [{ type: "99" }], saves: [9.9], shows: "9,9" },
  { name: "7,25", start: null, steps: [{ type: "7,25" }], saves: [7.25], shows: "7,25" },
  { name: "7.25", start: null, steps: [{ type: "7.25" }], saves: [7.25], shows: "7,25" },
  {
    name: "7 Enter",
    start: null,
    steps: [{ type: "7" }, { key: "Enter" }],
    saves: [7],
    shows: "7,0",
  },
  {
    name: "0 Enter",
    start: null,
    steps: [{ type: "0" }, { key: "Enter" }],
    saves: [0],
    shows: "0,0",
  },
  {
    name: "7,5 Enter",
    start: null,
    steps: [{ type: "7,5" }, { key: "Enter" }],
    saves: [7.5],
    shows: "7,5",
  },
  {
    name: "7.5 then tap another box",
    start: null,
    steps: [{ type: "7.5" }, { tapOther: true }],
    saves: [7.5],
    shows: "7,5",
  },
  {
    name: "8 then tap another box",
    start: null,
    steps: [{ type: "8" }, { tapOther: true }],
    saves: [8],
    shows: "8,0",
  },
  {
    name: "7, Enter",
    start: null,
    steps: [{ type: "7," }, { key: "Enter" }],
    saves: [7],
    shows: "7,0",
  },
  {
    name: "9 arrow down",
    start: null,
    steps: [{ type: "9" }, { key: "ArrowDown" }],
    saves: [9],
    shows: "9,0",
  },
  { name: "6,0 + 72 at the end", start: 6, steps: [{ type: "72" }], saves: [7.2], shows: "7,2" },
  {
    name: "6,0 + 72 over selection",
    start: 6,
    steps: [{ type: "72", over: true }],
    saves: [7.2],
    shows: "7,2",
  },
  {
    name: "6,0 + 9 Enter at the end",
    start: 6,
    steps: [{ type: "9" }, { key: "Enter" }],
    saves: [9],
    shows: "9,0",
  },
  { name: "10,0 + 85 at the end", start: 10, steps: [{ type: "85" }], saves: [8.5], shows: "8,5" },
  {
    name: "5,5 + 7,25 at the end",
    start: 5.5,
    steps: [{ type: "7,25" }],
    saves: [7.25],
    shows: "7,25",
  },
  {
    name: "6,0 + 4 then tap another box",
    start: 6,
    steps: [{ type: "4" }, { tapOther: true }],
    saves: [4],
    shows: "4,0",
  },
  {
    name: "6,0 Escape keeps it",
    start: 6,
    steps: [{ type: "4" }, { key: "Escape" }, { tapOther: true }],
    saves: [],
    shows: "6,0",
  },
  {
    name: "6,0 Enter without typing",
    start: 6,
    steps: [{ key: "Enter" }],
    saves: [],
    shows: "6,0",
  },
  { name: "same mark again", start: 6, steps: [{ type: "60" }], saves: [], shows: "6,0" },
];

describe("typing one mark into the grid", () => {
  it.each(cases)("$name", async ({ start, steps, saves, shows }) => {
    render(<Page start={book([start, 3, null, null])} />);
    const el = box(0);
    act(() => el.focus());
    for (const s of steps) {
      if ("type" in s) (s.over ? typeOverSelection : typeAtEnd)(el, s.type);
      else if ("key" in s) fireEvent.keyDown(document.activeElement ?? el, { key: s.key });
      else act(() => box(3).focus());
    }
    await waitFor(() => expect(saved()).toEqual(saves.map((n) => ["s0", n])));
    await waitFor(() => expect(el.value).toBe(shows));
    // nothing else was saved afterwards
    await new Promise((r) => setTimeout(r, 20));
    expect(saved()).toEqual(saves.map((n) => ["s0", n]));
  });

  it("clears a mark: delete the text and leave the box", async () => {
    render(<Page start={book([6, null, null, null])} />);
    const el = box(0);
    act(() => el.focus());
    fireEvent.change(el, { target: { value: "" } });
    act(() => box(3).focus());
    await waitFor(() => expect(saved()).toEqual([["s0", null]]));
    expect(el.value).toBe("");
  });

  it("corrects a mark: backspace then a new decimal", async () => {
    render(<Page start={book([6, null, null, null])} />);
    const el = box(0);
    act(() => el.focus());
    fireEvent.change(el, { target: { value: "6," } });
    typeAtEnd(el, "5");
    fireEvent.keyDown(el, { key: "Enter" });
    await waitFor(() => expect(saved()).toEqual([["s0", 6.5]]));
    expect(el.value).toBe("6,5");
  });

  it("stops at two decimals: 1,234 saves 1,23 and the 4 goes to the next student", async () => {
    render(<Page start={book([null, null, null, null])} />);
    act(() => box(0).focus());
    typeAtEnd(box(0), "1,23");
    typeAtEnd(document.activeElement as HTMLInputElement, "4");
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    await waitFor(() =>
      expect(saved()).toEqual([
        ["s0", 1.23],
        ["s1", 4],
      ]),
    );
  });

  it("marks an impossible mark red and saves nothing", async () => {
    render(<Page start={book([null, null, null, null])} />);
    const el = box(0);
    act(() => el.focus());
    typeAtEnd(el, "7a");
    fireEvent.keyDown(el, { key: "Enter" });
    expect(el.className).toContain("border-red-500");
    await new Promise((r) => setTimeout(r, 20));
    expect(saved()).toEqual([]);
  });
});

describe("typing down a whole column", () => {
  it.each([
    ["empty column, caret at the end", [null, null, null, null], false],
    ["full column, caret at the end", [6, 10, 4.5, 7.25], false],
    ["full column, text selected", [6, 10, 4.5, 7.25], true],
    ["mixed column", [6, null, 4, null], false],
  ] as const)("%s: 53 72 10 05 go to the four students", async (_, start, over) => {
    render(<Page start={book([...start])} />);
    act(() => box(0).focus());
    for (const keys of ["53", "72", "10", "05"]) {
      const el = document.activeElement as HTMLInputElement;
      (over ? typeOverSelection : typeAtEnd)(el, keys);
    }
    await waitFor(() =>
      expect(saved()).toEqual([
        ["s0", 5.3],
        ["s1", 7.2],
        ["s2", 10],
        ["s3", 0.5],
      ]),
    );
    await waitFor(() =>
      expect([0, 1, 2, 3].map((i) => box(i).value)).toEqual(["5,3", "7,2", "10,0", "0,5"]),
    );
  });

  it("slow saves still keep each student's own mark", async () => {
    fns.saveScores.mockImplementation(
      () => new Promise((r) => setTimeout(() => r({ saved: 1 }), 30)),
    );
    render(<Page start={book([6, 6, 6, 6])} />);
    act(() => box(0).focus());
    for (const keys of ["53", "7", "81", "9"]) {
      const el = document.activeElement as HTMLInputElement;
      typeAtEnd(el, keys);
      if (keys.length === 1) fireEvent.keyDown(el, { key: "Enter" });
    }
    await waitFor(() =>
      expect(saved()).toEqual([
        ["s0", 5.3],
        ["s1", 7],
        ["s2", 8.1],
        ["s3", 9],
      ]),
    );
    await waitFor(() =>
      expect([0, 1, 2, 3].map((i) => box(i).value)).toEqual(["5,3", "7,0", "8,1", "9,0"]),
    );
  });
});
