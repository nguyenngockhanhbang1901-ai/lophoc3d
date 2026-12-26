// The ready lessons of Toán 11 (Kết nối tri thức) by chapter; a chapter is fetched when opened.
import { readSamples, type SampleLesson } from "./read";

/** first and last lesson of each chapter */
export const SAMPLE_CHAPTERS = [
  { id: 1, title: "Chương I. Hàm số lượng giác và phương trình lượng giác", from: 1, to: 4 },
  { id: 2, title: "Chương II. Dãy số. Cấp số cộng và cấp số nhân", from: 5, to: 7 },
  {
    id: 3,
    title: "Chương III. Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm",
    from: 8,
    to: 9,
  },
  { id: 4, title: "Chương IV. Quan hệ song song trong không gian", from: 10, to: 14 },
  { id: 5, title: "Chương V. Giới hạn. Hàm số liên tục", from: 15, to: 17 },
  { id: 6, title: "Chương VI. Hàm số mũ và hàm số lôgarit", from: 18, to: 21 },
  { id: 7, title: "Chương VII. Quan hệ vuông góc trong không gian", from: 22, to: 27 },
  { id: 8, title: "Chương VIII. Các quy tắc tính xác suất", from: 28, to: 30 },
  { id: 9, title: "Chương IX. Đạo hàm", from: 31, to: 33 },
] as const;

const texts: Record<number, () => Promise<{ default: string }>> = {
  1: () => import("./book/c1.txt?raw"),
  2: () => import("./book/c2.txt?raw"),
  3: () => import("./book/c3.txt?raw"),
  4: () => import("./book/c4.txt?raw"),
  5: () => import("./book/c5.txt?raw"),
  6: () => import("./book/c6.txt?raw"),
  7: () => import("./book/c7.txt?raw"),
  8: () => import("./book/c8.txt?raw"),
  9: () => import("./book/c9.txt?raw"),
};
const read = new Map<number, Promise<SampleLesson[]>>();
export function loadSamples(chapter: number): Promise<SampleLesson[]> {
  let p = read.get(chapter);
  if (!p) {
    p = texts[chapter]!().then((m) => readSamples(m.default));
    p.catch(() => read.delete(chapter));
    read.set(chapter, p);
  }
  return p;
}
