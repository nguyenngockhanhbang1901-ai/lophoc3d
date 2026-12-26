import { mathHtml, richHtml, stepsHtml } from "./rich";
import { REFERENCE_WIDTH, type SlideElement } from "@/lib/slides/types";
import type { Measure } from "@/lib/slides/fit";
import { textSizeCqw } from "./SlideCanvas";

const REFERENCE_HEIGHT = (REFERENCE_WIDTH * 9) / 16;
export { mathHtml };

/**
 * Letters and signs are only as wide as they will be once their fonts are here: wait for them
 * before many slides are laid out at once. Gives up after three seconds.
 */
export async function fontsForMeasure(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  const own = getComputedStyle(document.body).fontFamily;
  const all = [
    ...["400", "700", "italic 400"].map((s) =>
      document.fonts.load(`${s} 30px ${own}`, "Aaếộữđ ắằẫ 123"),
    ),
    ...[
      "KaTeX_Main",
      "italic KaTeX_Math",
      "KaTeX_AMS",
      "KaTeX_Size1",
      "KaTeX_Size2",
      "KaTeX_Size3",
      "KaTeX_Size4",
    ].map((f) => {
      const [name, style = ""] = f.split(" ").reverse();
      return document.fonts.load(`${style} 30px ${name}`);
    }),
  ];
  await Promise.race([Promise.allSettled(all), new Promise((ok) => setTimeout(ok, 3000))]);
}

let probe: HTMLDivElement | null = null;
/**
 * Measures text in a hidden box drawn at the reference slide size (1280×720). Sizes on the slide
 * are all relative to its width, so the result is the same at any zoom.
 */
export const domMeasure: Measure = (el: SlideElement) => {
  if (typeof document === "undefined") return 0;
  if (!probe) {
    probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.className = "slide-measure-probe";
    Object.assign(probe.style, {
      position: "fixed",
      left: "-20000px",
      top: "0",
      visibility: "hidden",
      lineHeight: "1.25",
      whiteSpace: "pre-wrap",
      overflowWrap: "anywhere",
      boxSizing: "border-box",
      padding: `${REFERENCE_WIDTH * 0.005}px ${REFERENCE_WIDTH * 0.008}px`,
    });
    document.body.appendChild(probe);
  }
  probe.style.width = `${(el.w / 100) * REFERENCE_WIDTH}px`;
  probe.style.fontSize = `${(textSizeCqw(el) * REFERENCE_WIDTH) / 100}px`;
  probe.style.fontWeight = (el.bold ?? el.type === "title") ? "700" : "400";
  probe.style.fontStyle = el.italic ? "italic" : "normal";
  probe.innerHTML = el.aligned
    ? stepsHtml(el.text)
    : el.rich
      ? richHtml(el.rich, el.fit ?? 1)
      : mathHtml(el.text || " ");
  return (probe.scrollHeight / REFERENCE_HEIGHT) * 100;
};

/** The same, but far too tall when a formula would stick out at the side: smaller words are tried. */
export const wholeMeasure: Measure = (el) => {
  const h = domMeasure(el);
  if (!probe || !el.text.includes("$")) return h;
  const edge = probe.getBoundingClientRect().right - 2;
  for (const f of probe.querySelectorAll(".katex-html, .st-words"))
    if (f.getBoundingClientRect().right > edge) return h + 200;
  return h;
};
