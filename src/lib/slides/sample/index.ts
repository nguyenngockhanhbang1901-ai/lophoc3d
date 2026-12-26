// The ready lessons of Toán 10, 11, 12 (Kết nối tri thức) by chapter; a chapter is fetched when
// opened. Titles stand here so the list is there at once.
import { readSamples, type SampleLesson } from "./read";

export const SAMPLE_GRADES = [10, 11, 12] as const;
export type SampleGrade = (typeof SAMPLE_GRADES)[number];
export interface SampleChapter {
  /** "11-4": also the name of its file, book/11c4.txt */
  id: string;
  grade: SampleGrade;
  title: string;
  /** first and last lesson */
  from: number;
  to: number;
  lessons: string[];
}
const BOOKS: Record<SampleGrade, [chapter: string, lessons: string[]][]> = {
  10: [
    ["Chương I. Mệnh đề và tập hợp", ["Mệnh đề", "Tập hợp và các phép toán trên tập hợp"]],
    [
      "Chương II. Bất phương trình và hệ bất phương trình bậc nhất hai ẩn",
      ["Bất phương trình bậc nhất hai ẩn", "Hệ bất phương trình bậc nhất hai ẩn"],
    ],
    [
      "Chương III. Hệ thức lượng trong tam giác",
      ["Giá trị lượng giác của một góc từ 0° đến 180°", "Hệ thức lượng trong tam giác"],
    ],
    [
      "Chương IV. Vectơ",
      [
        "Các khái niệm mở đầu",
        "Tổng và hiệu của hai vectơ",
        "Tích của một vectơ với một số",
        "Vectơ trong mặt phẳng tọa độ",
        "Tích vô hướng của hai vectơ",
      ],
    ],
    [
      "Chương V. Các số đặc trưng của mẫu số liệu không ghép nhóm",
      [
        "Số gần đúng và sai số",
        "Các số đặc trưng đo xu thế trung tâm",
        "Các số đặc trưng đo độ phân tán",
      ],
    ],
    [
      "Chương VI. Hàm số, đồ thị và ứng dụng",
      [
        "Hàm số",
        "Hàm số bậc hai",
        "Dấu của tam thức bậc hai",
        "Phương trình quy về phương trình bậc hai",
      ],
    ],
    [
      "Chương VII. Phương pháp tọa độ trong mặt phẳng",
      [
        "Phương trình đường thẳng",
        "Vị trí tương đối giữa hai đường thẳng. Góc và khoảng cách",
        "Đường tròn trong mặt phẳng tọa độ",
        "Ba đường conic",
      ],
    ],
    [
      "Chương VIII. Đại số tổ hợp",
      ["Quy tắc đếm", "Hoán vị, chỉnh hợp và tổ hợp", "Nhị thức Newton"],
    ],
    [
      "Chương IX. Tính xác suất theo định nghĩa cổ điển",
      [
        "Biến cố và định nghĩa cổ điển của xác suất",
        "Thực hành tính xác suất theo định nghĩa cổ điển",
      ],
    ],
  ],
  11: [
    [
      "Chương I. Hàm số lượng giác và phương trình lượng giác",
      [
        "Giá trị lượng giác của góc lượng giác",
        "Công thức lượng giác",
        "Hàm số lượng giác",
        "Phương trình lượng giác cơ bản",
      ],
    ],
    ["Chương II. Dãy số. Cấp số cộng và cấp số nhân", ["Dãy số", "Cấp số cộng", "Cấp số nhân"]],
    [
      "Chương III. Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm",
      ["Mẫu số liệu ghép nhóm", "Các số đặc trưng đo xu thế trung tâm"],
    ],
    [
      "Chương IV. Quan hệ song song trong không gian",
      [
        "Đường thẳng và mặt phẳng trong không gian",
        "Hai đường thẳng song song",
        "Đường thẳng và mặt phẳng song song",
        "Hai mặt phẳng song song",
        "Phép chiếu song song",
      ],
    ],
    [
      "Chương V. Giới hạn. Hàm số liên tục",
      ["Giới hạn của dãy số", "Giới hạn của hàm số", "Hàm số liên tục"],
    ],
    [
      "Chương VI. Hàm số mũ và hàm số lôgarit",
      [
        "Lũy thừa với số mũ thực",
        "Lôgarit",
        "Hàm số mũ và hàm số lôgarit",
        "Phương trình, bất phương trình mũ và lôgarit",
      ],
    ],
    [
      "Chương VII. Quan hệ vuông góc trong không gian",
      [
        "Hai đường thẳng vuông góc",
        "Đường thẳng vuông góc với mặt phẳng",
        "Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng",
        "Hai mặt phẳng vuông góc",
        "Khoảng cách",
        "Thể tích",
      ],
    ],
    [
      "Chương VIII. Các quy tắc tính xác suất",
      [
        "Biến cố hợp, biến cố giao, biến cố độc lập",
        "Công thức cộng xác suất",
        "Công thức nhân xác suất cho hai biến cố độc lập",
      ],
    ],
    [
      "Chương IX. Đạo hàm",
      ["Định nghĩa và ý nghĩa của đạo hàm", "Các quy tắc tính đạo hàm", "Đạo hàm cấp hai"],
    ],
  ],
  12: [
    [
      "Chương I. Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số",
      [
        "Tính đơn điệu và cực trị của hàm số",
        "Giá trị lớn nhất và giá trị nhỏ nhất của hàm số",
        "Đường tiệm cận của đồ thị hàm số",
        "Khảo sát sự biến thiên và vẽ đồ thị của hàm số",
        "Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn",
      ],
    ],
    [
      "Chương II. Vectơ và hệ trục tọa độ trong không gian",
      [
        "Vectơ trong không gian",
        "Hệ trục tọa độ trong không gian",
        "Biểu thức tọa độ của các phép toán vectơ",
      ],
    ],
    [
      "Chương III. Các số đặc trưng đo mức độ phân tán của mẫu số liệu ghép nhóm",
      ["Khoảng biến thiên và khoảng tứ phân vị", "Phương sai và độ lệch chuẩn"],
    ],
    [
      "Chương IV. Nguyên hàm và tích phân",
      ["Nguyên hàm", "Tích phân", "Ứng dụng hình học của tích phân"],
    ],
    [
      "Chương V. Phương pháp tọa độ trong không gian",
      [
        "Phương trình mặt phẳng",
        "Phương trình đường thẳng trong không gian",
        "Công thức tính góc trong không gian",
        "Phương trình mặt cầu",
      ],
    ],
    [
      "Chương VI. Xác suất có điều kiện",
      ["Xác suất có điều kiện", "Công thức xác suất toàn phần và công thức Bayes"],
    ],
  ],
};
export const SAMPLE_CHAPTERS: SampleChapter[] = SAMPLE_GRADES.flatMap((grade) => {
  let at = 0;
  return BOOKS[grade].map(([title, lessons], i) => {
    const from = at + 1;
    at += lessons.length;
    return { id: `${grade}-${i + 1}`, grade, title, from, to: at, lessons };
  });
});
/** "Bài 12: …" */
export const sampleTitle = (c: SampleChapter, n: number) => `Bài ${n}: ${c.lessons[n - c.from]}`;

/** What the slides around a lesson say about it. */
export const sampleAbout = (c: SampleChapter, n: number) => ({
  title: sampleTitle(c, n),
  chapterId: c.id,
  nth: n - c.from,
  place:
    SAMPLE_CHAPTERS.slice(0, SAMPLE_CHAPTERS.indexOf(c)).reduce((k, x) => k + x.lessons.length, 0) +
    n -
    c.from,
  chapter: c.title,
  about: `Toán ${c.grade} · Kết nối tri thức`,
  next: n < c.to ? sampleTitle(c, n + 1) : undefined,
});

const texts = import.meta.glob<string>("./book/*.txt", { query: "?raw", import: "default" });
const read = new Map<string, Promise<SampleLesson[]>>();
export function loadSamples(chapter: string): Promise<SampleLesson[]> {
  let p = read.get(chapter);
  if (!p) {
    p = texts[`./book/${chapter.replace("-", "c")}.txt`]!().then(readSamples);
    p.catch(() => read.delete(chapter));
    read.set(chapter, p);
  }
  return p;
}
