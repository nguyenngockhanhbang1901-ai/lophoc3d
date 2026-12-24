import { describe, expect, it } from "vitest";
import { encrypt, fromB64, isPushAddress, newVapidKeys, toB64, vapidHeader } from "./webpush";

describe("Web Push", () => {
  it("encrypts exactly as the example of RFC 8291", async () => {
    const pub = fromB64(
      "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
    );
    const curve = { name: "ECDH", namedCurve: "P-256" };
    const jwk = {
      kty: "EC",
      crv: "P-256",
      x: toB64(pub.slice(1, 33)),
      y: toB64(pub.slice(33)),
    };
    const keys = {
      publicKey: await crypto.subtle.importKey("raw", pub, curve, true, []),
      privateKey: await crypto.subtle.importKey(
        "jwk",
        { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" },
        curve,
        true,
        ["deriveBits"],
      ),
    };
    const out = await encrypt(
      "When I grow up, I want to be a watermelon",
      {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
      { salt: fromB64("DGv6ra1nlYgDCS1FRnbzlw"), keys },
    );
    expect(toB64(out)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("signs for the push service with a key anyone can check", async () => {
    const keys = await newVapidKeys();
    const h = await vapidHeader("https://fcm.googleapis.com/fcm/send/abc", keys, "https://a.vn", 0);
    const [, head, body, sig] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/.exec(h)!;
    expect(JSON.parse(new TextDecoder().decode(fromB64(body!)))).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: 43200,
      sub: "https://a.vn",
    });
    const pub = await crypto.subtle.importKey(
      "raw",
      fromB64(keys.publicKey),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    expect(
      await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        pub,
        fromB64(sig!),
        new TextEncoder().encode(`${head}.${body}`),
      ),
    ).toBe(true);
  });

  it("only ever sends to the browsers' push services", () => {
    expect(isPushAddress("https://fcm.googleapis.com/fcm/send/x")).toBe(true);
    expect(isPushAddress("https://web.push.apple.com/x")).toBe(true);
    expect(isPushAddress("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isPushAddress("https://evilfcm.googleapis.com.vn/x")).toBe(false);
    expect(isPushAddress("https://notfcm.googleapis.com/x")).toBe(false);
    expect(isPushAddress("http://fcm.googleapis.com/x")).toBe(false);
    expect(isPushAddress("https://127.0.0.1/x")).toBe(false);
  });
});
