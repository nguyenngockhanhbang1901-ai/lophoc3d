import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Presenter } from "./Presenter";
import type { SlideContent, SlideElement } from "@/lib/slides/types";

const el = (id: string, text: string, anim: SlideElement["anim"]): SlideElement => ({
  id,
  type: "text",
  x: 0,
  y: 0,
  w: 50,
  h: 10,
  text,
  anim,
});
const content: SlideContent = {
  kind: "slides",
  version: 2,
  activities: [
    {
      id: "a",
      title: "A",
      slides: [
        { id: "s1", layout: "blank", order: ["t1"], elements: [el("t1", "Một", "immediate")] },
        {
          id: "s2",
          layout: "blank",
          order: ["t2", "t3"],
          elements: [el("t2", "Hai", "immediate"), el("t3", "Hai b", "enter")],
        },
        { id: "s3", layout: "blank", order: ["t4"], elements: [el("t4", "Ba", "immediate")] },
      ],
    },
  ],
};
const shownSlide = () => screen.getByTestId("presenter-slide").textContent;
const key = (k: string) => fireEvent.keyDown(window, { key: k });

describe("Trình chiếu", () => {
  it("starts from the chosen slide and walks steps with the keys", () => {
    render(<Presenter content={content} startSlideId="s2" onClose={() => {}} />);
    expect(shownSlide()).toContain("Hai");
    expect(screen.getByText("Slide 2/3")).toBeTruthy();
    const hidden = () =>
      document.querySelector('[data-el-id="t3"]')?.getAttribute("data-hidden");
    expect(hidden()).toBe("true");
    key("Enter");
    expect(hidden()).toBeNull();
    key("ArrowRight");
    expect(shownSlide()).toContain("Ba");
    key("Backspace");
    key("Backspace");
    expect(hidden()).toBe("true");
    key("Home");
    expect(shownSlide()).toContain("Một");
  });
  it("jumps to a typed slide number, from the slide grid, and ends with Esc", () => {
    const onClose = vi.fn();
    render(<Presenter content={content} onClose={onClose} />);
    expect(shownSlide()).toContain("Một");
    key("3");
    key("Enter");
    expect(shownSlide()).toContain("Ba");
    fireEvent.click(screen.getByRole("button", { name: "Chọn slide" }));
    fireEvent.click(screen.getByRole("button", { name: "Slide 2" }));
    expect(shownSlide()).toContain("Hai");
    key("Escape");
    expect(onClose).toHaveBeenCalled();
  });
});
