// How a teacher appears on the site: a name and an avatar the teacher may set themselves.
// Both live in the Supabase user metadata under keys of our own (display_name, avatar_custom),
// which Google sign-in never overwrites, so the teacher's choice survives every new sign-in.

export const DISPLAY_NAME_KEY = "display_name";
export const AVATAR_KEY = "avatar_custom";
/** avatar_custom = "none": show the initial instead of any picture (also hides the Google photo). */
export const NO_AVATAR = "none";
export const DISPLAY_NAME_MAX = 60;

type Meta = Record<string, unknown> | null | undefined;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The name Google (or the sign-up form) gave the account. */
export function providerName(meta: Meta, email?: string | null): string {
  return str(meta?.["full_name"]) || str(meta?.["name"]) || (email ?? "").split("@")[0] || "";
}

/** The name shown everywhere: the teacher's own choice, else the provider's, else "Giáo viên". */
export function displayName(meta: Meta, email?: string | null): string {
  return str(meta?.[DISPLAY_NAME_KEY]) || providerName(meta, email) || "Giáo viên";
}

/** The Google photo, if any. */
export function providerAvatar(meta: Meta): string | null {
  return str(meta?.["avatar_url"]) || str(meta?.["picture"]) || null;
}

/** The picture shown, or null for the initial. */
export function displayAvatar(meta: Meta): string | null {
  const custom = str(meta?.[AVATAR_KEY]);
  if (custom === NO_AVATAR) return null;
  if (/^https:\/\//.test(custom)) return custom;
  return providerAvatar(meta);
}

/** One letter for the round badge: first letter of the given name (last word). */
export function initialOf(name: string): string {
  const word = name.trim().split(/\s+/).pop() ?? "";
  return (word[0] ?? "G").toLocaleUpperCase("vi");
}

/** Problem with a name the teacher typed, or null when it can be saved. */
export function displayNameProblem(name: string): string | null {
  const n = name.replace(/\s+/g, " ").trim();
  if (!n) return "Hãy nhập tên hiển thị";
  if (n.length > DISPLAY_NAME_MAX) return `Tên tối đa ${DISPLAY_NAME_MAX} ký tự`;
  return null;
}
