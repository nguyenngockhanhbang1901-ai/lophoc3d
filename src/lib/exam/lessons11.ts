// The lessons of Toán 11 (Kết nối tri thức) and a free, rule-based guess of the lesson a question
// belongs to. A guess is only a suggestion the teacher confirms; when the words point to more
// than one lesson nothing is suggested.
import type { QuestionBody } from "./questions";

const TITLES = [
  "Giá trị lượng giác của góc lượng giác",
  "Công thức lượng giác",
  "Hàm số lượng giác",
  "Phương trình lượng giác cơ bản",
  "Dãy số",
  "Cấp số cộng",
  "Cấp số nhân",
  "Mẫu số liệu ghép nhóm",
  "Các số đặc trưng đo xu thế trung tâm",
  "Đường thẳng và mặt phẳng trong không gian",
  "Hai đường thẳng song song",
  "Đường thẳng và mặt phẳng song song",
  "Hai mặt phẳng song song",
  "Phép chiếu song song",
  "Giới hạn của dãy số",
  "Giới hạn của hàm số",
  "Hàm số liên tục",
  "Lũy thừa với số mũ thực",
  "Lôgarit",
  "Hàm số mũ và hàm số lôgarit",
  "Phương trình, bất phương trình mũ và lôgarit",
  "Hai đường thẳng vuông góc",
  "Đường thẳng vuông góc với mặt phẳng",
  "Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng",
  "Hai mặt phẳng vuông góc",
  "Khoảng cách",
  "Thể tích",
  "Biến cố hợp, biến cố giao, biến cố độc lập",
  "Công thức cộng xác suất",
  "Công thức nhân xác suất cho hai biến cố độc lập",
  "Định nghĩa và ý nghĩa của đạo hàm",
  "Các quy tắc tính đạo hàm",
  "Đạo hàm cấp hai",
] as const;

export const OUTSIDE = "Ngoài chương trình Toán 11";

/** "Bài 12: …" → 12 */
export function lessonNumber(title: string): number | null {
  const m = /^\s*bài\s+(\d+)/i.exec(title.normalize("NFC"));
  return m ? Number(m[1]) : null;
}

/** Chapters by their last lesson, for questions whose parts belong to several lessons. */
const CHAPTERS: [roman: string, last: number][] = [
  ["I", 4],
  ["II", 7],
  ["III", 9],
  ["IV", 14],
  ["V", 17],
  ["VI", 21],
  ["VII", 27],
  ["VIII", 30],
  ["IX", 33],
];
const reviewOf = (title: string) =>
  /^\s*ôn tập chương\s+([ivx]+)\s*$/i.exec(title.normalize("NFC"))?.[1]?.toUpperCase() ?? null;

/** Every lesson to choose from: the teacher's own names win over the book's. */
export function lessonChoices(own: string[]): string[] {
  const mine = new Map<number, string>();
  const reviews = new Map<string, string>();
  const other: string[] = [];
  for (const t of own.map((x) => x.trim()).filter(Boolean)) {
    const n = lessonNumber(t);
    const chapter = reviewOf(t);
    if (n !== null && n >= 1 && n <= TITLES.length) mine.set(n, mine.get(n) ?? t);
    else if (chapter && CHAPTERS.some(([c]) => c === chapter)) reviews.set(chapter, t);
    else if (!other.includes(t) && t !== OUTSIDE) other.push(t);
  }
  const out: string[] = [];
  let from = 1;
  for (const [chapter, last] of CHAPTERS) {
    for (let n = from; n <= last; n++) out.push(mine.get(n) ?? `Bài ${n}: ${TITLES[n - 1]}`);
    out.push(reviews.get(chapter) ?? `Ôn tập chương ${chapter}`);
    from = last + 1;
  }
  return [...out, ...other, OUTSIDE];
}

const chapterOf = (n: number) => CHAPTERS.find(([, last]) => n <= last)?.[0] ?? null;

const TRIG = /\\?(sin|cos|tan|cot)(?![a-z]*h)/;

