// Web Push without a library (the server runs on Web Crypto): message encryption (RFC 8291,
// aes128gcm) and the sender's signature (VAPID, RFC 8292).
import { z } from "zod";

const te = new TextEncoder();
export const toB64 = (b: Uint8Array | ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export const fromB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Only the push services of the browsers: the address comes from the student's phone. */
const SERVICES =
  /^([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export const isPushAddress = (address: string): boolean => {
  try {
    const u = new URL(address);
    return u.protocol === "https:" && !u.port && SERVICES.test(u.hostname);
  } catch {
    return false;
  }
};
export const subscriptionSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushAddress),
  p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
});
export type Subscription = z.infer<typeof subscriptionSchema>;

export interface VapidKeys {
  publicKey: string;
  privateJwk: JsonWebKey;
}
const P256 = { name: "ECDH", namedCurve: "P-256" };
const bytes = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

export async function newVapidKeys(): Promise<VapidKeys> {
  const k = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  return {
    publicKey: toB64((await crypto.subtle.exportKey("raw", k.publicKey)) as ArrayBuffer),
    privateJwk: (await crypto.subtle.exportKey("jwk", k.privateKey)) as JsonWebKey,
  };
}

export async function vapidHeader(
  endpoint: string,
  keys: VapidKeys,
  contact: string,
  now = Date.now(),
): Promise<string> {
  const part = (v: unknown) => toB64(te.encode(JSON.stringify(v)));
  const head = part({ typ: "JWT", alg: "ES256" });
  const body = part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: contact,
  });
  const { kty, crv, x, y, d } = keys.privateJwk;
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty, crv, x, y, d } as JsonWebKey,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    te.encode(`${head}.${body}`),
  );
  return `vapid t=${head}.${body}.${toB64(signature)}, k=${keys.publicKey}`;
}

async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, [
    "deriveBits",
  ]);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: salt as BufferSource,
        info: info as BufferSource,
      },
      key,
      length * 8,
    ),
  );
}

/** The message only that phone can read. `fixed` is for the test vector of RFC 8291. */
export async function encrypt(
  text: string,
  to: Pick<Subscription, "p256dh" | "auth">,
  fixed?: { salt: Uint8Array; keys: CryptoKeyPair },
): Promise<Uint8Array> {
  const mine =
    fixed?.keys ?? ((await crypto.subtle.generateKey(P256, true, ["deriveBits"])) as CryptoKeyPair);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const theirs = fromB64(to.p256dh);
  const myPublic = new Uint8Array(
    (await crypto.subtle.exportKey("raw", mine.publicKey)) as ArrayBuffer,
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "ECDH",
        public: await crypto.subtle.importKey("raw", theirs as BufferSource, P256, false, []),
      },
      mine.privateKey,
      256,
    ),
  );
  const ikm = await hkdf(
    fromB64(to.auth),
    shared,
    bytes(te.encode("WebPush: info\0"), theirs, myPublic),
    32,
  );
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, [
    "encrypt",
  ]);
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce as BufferSource },
      key,
      bytes(te.encode(text), new Uint8Array([2])) as BufferSource,
    ),
  );
  const head = new Uint8Array(21);
  head.set(salt);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = myPublic.length;
  return bytes(head, myPublic, sealed);
}
