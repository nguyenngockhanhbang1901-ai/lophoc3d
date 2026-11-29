import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MutableRefObject } from "react";
import type { CameraView, SolidFigure } from "@/lib/solids/figure";

// The real scene needs WebGL; this one reports a fixed camera, as the orbit would.
vi.mock("./SolidView", () => ({
  default: ({
    figure,
    viewRef,
  }: {
    figure: SolidFigure;
    viewRef?: MutableRefObject<(() => CameraView) | null>;
  }) => {
    if (viewRef)
      viewRef.current = () => ({ eye: [9, -12, 10], target: [1.5, 1.5, 1.5], up: [0, 0, 1] });
    return <div data-testid="scene" data-points={Object.keys(figure.points).join(",")} />;
  },
}));
import { SolidExtrasDialog } from "./SolidExtrasDialog";
import { solidFigure } from "@/lib/solids/catalog";

afterEach(cleanup);

const pick = (label: string, value: string, nth = 0) =>
  fireEvent.change(screen.getAllByRole("combobox", { name: label })[nth]!, { target: { value } });

describe("SolidExtrasDialog", () => {
  it("adds a midpoint and a segment, shows them on the model and saves", async () => {
    const onSave = vi.fn();
    render(
      <SolidExtrasDialog
        base={solidFigure("lap-phuong")!}
        initial={undefined}
        onSave={onSave}
        onCapture={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await screen.findByTestId("scene");
    pick("Đầu 1", "A");
    pick("Đầu 2", "B");
    fireEvent.click(screen.getByRole("button", { name: "Thêm điểm" }));
    expect(screen.getByText("M là trung điểm của AB")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("scene").dataset["points"]).toContain(",M"));

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Đoạn" }));
    fireEvent.click(screen.getByRole("tab", { name: "Đoạn" }));
    pick("Từ", "M", 0);
    pick("Đến", "C'", 0);
    fireEvent.click(screen.getByRole("radio", { name: "Đỏ" }));
    fireEvent.click(screen.getByRole("button", { name: "Nối đoạn thẳng" }));
    expect(screen.getByText("Đoạn MC'")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Lưu vào slide" }));
    expect(onSave).toHaveBeenCalledWith({
      points: [{ kind: "mid", name: "M", a: "A", b: "B" }],
      segments: [{ from: "M", to: "C'", tone: "second" }],
      planes: [],
      marks: [],
      unlabeled: [],
    });
  });

  it("explains a point that cannot exist and captures a black-on-white picture", async () => {
    const onCapture = vi.fn();
    render(
      <SolidExtrasDialog
        base={solidFigure("lap-phuong")!}
        initial={undefined}
        onSave={vi.fn()}
        onCapture={onCapture}
        onClose={vi.fn()}
      />,
    );
    await screen.findByTestId("scene");
    fireEvent.change(screen.getByRole("combobox", { name: "Loại điểm" }), {
      target: { value: "meet" },
    });
    pick("Đường 1 qua", "A");
    pick("và", "B", 0);
    pick("Đường 2 qua", "C");
    pick("và", "C'", 1);
    fireEvent.click(screen.getByRole("button", { name: "Thêm điểm" }));
    expect(screen.getByRole("alert").textContent).toContain("chéo nhau");
    fireEvent.click(screen.getByRole("button", { name: "Thêm điểm" }));
    expect(screen.queryByText(/giao điểm của AB/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Chụp ảnh góc nhìn này/ }));
    const [src, alt] = onCapture.mock.calls[0] as [string, string];
    expect(src.startsWith("data:image/svg+xml;base64,")).toBe(true);
    const svg = new TextDecoder().decode(
      Uint8Array.from(atob(src.split(",")[1]!), (c) => c.charCodeAt(0)),
    );
    expect(svg).toContain('fill="#ffffff"');
    expect(svg.match(/stroke-dasharray/g)).toHaveLength(3);
    expect(alt).toBe("Hình lập phương ABCD.A'B'C'D'");
  });
});
