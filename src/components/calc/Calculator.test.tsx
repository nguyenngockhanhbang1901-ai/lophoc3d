import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Calculator } from "./Calculator";

const tap = (...names: string[]) =>
  names.forEach((name) => fireEvent.click(screen.getByRole("button", { name })));
const answer = () => document.querySelector(".calc-res")?.textContent;

it("works by tapping, tells the keys pressed, and by a real keyboard", () => {
  const outside = vi.fn();
  window.addEventListener("keydown", outside);
  const { unmount } = render(<Calculator onClose={() => undefined} />);
  tap("5", "SHIFT", "x⁻¹", "=");
  expect(answer()).toBe("120");
  expect(screen.getByLabelText("Các phím đã bấm").textContent).toBe("5SHIFTx!=");
  const box = screen.getByRole("region", { name: "Máy tính" });
  ["Escape", "1", "/", "4", "Enter"].forEach((key) => fireEvent.keyDown(box, { key }));
  expect(answer()).toBe("14");
  // the board must not hear these keys, but hears those the calculator does not use
  expect(outside).not.toHaveBeenCalled();
  fireEvent.keyDown(box, { key: "n" });
  expect(outside).toHaveBeenCalledTimes(1);
  // closed and opened again: still there
  unmount();
  render(<Calculator onClose={() => undefined} />);
  expect(answer()).toBe("14");
  tap("Kiểu 880", "7", "EXE");
  expect(answer()).toBe("7");
  window.removeEventListener("keydown", outside);
});
