// The teacher's spare Gemini keys, kept in this browser like the main one. Used in turn when the
// one before has nothing left today or is refused. Google counts per project: two keys of the same
// project share one allowance.
export const MAX_SPARE = 2;
const SPARE_STORAGE = "gemini-spare-keys";
/** the same as AI_KEY_STORAGE of LessonAiKey */
const MAIN_STORAGE = "lesson-ai-gemini-key";
/** told to the page when a request was counted or the keys were changed */
export const COUNTED = "gemini-counted";
export const tellCounted = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(COUNTED));
};
export function mainKey(): string {
  try {
    return localStorage.getItem(MAIN_STORAGE)?.trim() ?? "";
  } catch {
    return "";
  }
}

export const cleanKeys = (list: readonly string[], main = ""): string[] =>
  [...new Set(list.map((k) => k.trim()).filter((k) => k && k !== main.trim()))].slice(0, MAX_SPARE);

export function spareKeys(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SPARE_STORAGE) ?? "[]") as unknown;
    return Array.isArray(v) ? cleanKeys(v.filter((x) => typeof x === "string")) : [];
  } catch {
    return [];
  }
}
export function saveSpareKeys(list: readonly string[]): void {
  try {
    if (list.length) localStorage.setItem(SPARE_STORAGE, JSON.stringify(cleanKeys(list)));
    else localStorage.removeItem(SPARE_STORAGE);
  } catch {
    /* storage blocked */
  }
  tellCounted();
}

/** The words of geminiErrorMessage for a key with nothing left, or one Google does not take. */
const NEXT = /hết hạn mức|khóa Gemini không đúng|từ chối khóa|chưa bật Gemini API|đang bị giới hạn/;
/** One question with the main key, then with each spare one while the answer is "nothing left". */
export async function withKeys<T extends { error: string }>(
  main: string,
  ask: (key: string) => Promise<T>,
): Promise<T> {
  let answer = await ask(main.trim());
  for (const key of cleanKeys(spareKeys(), main)) {
    if (!NEXT.test(answer.error)) break;
    answer = await ask(key);
  }
  return answer;
}
