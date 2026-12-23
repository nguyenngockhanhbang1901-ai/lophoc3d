import { expect, it } from "vitest";
import { stripGames } from "./game";
import { addElement, addSlide, newSlideContent, slideContentCheck, updateElement } from "./model";
import { TEMPLATES, fromTemplate } from "./templates";
import { THEMES, applyTheme, themeNew } from "./theme";

const dark = THEMES.find((t) => t.id === "bang-den")!;
const cream = THEMES.find((t) => t.id === "kem")!;
it("colours the whole lesson, keeps colours chosen by hand, and changes over cleanly", () => {
  let c = newSlideContent();
  const s = c.activities[0]!.slides[0]!.id;
  c = addElement(c, s, "text", () => "do", { color: "#ff0000" });
  c = addElement(c, s, "text", () => "thuong");
  const at = (x: typeof c, id: string) =>
    x.activities[0]!.slides[0]!.elements.find((e) => e.id === id)!;
  const a = applyTheme(c, { ...dark, font: "Georgia" });
  expect(a.activities[0]!.slides[0]!.bg).toEqual(dark.bg);
  expect([at(a, "do").color, at(a, "thuong").color, at(a, "thuong").font]).toEqual([
    "#ff0000",
    dark.text,
    "Georgia",
  ]);
  const b = applyTheme(a, cream);
  expect([at(b, "do").color, at(b, "thuong").color, at(b, "thuong").font]).toEqual([
    "#ff0000",
    cream.text,
    undefined,
  ]);
  expect(b.activities[0]!.slides[0]!.bg).toEqual(cream.bg);
  expect(applyTheme(b, THEMES[0]!).activities[0]!.slides[0]!.bg).toBeUndefined();
  const more = addSlide(a, a.activities[0]!.id);
  expect(themeNew(a, more).activities[0]!.slides[1]!.bg).toEqual(dark.bg);
  const same = updateElement(a, s, "do", { text: "x" });
  expect(themeNew(a, same)).toBe(same);
});
it("every template is a lesson that can be saved, named after the lesson", () => {
  for (const t of TEMPLATES) {
    const c = fromTemplate(t, "Bài 17: Hàm số liên tục");
    expect(slideContentCheck(c), t.id).toBe(true);
    expect(c.activities[0]!.slides[0]!.elements[0]!.text).toBe("Bài 17: Hàm số liên tục");
    expect(c.activities.every((a) => a.slides.every((s) => s.notes))).toBe(true);
  }
});
it("students never get the notes, the folder or which class is where", () => {
  const c = { ...fromTemplate(TEMPLATES[0]!, "Bài"), folder: "Chương V", taught: [] };
  const text = JSON.stringify(stripGames(c));
  expect(text).not.toMatch(/notes|folder|taught/);
  expect(text).toContain("Luyện tập");
});
