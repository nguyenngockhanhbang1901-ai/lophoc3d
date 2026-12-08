import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { cardLayout } from "@/lib/exam/paper";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const fns = vi.hoisted(() => ({
  paperSheets: vi.fn(),
  redrawPaperSheets: vi.fn(),
  savePaperScan: vi.fn(),
}));
vi.mock("@/lib/exam/paper.functions", () => fns);
import { AnswerCard, PaperPrint } from "./PaperExam";

const Q1 = "11111111-1111-4111-8111-111111111111";
const Q2 = "22222222-2222-4222-8222-222222222222";

describe("PaperPrint", () => {
  it("prints each student's own exam with the answer card on top", async () => {
    fns.paperSheets.mockResolvedValue({
      made: 2,
      assignment: {
        id: "a",
        title: "Kiểm tra 15 phút",
        className: "11A1",
        durationMinutes: 15,
        scale: 10,
      },
      bodies: {
        [Q1]: {
          stem: "Hai đường thẳng $a \\ss b$ thì",
          media: null,
          explanation: "",
          data: {
            kind: "mcq",
            options: ["cắt nhau", "song song", "chéo nhau", "trùng nhau"],
            correct: 1,
          },
        },
        [Q2]: {
          stem: "Xét tính đúng sai",
          media: null,
          explanation: "",
          data: {
            kind: "tf",
            statements: ["s1", "s2", "s3", "s4"],
            correct: [true, true, false, false],
          },
        },
      },
      sheets: [
        {
          id: "0f8fad5b-d9cb-469f-a165-70867728950e",
          studentId: "s1",
          fullName: "Nguyễn Văn An",
          studentCode: null,
          code: "123456",
          qr: "LH1.0F8FAD5BD9CB469FA16570867728950E.0123456789",
          items: [
            {
              slot: 0,
              questionId: Q1,
              kind: "mcq",
              points: 4,
              poolNumber: 1,
              optionOrder: [3, 2, 1, 0],
            },
            {
              slot: 1,
              questionId: Q2,
              kind: "tf",
              points: 6,
              poolNumber: 1,
              optionOrder: null,
              statementOrder: [1, 0, 2, 3],
            },
          ],
          scannedAt: null,
          score: null,
        },
      ],
    });
    render(<PaperPrint assignmentId="a" onClose={() => {}} />);
    expect(await screen.findByText("Họ tên: Nguyễn Văn An")).toBeTruthy();
    expect(screen.getByText(/Mã phiếu: 123456/)).toBeTruthy();
    // options in this student's order
    const options = screen
      .getAllByText(/cắt nhau|song song|chéo nhau|trùng nhau/)
      .map((e) => e.textContent);
    expect(options).toEqual(["trùng nhau", "chéo nhau", "song song", "cắt nhau"]);
    expect(screen.getByText("s2")).toBeTruthy();
    expect(screen.getByText("PHẦN I. Trắc nghiệm nhiều lựa chọn", { selector: "h3" })).toBeTruthy();
    // the card has only Phần I and II, 4 + 8 bubbles
    expect(screen.queryByText("PHẦN III. Trả lời ngắn")).toBeNull();
    expect(fns.paperSheets).toHaveBeenCalledWith({ data: { assignmentId: "a", prepare: true } });
  });
});

describe("AnswerCard", () => {
  it("lets the teacher tap a bubble to change what was read", () => {
    const layout = cardLayout(["mcq", "mcq"]);
    const toggle = vi.fn();
    const { container } = render(
      <AnswerCard
        layout={layout}
        qr="LH1.0F8FAD5BD9CB469FA16570867728950E.0123456789"
        lines={["Họ tên: An"]}
        marks={layout.bubbles.map((_, i) => i === 1)}
        unsure={layout.bubbles.map(() => false)}
        onToggle={toggle}
      />,
    );
    const groups = container.querySelectorAll("g");
    expect(groups).toHaveLength(8);
    fireEvent.click(groups[5]!);
    expect(toggle).toHaveBeenCalledWith(5);
  });
});

