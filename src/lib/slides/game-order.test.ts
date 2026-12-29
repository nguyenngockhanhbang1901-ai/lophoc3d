import { describe, expect, it } from "vitest";
import type { GameQuestion } from "./game";
import { optionText, orderFor, toShown, toStored, turnQuestion } from "./game-order";
import { publicQuestion } from "./game-run";

const mcq = (options: string[]): GameQuestion => ({
  id: "q",
  stem: "?",
  media: null,
  explanation: "",
  data: { kind: "mcq", options: options as [string, string, string, string], correct: 2 },
});
const tf = (statements: string[]): GameQuestion => ({
  id: "q",
  stem: "?",
  media: null,
  explanation: "",
  data: {
    kind: "tf",
    statements: statements as [string, string, string, string],
    correct: [true, false, false, true],
  },
});
const seeds = Array.from({ length: 400 }, (_, i) => `run|m${i}|3`);

describe("each member's own order of the choices", () => {
  it("spreads the right answer over all four letters", () => {
    const q = mcq(["a", "b", "c", "d"]);
    const at = seeds.map((s) => toShown(q, "C", orderFor(q, s)));
    for (const l of "ABCD") {
      const n = at.filter((x) => x === l).length;
      expect(n).toBeGreaterThan(70);
      expect(n).toBeLessThan(130);
    }
    expect(orderFor(q, "x")).toEqual(orderFor(q, "x"));
  });
  it("stores what was read, not the letter", () => {
    const q = mcq(["a", "b", "c", "d"]);
    for (const s of seeds.slice(0, 40)) {
      const order = orderFor(q, s);
      const seen = turnQuestion(publicQuestion(q), order);
      if (seen.kind !== "mcq") throw new Error();
      const letter = "ABCD"[seen.options.indexOf("c")]!;
      expect(toStored(q, letter, order)).toBe("C");
      expect(toShown(q, "C", order)).toBe(letter);
    }
    expect(optionText(q, "C")).toBe("c");
  });
  it("turns đúng/sai with its statements", () => {
    const q = tf(["đ1", "s1", "s2", "đ2"]);
    for (const s of seeds.slice(0, 40)) {
      const order = orderFor(q, s);
      const seen = turnQuestion(publicQuestion(q), order);
      if (seen.kind !== "tf") throw new Error();
      const pressed = seen.statements.map((x) => (x.startsWith("đ") ? "D" : "S")).join("");
      expect(toStored(q, pressed, order)).toBe("DSSD");
      expect(toShown(q, "DSSD", order)).toBe(pressed);
    }
  });
  it("leaves choices that speak of each other where they are", () => {
    for (const o of [
      "Cả A và B đều đúng",
      "Tất cả các đáp án trên",
      "Không có đáp án nào ở trên đúng",
      "Cả ba câu trên đều sai",
      "Tất cả đều đúng",
    ])
      expect(orderFor(mcq(["1", "2", "3", o]), "s"), o).toBeNull();
    for (const o of [
      "Hai điểm nằm trên đường thẳng d",
      "không có điểm chung",
      "hai đường thẳng AB, CD",
    ])
      expect(orderFor(mcq(["1", "2", "3", o]), "s"), o).not.toBeNull();
    expect(orderFor(tf(["1", "2", "Từ câu a suy ra", "4"]), "s")).toBeNull();
  });
});
