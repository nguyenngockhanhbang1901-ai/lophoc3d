import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { SlideCanvas } from "./SlideCanvas";
import type { Slide } from "@/lib/slides/types";

const base = { text: "", anim: "enter" as const, x: 10, y: 10, w: 30, h: 20 };
const slide: Slide = {
  id: "s",
  layout: "blank",
  order: ["sh", "ln", "tb", "list"],
  bg: { color: "#fef3c7" },
  elements: [
    {
      ...base,
      id: "sh",
      type: "shape",
      shape: "star5",
      fill: "#ff0000",
      text: "Sao",
      anim: "immediate",
    },
    {
      ...base,
      id: "ln",
      type: "line",
      stroke: "#000000",
      strokeW: 2,
      headEnd: "triangle",
      anim: "immediate",
    },
    {
      ...base,
      id: "tb",
      type: "table",
      anim: "immediate",
      table: {
        cols: [1, 1],
        rows: [
          {
            h: 1,
            cells: [
              { text: "Gộp", colSpan: 2 },
              { text: "", covered: true },
            ],
          },
          { h: 1, cells: [{ text: "a" }, { text: "$b$" }] },
        ],
      },
    },
    {
      ...base,
      id: "list",
      type: "text",
      byParagraph: true,
      rich: [{ runs: [{ t: "Một", b: true }] }, { runs: [{ t: "Hai" }] }],
      text: "Một\nHai",
    },
  ],
};

describe("drawing the new kinds of element", () => {
  it("draws shapes, lines, tables, the background and paragraphs one Enter at a time", () => {
    const { container, rerender } = render(<SlideCanvas slide={slide} step={1} />);
    const canvas = container.querySelector<HTMLElement>(".slide-canvas")!;
    expect(canvas.style.backgroundColor).toBe("rgb(254, 243, 199)");
    expect(container.querySelector('[data-el-id="sh"] path')?.getAttribute("fill")).toBe("#ff0000");
    expect(container.querySelector('[data-el-id="sh"]')?.textContent).toBe("Sao");
    expect(container.querySelector('[data-el-id="ln"] line')).not.toBeNull();
    expect(container.querySelector('[data-el-id="ln"] polygon')).not.toBeNull();
    expect(container.querySelectorAll('[data-el-id="tb"] .slide-cell')).toHaveLength(3);
    expect(container.querySelector('[data-el-id="tb"] .katex')).not.toBeNull();
    expect(container.querySelectorAll('[data-el-id="list"] .rt-p[data-hidden]')).toHaveLength(1);
    rerender(<SlideCanvas slide={slide} step={2} />);
    expect(container.querySelectorAll('[data-el-id="list"] .rt-p[data-hidden]')).toHaveLength(0);
  });
});