describe("optionColumns", () => {
  it("puts four short options on a line, two medium ones, long ones one each", async () => {
    const { optionColumns } = await import("@/lib/exam/paper");
    expect(
      optionColumns(["$MN \\ss (ABCD)$", "$MN \\ss SO$", "$MN$ cắt $BD$", "$MN \\perp AC$"], false),
    ).toBe(4);
    // "giao điểm của NP và CD" wraps in a quarter of the page: two a line
    expect(
      optionColumns(
        [
          "giao điểm của $NP$ và $CD$",
          "giao điểm của $NP$ và $DA$",
          "giao điểm của $NP$ và $BC$",
          "giao điểm của $NP$ và $AB$",
        ],
        false,
      ),
    ).toBe(2);
    expect(
      optionColumns(
        ["Cả ba trường hợp trên đều có thể xảy ra, tùy vị trí của hai đường thẳng.", "a", "b", "c"],
        false,
      ),
    ).toBe(1);
    expect(optionColumns(["a", "b", "c", "d"], true)).toBe(2);
  });

  it("beside a figure (60 % of the line) fewer fit; đúng/sai statements go at most two a line", async () => {
    const { optionColumns } = await import("@/lib/exam/paper");
    const nps = ["giao điểm của $NP$ và $CD$", "giao điểm của $NP$ và $DA$", "b", "c"];
    expect(optionColumns(nps, false, 0.6)).toBe(2);
    expect(optionColumns(["$B'C$", "$B'C'$", "$BC$", "$AB$"], false, 0.6)).toBe(4);
    expect(optionColumns(["Đúng.", "Sai.", "Có.", "Không."], false, 1, "tf")).toBe(2);
    expect(
      optionColumns(
        ["Gọi $O$ là giao điểm của $AB'$ và $A'B$. Giao tuyến của hai mặt phẳng là $C'O$.", "a"],
        false,
        1,
        "tf",
      ),
    ).toBe(1);
  });
});

describe("EditList (scanner corrections)", () => {
  it("lets the teacher confirm a doubtful bubble or set the answer the student meant", async () => {
    const { useState } = await import("react");
    const { answersFromMarks } = await import("@/lib/exam/paper");
    const { EditList, issuesOf } = await import("./PaperExam");
    type P = import("./PaperExam").Pending;
    const kinds = ["mcq", "mcq"] as const;
    const layout = cardLayout([...kinds]);
    // question 1: B and C both dark (an answer rubbed out badly); question 2: A, but faint
    const read = layout.bubbles.map(
      (b) =>
        (b.item === 0 && b.value.kind === "mcq" && [1, 2].includes(b.value.choice)) ||
        (b.item === 1 && b.value.kind === "mcq" && b.value.choice === 0),
    );
    const unsure = layout.bubbles.map(
      (b) => b.item === 1 && b.value.kind === "mcq" && b.value.choice === 0,
    );
    const base = {
      sheet: {
        id: "s",
        studentId: "st",
        fullName: "An",
        studentCode: null,
        code: "123456",
        qr: "q",
        items: kinds.map((kind, i) => ({
          slot: i,
          questionId: Q1,
          kind,
          points: 5,
          poolNumber: 1,
          optionOrder: null,
        })),
        scannedAt: null,
        score: null,
      },
      qr: "q",
      layout,
      marks: read,
      unsure,
      read,
    } as unknown as P;
    let latest: P = base;
    function Host() {
      const [p, setP] = useState<P>({
        ...base,
        rows: [...new Set(issuesOf(base).map((x) => x.item))],
        confirmed: [],
        photo: null,
      });
      latest = p;
      const { answers } = answersFromMarks([...kinds], layout.bubbles, p.marks);
      return (
        <EditList pending={p} answers={answers} issues={issuesOf(p)} onChange={(f) => setP(f)} />
      );
    }
    render(<Host />);
    expect(screen.getByText("Cần xem lại 2 câu")).toBeTruthy();
    // Câu 1: the student meant C
    const rows = screen.getAllByRole("listitem");
    fireEvent.click(within(rows[0]!).getByRole("button", { name: "C" }));
    // Câu 2: the faint A is right
    fireEvent.click(within(rows[1]!).getByRole("button", { name: /Đúng như vậy/ }));
    expect(screen.getByText("Đã xác nhận hết, bấm Lưu")).toBeTruthy();
    expect(answersFromMarks([...kinds], layout.bubbles, latest.marks).answers).toEqual([
      { kind: "mcq", choice: 2 },
      { kind: "mcq", choice: 0 },
    ]);
    expect(issuesOf(latest)).toEqual([]);
  });
});
