// "Chấm điểm & trả bài": reading the mark the teacher WROTE BY HAND (red pen) at the top of a
// scanned paper. A scanned page has no text, so typedMark (offline.ts) finds nothing; the browser
// cuts the top of each page into a small picture (pdf-pages.ts) and these pictures are read by
// Gemini with the teacher's own key (same key and relay as the lesson AI, never stored or logged).
// The answer is only a suggestion: the teacher still sees and can change every mark.
import { z } from "zod";
import {
  geminiAnswer,
  geminiErrorMessage,
  isLocationBlocked,
  LESSON_AI_MODEL,
} from "@/lib/lesson-ai";

/** Pictures per request: small enough for one server call, big enough to keep the count low. */
export const HANDWRITING_BATCH = 8;

export const handwritingInput = z.object({
  apiKey: z.string().trim().min(1, "Hãy nhập API key Gemini.").max(256),
  images: z
    .array(
      z.object({
        id: z.number().int().min(0).max(100000),
        /** base64 JPEG without the data: prefix */
        data: z.string().min(100).max(700_000),
      }),
    )
    .min(1)
    .max(HANDWRITING_BATCH),
});

export type MarkImage = z.infer<typeof handwritingInput>["images"][number];

export interface HandwritingResult {
  /** mark per picture id (null = no mark found) */
  marks: Record<number, number | null>;
  error: string;
  locationBlocked?: boolean;
}

export const HANDWRITING_SYSTEM =
  "Bạn đọc điểm số giáo viên viết tay bằng mực đỏ trên bài kiểm tra Toán đã chấm (ảnh scan). " +
  "Mỗi ảnh là phần đầu của một trang bài làm (có thể là cả trang, có thể xoay ngang). " +
  "Điểm là một số từ 0 đến 10 viết kiểu Việt Nam, dấu phẩy thập phân, ví dụ 7,0 hoặc 8,5 hoặc 6,25 hoặc 10. " +
  "Chỉ lấy điểm tổng viết bằng mực đỏ ở đầu bài (thường ở góc trên bên phải). " +
  "Bỏ qua chữ in, chữ xanh/đen của học sinh, số câu hỏi, số trang, mã đề, ngày tháng và các vòng tròn đỏ khoanh đáp án sai. " +
  "Nếu không thấy điểm tổng bằng mực đỏ, hoặc không đọc chắc chắn được, trả về null, không đoán. " +
  'Chỉ trả về JSON: một mảng các đối tượng {"anh": số thứ tự ảnh, "diem": số hoặc null}, mỗi ảnh đúng một đối tượng, không giải thích.';

/** The mark in one picture's answer: a number (or "7,5" text) between 0 and 10, else null. */
export function markValue(v: unknown): number | null {
  const n =
    typeof v === "number"
      ? v
      : typeof v === "string" && /^\s*\d{1,2}(?:[.,]\d{1,2})?\s*(?:đ|điểm)?\s*$/i.test(v)
        ? Number(v.replace(/[^\d.,]/g, "").replace(",", "."))
        : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 10) return null;
  return Math.round(n * 100) / 100;
}

/** Gemini's reply (JSON, maybe fenced) → mark per picture id; pictures it skipped get null. */
export function parseHandwritingReply(
  text: string,
  ids: readonly number[],
): Record<number, number | null> {
  const out: Record<number, number | null> = Object.fromEntries(ids.map((id) => [id, null]));
  const body = text
    .replace(/^\s*```(?:json)?/i, "")
    .replace(/```\s*$/, "")
    .trim();
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return out;
  }
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? Object.values(data as Record<string, unknown>).find(Array.isArray)
      : null;
  if (!Array.isArray(list)) return out;
  list.forEach((row, i) => {
    if (!row || typeof row !== "object") return;
    const r = row as Record<string, unknown>;
    // "anh" is the picture's number as shown to the model (1-based, in the order sent)
    const k = typeof r["anh"] === "number" ? r["anh"] : Number(r["anh"] ?? i + 1);
    const id = ids[k - 1];
    if (id !== undefined) out[id] = markValue(r["diem"]);
  });
  return out;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** One Gemini call for up to HANDWRITING_BATCH pictures (server relay, or the browser as a fallback). */
export async function requestHandwriting(
  apiKey: string,
  images: readonly MarkImage[],
  fetcher: Fetcher = (url, init) => fetch(url, init),
): Promise<HandwritingResult> {
  const ids = images.map((i) => i.id);
  const none = Object.fromEntries(ids.map((id) => [id, null])) as Record<number, number | null>;
  try {
    const parts = images.flatMap((img, k) => [
      { text: `Ảnh ${k + 1}:` },
      { inlineData: { mimeType: "image/jpeg", data: img.data } },
    ]);
    const response = await fetcher(
      `https://generativelanguage.googleapis.com/v1beta/models/${LESSON_AI_MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: HANDWRITING_SYSTEM }] },
          contents: [{ role: "user", parts }],
          generationConfig: { temperature: 0, responseMimeType: "application/json" },
        }),
      },
    );
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      return {
        marks: none,
        error: geminiErrorMessage(response.status, body),
        locationBlocked: isLocationBlocked(body),
      };
    }
    const text = geminiAnswer(await response.json());
    return text
      ? { marks: parseHandwritingReply(text, ids), error: "" }
      : { marks: none, error: "Gemini không trả về nội dung. Hãy thử lại." };
  } catch {
    return {
      marks: none,
      error: "Không nhận được phản hồi Gemini. Hãy kiểm tra kết nối rồi thử lại.",
    };
  }
}

/** Split a list into runs of at most `size`. */
export function batches<T>(list: readonly T[], size = HANDWRITING_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** The handwritten mark of a paper: the first one found on its pages (null if none). */
export function handwrittenMark(
  hand: readonly (number | null | undefined)[],
  start: number,
  count: number,
): number | null {
  for (let i = start; i < start + count; i++) {
    const v = hand[i];
    if (typeof v === "number") return v;
  }
  return null;
}
