// "Kho lời phê": the teacher's stock remarks, one list used wherever a remark is written.
import { z } from "zod";

export const phrasesSchema = z
  .array(z.string().trim().min(1).max(300))
  .max(300)
  .transform((l) => [...new Set(l)]);

/** What the list starts with, until the teacher changes it. */
export const FIRST_PHRASES = [
  "Bài làm tốt, trình bày rõ ràng.",
  "Có tiến bộ, cần phát huy.",
  "Hiểu bài nhưng còn tính toán sai.",
  "Thiếu điều kiện xác định.",
  "Chưa đối chiếu điều kiện để loại nghiệm.",
  "Thiếu kết luận.",
  "Lập luận chưa chặt chẽ, cần nêu rõ định lí đã dùng.",
  "Sai dấu khi chuyển vế.",
  "Vẽ hình chưa đúng nét đứt, nét liền.",
  "Thiếu hình vẽ.",
  "Làm đúng hướng, chưa đi đến kết quả.",
  "Trình bày cẩu thả, cần viết rõ hơn.",
  "Cần xem lại lý thuyết phần này.",
  "Cần cố gắng nhiều hơn, hỏi thầy cô chỗ chưa hiểu.",
];

/** A remark added after what is already written. */
export function addPhrase(text: string, phrase: string): string {
  const had = text.trimEnd();
  if (!had) return phrase;
  return `${had}${/[.!?…:;,]$/.test(had) ? "" : "."} ${phrase}`;
}
