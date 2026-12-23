import { describe, expect, it } from "vitest";
import { LETTERS, MAX_CARDS, cardPattern, readCards, tally, type Grey } from "./cards";

/** A classroom picture: grey noise, light falling off to one side, white cards with patterns. */
function scene(
  cards: { no: number; x: number; y: number; size: number; deg: number; squeeze?: number }[],
  w = 1280,
  h = 720,
  noise = 14,
): Grey {
  let seed = 5;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const data = new Uint8Array(w * h);
  const pats = cards.map((c) => cardPattern(c.no));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 95 + 40 * Math.sin(x / 97) * Math.cos(y / 61);
      cards.forEach((c, i) => {
        const a = (-c.deg * Math.PI) / 180;
        const dx = (x - c.x) / (c.squeeze ?? 1);
        const dy = y - c.y;
        const u = (dx * Math.cos(a) - dy * Math.sin(a)) / c.size + 0.5;
        const t = (dx * Math.sin(a) + dy * Math.cos(a)) / c.size + 0.5;
        if (u < -0.25 || t < -0.25 || u > 1.25 || t > 1.25) return;
        v = 225;
        if (u >= 0 && t >= 0 && u < 1 && t < 1 && pats[i]![Math.floor(t * 7)]![Math.floor(u * 7)])
          v = 35;
      });
      data[y * w + x] = Math.max(
        0,
        Math.min(255, v * (0.55 + (0.45 * x) / w) + (rnd() - 0.5) * noise),
      );
    }
  return { data, width: w, height: h };
}
const found = (g: Grey) => Object.fromEntries(readCards(g).map((c) => [c.no, c.letter]));

describe("answer cards", () => {
  it("the side on top is the answer", () => {
    // turning the card anticlockwise brings its right side (B) up, then the bottom (C)…
    const g = scene(
      [0, -90, -180, -270].map((deg, i) => ({
        no: i + 1,
        x: 160 + i * 300,
        y: 300,
        size: 120,
        deg,
      })),
    );
    expect(found(g)).toEqual({ 1: "A", 2: "B", 3: "C", 4: "D" });
  });
  it("reads a whole class: small, tilted, turned to the side, in uneven light", () => {
    const cards = Array.from({ length: 40 }, (_, i) => ({
      no: i + 1,
      x: 75 + (i % 10) * 125,
      y: 90 + Math.floor(i / 10) * 175,
      size: 40 + (i % 4) * 12,
      deg: -90 * (i % 4) + ((i * 7) % 41) - 20,
      squeeze: 1 - (i % 3) * 0.12,
    }));
    const f = found(scene(cards));
    expect(Object.keys(f)).toHaveLength(40);
    cards.forEach((c, i) => expect(f[c.no], `thẻ ${c.no}`).toBe(LETTERS[i % 4]));
  });
  it("sees nothing where there are no cards", () => {
    expect(readCards(scene([], 640, 360, 60))).toEqual([]);
  });
  it("has a pattern for every student and counts the answers", () => {
    expect(MAX_CARDS).toBe(60);
    expect(
      new Set(Array.from({ length: 60 }, (_, i) => JSON.stringify(cardPattern(i + 1)))).size,
    ).toBe(60);
    expect(tally({ 1: "A", 2: "A", 4: "C", 9: "D" }, 5)).toEqual({
      counts: { A: 2, B: 0, C: 1, D: 0 },
      missing: [3, 5],
      seen: 3,
    });
  });
});
