// Pure rules for student accounts: usernames, passwords, name normalisation.
// Kept free of I/O so they can be tested and shared by server and browser.

/** Letters without Vietnamese marks, đ → d, lower case. */
export function stripMarks(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

/** Trim and collapse inner spaces; keeps the teacher's spelling and capitals. */
export function cleanFullName(name: string): string {
  return name.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Key used to compare names: no marks, no case, single spaces. */
export function nameKey(name: string): string {
  return stripMarks(cleanFullName(name)).toLowerCase();
}

// Vietnamese tone marks (huyền, sắc, hỏi, ngã, nặng) as combining characters, in dictionary order.
const TONES = ["\u0300", "\u0301", "\u0309", "\u0303", "\u0323"];

/** One word split into its letters (vowel shapes ă â ê ô ơ ư đ kept) and its tone (0 = none, 1–5). */
function splitTone(word: string): { letters: string; tone: number } {
  let tone = 0;
  const letters = word
    .normalize("NFD")
    .replace(/[\u0300\u0301\u0303\u0309\u0323]/g, (m) => {
      tone = TONES.indexOf(m) + 1;
      return "";
    })
    .normalize("NFC")
    .toLowerCase();
  return { letters, tone };
}

/**
 * Key that tells two students apart: case and spacing ignored, but every Vietnamese mark kept,
 * so "Nguyễn Nhật Hào" and "Nguyễn Nhật Hạo" are different people. The tone is moved to the end
 * of each word, so old and new tone placement ("Hoà" / "Hòa") still count as the same name.
 */
export function personKey(name: string): string {
  return cleanFullName(name)
    .split(" ")
    .filter(Boolean)
    .map((w) => {
      const { letters, tone } = splitTone(w);
      return tone ? `${letters}${tone}` : letters;
    })
    .join(" ");
}

// Vietnamese alphabet order: a ă â b c d đ e ê g h i k l m n o ô ơ p q r s t u ư v x y
// (f j w z, digits and anything else fall in at their Latin place).
const ALPHABET = "aăâbcdđeêfghijklmnoôơpqrstuưvwxyz";

function compareWord(a: string, b: string): number {
  const x = splitTone(a);
  const y = splitTone(b);
  const n = Math.min(x.letters.length, y.letters.length);
  for (let i = 0; i < n; i++) {
    const ca = x.letters[i]!;
    const cb = y.letters[i]!;
    if (ca === cb) continue;
    const ia = ALPHABET.indexOf(ca);
    const ib = ALPHABET.indexOf(cb);
    if (ia >= 0 && ib >= 0) return ia - ib;
    return ca < cb ? -1 : 1;
  }
  return x.letters.length - y.letters.length || x.tone - y.tone;
}

function compareWords(a: string[], b: string[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const c = compareWord(a[i]!, b[i]!);
    if (c) return c;
  }
  return a.length - b.length;
}

/**
 * Vietnamese class-list order: by given name (the last word) in Vietnamese alphabet order
 * (letters first, then tone: ngang, huyền, sắc, hỏi, ngã, nặng), then by family and middle names.
 */
export function compareByGivenName(a: string, b: string): number {
  const wa = cleanFullName(a).split(" ").filter(Boolean);
  const wb = cleanFullName(b).split(" ").filter(Boolean);
  const ga = wa.pop() ?? "";
  const gb = wb.pop() ?? "";
  return compareWord(ga, gb) || compareWords(wa, wb);
}

/** Sort comparator for anything with a fullName, in Vietnamese class-list order. */
export function byGivenName<T extends { fullName: string }>(a: T, b: T): number {
  return compareByGivenName(a.fullName, b.fullName);
}

/**
 * Username stem from a Vietnamese full name: given name, then the first letters of the
 * family and middle names. "Nguyễn Văn An" → "annv". At least 3 characters, at most 20.
 */
export function usernameStem(fullName: string): string {
  const parts = nameKey(fullName)
    .split(" ")
    .map((p) => p.replace(/[^a-z0-9]/g, ""))
    .filter(Boolean);
  if (!parts.length) return "hs";
  const given = parts[parts.length - 1] ?? "";
  const initials = parts
    .slice(0, -1)
    .map((p) => p[0])
    .join("");
  const stem = (given + initials).slice(0, 20);
  return stem.length >= 2 ? stem : (stem + "hs").slice(0, 20);
}

export const USERNAME_PATTERN = /^[a-z0-9]{3,32}$/;

/** Stem plus a 4-digit number, e.g. annv4821. `digits` is any non-negative integer. */
export function makeUsername(fullName: string, digits: number): string {
  return usernameStem(fullName) + String(Math.abs(Math.trunc(digits)) % 10000).padStart(4, "0");
}

/** Characters that are hard to confuse when read off paper: no 0/o, 1/l/i. */
export const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const PASSWORD_LENGTH = 6;

/** Password from random byte values (one byte per character). */
export function makePassword(randomBytes: ArrayLike<number>): string {
  let out = "";
  for (let i = 0; i < PASSWORD_LENGTH; i++) {
    const byte = randomBytes[i] ?? 0;
    out += PASSWORD_ALPHABET[byte % PASSWORD_ALPHABET.length];
  }
  return out;
}

/** A password a teacher (class default) or student may set: 6–64 characters, no leading/trailing spaces. */
export function passwordProblem(password: string): string | null {
  if (password.length < 6) return "Mật khẩu cần ít nhất 6 ký tự";
  if (password.length > 64) return "Mật khẩu tối đa 64 ký tự";
  if (password.trim() !== password)
    return "Mật khẩu không được bắt đầu hoặc kết thúc bằng dấu cách";
  return null;
}

/** Username typed at login: lower case, no spaces, marks removed. */
export function normalizeLoginName(input: string): string {
  return stripMarks(input).toLowerCase().replace(/\s+/g, "");
}
