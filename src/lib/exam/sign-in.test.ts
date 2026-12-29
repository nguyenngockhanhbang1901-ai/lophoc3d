import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const row = vi.hoisted(() => ({ answers: [] as { data: unknown; error: unknown }[], asked: 0 }));
vi.mock("@/integrations/supabase/client.server", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "eq", "update", "delete", "lt"]) chain[k] = () => chain;
  chain["maybeSingle"] = async () => {
    row.asked++;
    return row.answers.shift() ?? { data: null, error: null };
  };
  chain["then"] = (ok: (v: unknown) => void) => ok({ data: null, error: null });
  return { supabaseAdmin: { from: () => chain } };
});
vi.mock("./device-id", () => ({ getDeviceId: async () => "may" }));

import { SERVER_BUSY, sessionStudent } from "./db.server";
import { signInPatiently } from "./sign-in";

describe("a busy server right after an exam", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    row.answers = [];
    row.asked = 0;
  });
  afterEach(() => vi.useRealTimers());
  const down = { data: null, error: { message: "timeout" } };

  it("does not end a student's session because the database did not answer", async () => {
    row.answers = [down, down];
    await expect(sessionStudent("t")).rejects.toThrow(SERVER_BUSY);
    expect(row.asked).toBe(2);
    // only a session that is really not there is over
    await expect(sessionStudent("t")).rejects.toThrow("SESSION_EXPIRED");
  });

  it("asks again by itself when signing in meets a busy server", async () => {
    let n = 0;
    const got = signInPatiently(
      async ({ data }) => {
        if (++n < 3) throw new Error(SERVER_BUSY);
        return data;
      },
      "a",
      "b",
    );
    await vi.runAllTimersAsync();
    expect(await got).toEqual({ username: "a", password: "b", deviceId: "may" });
    expect(n).toBe(3);
  });

  it("says a wrong password at once", async () => {
    let n = 0;
    const got = signInPatiently(
      async () => {
        n++;
        throw new Error("Sai tên đăng nhập hoặc mật khẩu");
      },
      "a",
      "b",
    ).catch((e: Error) => e.message);
    await vi.runAllTimersAsync();
    expect(await got).toContain("Sai tên đăng nhập");
    expect(n).toBe(1);
  });
});