/** Lesson numbers the text points to (0 = outside Toán 11), most telling rules first. */
function pointsTo(text: string): number | null {
  const t = text.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
  const has = (r: RegExp) => r.test(t);
  if (has(/oxyz|nguyên hàm|tích phân|tiệm cận|cực trị|cực đại|cực tiểu|số phức/)) return 0;
  if (has(/liên tục|gián đoạn/)) return 17;
  if (has(/cấp số nhân lùi vô hạn/)) return 15;
  if (has(/\\?lim(?![a-zà-ỹ])|giới hạn/)) {
    if (has(/x\s*\\to|f\s*(\\left)?\s*\(\s*x/)) return 16;
    return 15;
  }
  const csc = has(/cấp số cộng/);
  const csn = has(/cấp số nhân/);
  if (csc !== csn) return csc ? 6 : 7;
  if (csc) return null;
  if (has(/tứ phân vị|trung vị|\bmốt\b|số trung bình/)) return 9;
  if (has(/mẫu số liệu/)) return 8;
  if (has(/đạo hàm cấp hai/)) return 33;
  if (has(/đạo hàm|tiếp tuyến/)) return 32;
  if (has(/\\?log|\\ln|lôgarit/)) return has(/phương trình/) ? 21 : has(/hàm số/) ? 20 : 19;
  if (has(/biến cố|xác suất/)) return has(/độc lập/) ? 30 : has(/xung khắc|hợp/) ? 29 : 28;
  if (has(/thể tích/)) return 27;
  if (has(/khoảng cách/)) return 26;
  if (has(/hai mặt phẳng vuông góc|góc nhị diện|góc giữa hai mặt phẳng/)) return 25;
  if (has(/góc giữa đường thẳng .*mặt phẳng|hình chiếu vuông góc/)) return 24;
  if (has(/phép chiếu|hình chiếu|hình biểu diễn/)) return 14;
  if (has(/vuông góc với (mặt phẳng|mp)/)) return 23;
  if (has(/hai mặt phẳng .*song song|mặt phẳng .*song song với (mặt phẳng|mp)/)) return 13;
  if (has(/đường thẳng .*song song .*mặt phẳng|mặt phẳng .*song song .*đường thẳng/)) return 12;
  if (has(/đường thẳng .*song song|chéo nhau|đồng phẳng/)) return 11;
  if (has(/giao tuyến|giao điểm|thiết diện|(xác định|có) .*mặt phẳng|vị trí tương đối|điểm chung/))
    return 10;
  if (has(TRIG) || has(/lượng giác|radian/)) {
    if (has(/phương trình|nghiệm/)) return 4;
    if (
      has(
        /tuần hoàn|chu k[ìỳ]|tập xác định|tập giá trị|hàm số (chẵn|lẻ)|đồ thị|giá trị lớn nhất|giá trị nhỏ nhất|đồng biến|nghịch biến|hàm số/,
      )
    )
      return 3;
    if (has(/rút gọn|công thức|biểu thức|đẳng thức|khẳng định/)) return 2;
    return 1;
  }
  if (has(/giá trị lớn nhất của hàm số|giá trị nhỏ nhất của hàm số|đồng biến|nghịch biến/))
    return 0;
  if (has(/dãy số|số hạng/)) return 5;
  return null;
}

/** The lesson the question seems to belong to, by name, or null when the words do not decide. */
export function guessLesson(
  body: Pick<QuestionBody, "stem" | "data">,
  choices: string[],
): string | null {
  const d = body.data;
  const parts = d.kind === "mcq" ? d.options : d.kind === "tf" ? d.statements : [];
  let n = pointsTo(body.stem);
  if (d.kind === "tf" && n !== 0) {
    // the statements decide; when they are about several lessons of one chapter it is a review
    const each = new Set(parts.map(pointsTo).filter((x): x is number => x !== null && x > 0));
    if (each.size > 1) {
      const chapters = new Set([...each].map(chapterOf));
      const only = chapters.size === 1 ? [...chapters][0] : null;
      return only ? (choices.find((c) => reviewOf(c) === only) ?? null) : null;
    }
    n = each.size ? [...each][0]! : n;
  } else n ??= pointsTo(`${body.stem} . ${parts.join(" . ")}`);
  if (n === null) return null;
  return n === 0 ? OUTSIDE : (choices.find((c) => lessonNumber(c) === n) ?? null);
}
