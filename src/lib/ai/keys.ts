// The teacher's Gemini keys: the main one and up to two spare ones, used in turn when the one before
// has nothing left today or is refused. They belong to the account (Thông tin tài khoản) and are
// held in this page only while it is open; keys saved in a browser before that still work there.
// Google counts per project: two keys of the same project share one allowance.
export const MAX_KEYS = 3;
const SPARE_STORAGE = "gemini-spare-keys";
/** the same as AI_KEY_STORAGE of LessonAiKey */
const MAIN_STORAGE = "lesson-ai-gemini-key";
/** told to the page when a request was counted or the keys were changed */
export const COUNTED = "gemini-counted";
export const tellCounted = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(COUNTED));
};

export const cleanKeyList = (list: readonly string[]): string[] =>
  [...new Set(list.map((k) => k.trim()).filter(Boolean))].slice(0, MAX_KEYS);
/** Spare keys beside this main one. */
export const cleanKeys = (list: readonly string[], main = ""): string[] =>
  cleanKeyList(list)
    .filter((k) => k !== main.trim())
    .slice(0, MAX_KEYS - 1);

function deviceKeys(): string[] {
  try {
    const main = localStorage.getItem(MAIN_STORAGE) ?? "";
    const v = JSON.parse(localStorage.getItem(SPARE_STORAGE) ?? "[]") as unknown;
    const spare = Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    return main.trim() ? cleanKeyList([main, ...spare]) : [];
  } catch {
    return [];
  }
}
export function forgetDeviceKeys(): void {
  try {
    localStorage.removeItem(MAIN_STORAGE);
    localStorage.removeItem(SPARE_STORAGE);
  } catch {
    /* storage blocked */
  }
  tellCounted();
}

/** null = not asked yet, or signed out */
let account: string[] | null = null;
export function setAccountKeys(keys: readonly string[] | null): void {
  account = keys && cleanKeyList(keys);
  tellCounted();
}
export interface Keys {
  /** the main one first */
  keys: string[];
  /** "device": only in this browser, from before keys belonged to the account */
  where: "account" | "device" | null;
}
export function currentKeys(): Keys {
  if (account?.length) return { keys: account, where: "account" };
  const keys = deviceKeys();
  return { keys, where: keys.length ? "device" : null };
}
export const mainKey = (): string => currentKeys().keys[0] ?? "";
export const spareKeys = (): string[] => currentKeys().keys.slice(1);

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
