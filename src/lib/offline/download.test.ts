import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { paperFileNames, safeFileName, zipPapers } from "./download";

describe("Bản sao bài về máy", () => {
  it("makes file names the computer accepts", () => {
    expect(safeFileName('Lê "Văn" A/B: C?')).toBe("Lê Văn A B C");
    expect(safeFileName("  ...  ")).toBe("bai");
    expect(paperFileNames(["An", "An"])).toEqual(["01 An.pdf", "02 An.pdf"]);
  });

  it("zips the papers so they open again with the same bytes", () => {
    const a = new Uint8Array([1, 2, 3]);
    const b = new Uint8Array([9, 8]);
    const zip = zipPapers([
      { name: "01 An.pdf", bytes: a },
      { name: "02 Bình.pdf", bytes: b },
    ]);
    const back = unzipSync(zip);
    expect(Object.keys(back)).toEqual(["01 An.pdf", "02 Bình.pdf"]);
    expect([...back["02 Bình.pdf"]!]).toEqual([9, 8]);
  });
});
