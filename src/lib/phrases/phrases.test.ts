import { describe, expect, it } from "vitest";
import { addPhrase, FIRST_PHRASES, phrasesSchema } from "./phrases";

describe("Kho lời phê", () => {
  it("adds a remark after what is written", () => {
    expect(addPhrase("", "Thiếu kết luận.")).toBe("Thiếu kết luận.");
    expect(addPhrase("Khá", "Thiếu kết luận.")).toBe("Khá. Thiếu kết luận.");
    expect(addPhrase("Khá! ", "Thiếu kết luận.")).toBe("Khá! Thiếu kết luận.");
  });
  it("keeps each remark once", () => {
    expect(phrasesSchema.parse([" a ", "a", "b"])).toEqual(["a", "b"]);
    expect(phrasesSchema.parse(FIRST_PHRASES)).toEqual(FIRST_PHRASES);
  });
});
