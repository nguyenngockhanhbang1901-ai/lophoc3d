// The teacher's Gemini keys, kept with the account: encrypted with the server's secret in the
// private bucket, given back only to the owner, and used here for marking by itself.
import { z } from "zod";
import { passwordKey } from "@/lib/exam/db.server";
import { decryptSecret, encryptSecret } from "@/lib/exam/secrets";
import { dropKept, readKept, writeKept } from "@/lib/kept/kept.server";
import { cleanKeyList } from "./keys";

const OWNERS = "hw-auto-owners.json";
const file = (owner: string) => `${owner}/ai-keys.json`;
/** where the first version of marking on the web kept them */
const before = (owner: string) => `${owner}/hw-auto.json`;

async function opened(value: unknown): Promise<string[]> {
  const secret = z.object({ secret: z.string() }).safeParse(value);
  if (!secret.success) return [];
  const text = await decryptSecret(secret.data.secret, passwordKey()).catch(() => null);
  try {
    const list = z.array(z.string()).safeParse(JSON.parse(text ?? "[]"));
    return list.success ? cleanKeyList(list.data) : [];
  } catch {
    return [];
  }
}
export async function readAiKeys(owner: string): Promise<string[]> {
  const now = await readKept(file(owner));
  return opened(now ?? (await readKept(before(owner))));
}
/** All of them at once, the main one first; none = removed from the web. */
export async function writeAiKeys(owner: string, keys: readonly string[]): Promise<void> {
  const list = cleanKeyList(keys);
  if (list.length)
    await writeKept(file(owner), {
      secret: await encryptSecret(JSON.stringify(list), passwordKey()),
    });
  else await dropKept([file(owner)]);
  const old = (await readKept(before(owner))) as {
    secret?: string | null;
    auto?: boolean;
    picked?: Record<string, boolean>;
  } | null;
  // without a key nothing can be marked by itself
  const ticked = !!old?.auto || Object.values(old?.picked ?? {}).some(Boolean);
  if (old && (old.secret || (!list.length && ticked)))
    await writeKept(before(owner), {
      ...old,
      secret: null,
      auto: !!old.auto && list.length > 0,
      ...(list.length ? {} : { picked: {} }),
    });
  const all = await keyOwners();
  if (list.length > 0 !== all.includes(owner))
    await writeKept(OWNERS, list.length ? [...all, owner] : all.filter((x) => x !== owner));
}
/** Those who keep a key: only for them has the clock something to look at. */
export async function keyOwners(): Promise<string[]> {
  const v = z.array(z.string().uuid()).safeParse(await readKept(OWNERS));
  return v.success ? v.data : [];
}
