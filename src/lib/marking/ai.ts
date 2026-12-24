// One question to Gemini for "Chấm bài viết tay", with the teacher's own key (server relay, or the
// browser when Google refuses the server's location). Never stored, returned or logged.
import { z } from "zod";
import { geminiAnswer, geminiErrorMessage, isLocationBlocked } from "@/lib/lesson-ai";
import { CHECK_SYSTEM, SIMILAR_SYSTEM } from "@/lib/exam/similar";
import { FORMULA_SYSTEM } from "@/lib/board/formula";
import { SORT_SYSTEM } from "@/lib/prep/sort-ai";
import { MISTAKES_SYSTEM } from "./mistakes";
import { MODELS, PAPER_SYSTEM, RUBRIC_SYSTEM } from "./marking";

export const markingAiInput = z.object({
  apiKey: z.string().trim().min(1, "Hãy nhập API key Gemini.").max(256),
  /** similar, check: "AI tạo câu tương tự" of the question bank */
  task: z.enum(["rubric", "paper", "similar", "check", "mistakes", "formula", "sort"]),
  model: z.enum(["careful", "quick"]),
  prompt: z.string().max(120_000),
  /** base64 JPEG without the data: prefix */
  images: z.array(z.string().min(100).max(1_600_000)).max(24),
});
export type MarkingAiInput = z.infer<typeof markingAiInput>;
export interface MarkingAiResult {
  text: string;
  error: string;
  locationBlocked?: boolean;
  /** too many questions for now: wait and ask again */
  busy?: boolean;
}
const SYSTEMS = {
  rubric: RUBRIC_SYSTEM,
  paper: PAPER_SYSTEM,
  similar: SIMILAR_SYSTEM,
  check: CHECK_SYSTEM,
  mistakes: MISTAKES_SYSTEM,
  formula: FORMULA_SYSTEM,
  sort: SORT_SYSTEM,
};
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export async function askMarking(
  data: MarkingAiInput,
  fetcher: Fetcher = (url, init) => fetch(url, init),
): Promise<MarkingAiResult> {
  try {
    const response = await fetcher(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODELS[data.model]}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": data.apiKey },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEMS[data.task] }],
          },
          contents: [
            {
              role: "user",
              parts: [
                { text: data.prompt || "Tài liệu ở các ảnh sau." },
                ...data.images.flatMap((image, i) => [
                  { text: `Trang ${i + 1}:` },
                  { inlineData: { mimeType: "image/jpeg", data: image } },
                ]),
              ],
            },
          ],
          generationConfig: { responseMimeType: "application/json" },
        }),
      },
    );
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      return {
        text: "",
        error: geminiErrorMessage(response.status, body),
        locationBlocked: isLocationBlocked(body),
        busy: response.status === 429 || response.status === 503,
      };
    }
    const text = geminiAnswer(await response.json());
    return text ? { text, error: "" } : { text: "", error: "Gemini không trả về nội dung." };
  } catch {
    return { text: "", error: "Không nhận được phản hồi Gemini. Hãy kiểm tra kết nối." };
  }
}
