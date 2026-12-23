import { describe, expect, it } from "vitest";
import type { QuestionBody } from "@/lib/exam/questions";
import { lessonTimeline } from "./animation";
import { insertSlidesAfter, newSlideContent } from "./model";
import { questionSlides } from "./question-slides";
import { slideContentSchema } from "./types";

// about 0.5 em a letter, 1.25 em a line on the 1280 × 720 slide
const measure = (el: { text: string; w: number; fontSize?: number | undefined }) => {
  const size = el.fontSize ?? 24;
  const perLine = Math.max(1, Math.floor(((el.w / 100) * 1280) / (size * 0.5)));
  const lines = el.text
    .split("\n")
    .reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
  return ((lines * size * 1.25 + 13) / 720) * 100;
};
const mcq = (more: Partial<QuestionBody> = {}): QuestionBody => ({
  stem: "Giới hạn của dãy số là",
  media: null,
  explanation: "",
  data: { kind: "mcq", options: ["1", "2", "3", "4"], correct: 2 },
  ...more,
});
const opts = { label: "Câu 1", solution: true };
const steps = (slides: ReturnType<typeof questionSlides>) => {
  const c = newSlideContent();
  const all = { ...c, activities: [{ ...c.activities[0]!, slides }] };
  expect(slideContentSchema.safeParse(all).success).toBe(true);
  return lessonTimeline(all).length;
};

describe("questionSlides", () => {
  it("shows a multiple-choice question at once and frames the right option on Enter", () => {
    const [s, ...rest] = questionSlides(mcq(), opts, measure);
    expect(rest).toEqual([]);
    expect(s!.elements[0]!.text).toBe("Câu 1. Giới hạn của dãy số là");
    const frame = s!.elements.find((e) => e.type === "shape")!;
    const right = s!.elements.find((e) => e.text === "C. 3")!;
    expect(frame.anim).toBe("enter");
    expect([frame.x, frame.y]).toEqual([right.x, right.y]);
    expect(steps([s!])).toBe(2);
  });
  it("answers đúng/sai one statement at a time", () => {
    const body = mcq({
      data: { kind: "tf", statements: ["x", "y", "z", "t"], correct: [true, false, true, false] },
    });
    const s = questionSlides(body, opts, measure);
    expect(steps(s)).toBe(5);
    expect(s[0]!.elements.filter((e) => e.anim === "enter").map((e) => e.text)).toEqual([
      "Đúng",
      "Sai",
      "Đúng",
      "Sai",
    ]);
  });
  it("puts the solution on its own slide, only when wanted and there", () => {
    const body = mcq({ explanation: "Vì thế nên chọn C." });
    expect(questionSlides(body, opts, measure)).toHaveLength(2);
    expect(questionSlides(body, { ...opts, solution: false }, measure)).toHaveLength(1);
  });
  it("shrinks long questions until they stay on the slide, side picture included", () => {
    const long = "một đoạn văn dài kể chuyện thực tế ".repeat(18);
    const body = mcq({
      stem: long,
      media: { kind: "image", src: "data:image/png;base64,AA" },
      data: { kind: "mcq", options: [long.slice(0, 90), "b", "c", "d"], correct: 0 },
    });
    const s = questionSlides(body, opts, measure)[0]!;
    for (const e of s.elements) expect(e.y + e.h, e.text.slice(0, 9)).toBeLessThanOrEqual(100);
    const img = s.elements.find((e) => e.type === "image")!;
    expect(s.elements[0]!.x + s.elements[0]!.w).toBeLessThanOrEqual(img.x);
  });
  it("goes in right after the slide being edited", () => {
    const c = newSlideContent();
    const first = c.activities[0]!.slides[0]!.id;
    const [q] = questionSlides(mcq(), opts, measure);
    const next = insertSlidesAfter(c, first, [q!]);
    expect(next.activities[0]!.slides.map((s) => s.id)).toEqual([first, q!.id]);
  });
});
