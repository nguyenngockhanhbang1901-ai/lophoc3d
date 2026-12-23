import { expect, it } from "vitest";
import { splitPdfWords, type PdfWord } from "./pdf-split";

const line = (text: string, y: number, x = 50): PdfWord => ({
  text,
  x,
  y,
  w: text.length * 6,
  h: 12,
});
const page = (words: PdfWord[]) => ({ w: 600, h: 800, words });

it("cuts questions at their numbers, over pages and parts", () => {
  const q = splitPdfWords([
    page([
      line("ĐỀ KIỂM TRA", 40),
      line("PHẦN I. Trắc nghiệm", 80),
      line("Câu", 120),
      line(" 1.", 120, 70),
      line("Cho hàm số", 120, 90),
      line("A. 1   B. 2", 150),
      line("Câu 2: Theo", 300),
      line("Câu 9 ở trên thì", 330),
      line("Trang 1", 780),
    ]),
    page([
      line("phần còn lại của câu 2", 40),
      line("PHẦN II. Đúng sai", 100),
      line("Câu 1. Xét", 130),
      line("ĐÁP ÁN", 400),
      line("Câu 1. A", 430),
    ]),
  ]);
  expect(q.map((x) => [x.part, x.number, x.regions.length])).toEqual([
    [1, 1, 1],
    [1, 2, 2],
    [2, 1, 1],
  ]);
  expect(q[0]!.regions[0]).toMatchObject({ page: 0, x0: 0, x1: 600 });
  expect(q[0]!.regions[0]!.y1).toBeLessThan(300);
  expect(q[1]!.regions[0]!.y1).toBeLessThan(780);
  expect(q[1]!.regions[1]!.y1).toBeLessThan(100);
  expect(q[2]!.regions[0]!.y1).toBeLessThan(400);
});
it("reads two columns and keeps a solution apart", () => {
  const q = splitPdfWords([
    page([
      line("Câu 1. Trái", 50),
      line("Lời giải", 90),
      line("Chọn B vì", 110),
      line("Câu 2. Trái dưới", 200),
      line("Câu 3. Phải", 50, 310),
      line("Câu 4. Phải", 300, 310),
    ]),
  ]);
  expect(q.map((x) => x.number)).toEqual([1, 2, 3, 4]);
  expect(q[0]!.solution).toHaveLength(1);
  expect(q[0]!.regions[0]!.y1).toBeLessThan(90);
  expect(q[2]!.regions[0]!.x0).toBe(300);
});
it("finds nothing in a scan", () => {
  expect(splitPdfWords([page([])])).toEqual([]);
});
