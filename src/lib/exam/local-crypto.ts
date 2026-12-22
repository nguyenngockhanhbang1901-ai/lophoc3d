// Locking a paper: AES-GCM with a random key. The same code runs on the server (locks) and in the
// browser (opens, once the server has handed the key over at the start of the exam).
const encoder = new TextEncoder();

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function newPaperKey(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(32)));
}

const load = (key: string, use: "encrypt" | "decrypt") =>
  crypto.subtle.importKey("raw", fromBase64(key) as BufferSource, "AES-GCM", false, [use]);

/** "<iv>.<data>", both base64 */
export async function encryptJson(value: unknown, key: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    await load(key, "encrypt"),
    encoder.encode(JSON.stringify(value)),
  );
  return `${toBase64(iv)}.${toBase64(new Uint8Array(data))}`;
}

export async function decryptJson<T>(locked: string, key: string): Promise<T> {
  const [iv, data] = locked.split(".");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(iv ?? "") as BufferSource },
    await load(key, "decrypt"),
    fromBase64(data ?? "") as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}
