import { describe, expect, it } from "vitest";
import {
  bindingState,
  clampLockHours,
  describeUserAgent,
  deviceIdSchema,
  refusalMessage,
  resolveDeviceSettings,
} from "./device";

describe("resolveDeviceSettings", () => {
  const general = {
    class_id: null,
    enabled: true,
    lock_duration_hours: 48,
    require_approval: false,
  };
  const own = { class_id: "c1", enabled: false, lock_duration_hours: 12, require_approval: true };

  it("is off when nothing is configured", () => {
    expect(resolveDeviceSettings([], "c1")).toEqual({
      enabled: false,
      lockHours: 24,
      requireApproval: false,
    });
  });
  it("uses the teacher's general settings", () => {
    expect(resolveDeviceSettings([general], "c2")).toEqual({
      enabled: true,
      lockHours: 48,
      requireApproval: false,
    });
  });
  it("lets a class's own row win", () => {
    expect(resolveDeviceSettings([general, own], "c1")).toEqual({
      enabled: false,
      lockHours: 12,
      requireApproval: true,
    });
  });
});

describe("clampLockHours", () => {
  it("keeps hours between 1 and 720", () => {
    expect(clampLockHours(0)).toBe(1);
    expect(clampLockHours(5000)).toBe(720);
    expect(clampLockHours(36.4)).toBe(36);
    expect(clampLockHours(Number.NaN)).toBe(24);
  });
});

describe("describeUserAgent", () => {
  it("names an Android phone with its model", () => {
    const ua =
      "Mozilla/5.0 (Linux; Android 13; SM-A536E Build/TP1A.220624.014) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";
    expect(describeUserAgent(ua)).toEqual({
      label: "Android SM-A536E · Chrome",
      type: "phone",
      browser: "Chrome",
    });
  });
  it("drops the reduced model 'K'", () => {
    const ua =
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";
    expect(describeUserAgent(ua).label).toBe("Android · Chrome");
  });
  it("recognises iPhone Safari, Cốc Cốc on Windows and tablets", () => {
    expect(
      describeUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      ),
    ).toEqual({ label: "iPhone · Safari", type: "phone", browser: "Safari" });
    expect(
      describeUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) coc_coc_browser/118.0 Chrome/112.0 Safari/537.36",
      ),
    ).toEqual({ label: "Windows · Cốc Cốc", type: "computer", browser: "Cốc Cốc" });
    expect(
      describeUserAgent(
        "Mozilla/5.0 (Linux; Android 12; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
      ).type,
    ).toBe("tablet");
  });
});

describe("deviceIdSchema", () => {
  it("accepts a v4 UUID only", () => {
    expect(deviceIdSchema.safeParse("3f2b8c1e-9d4a-4b6e-8f10-2a3b4c5d6e7f").success).toBe(true);
    expect(deviceIdSchema.safeParse("not-a-uuid").success).toBe(false);
    expect(deviceIdSchema.safeParse("3f2b8c1e-9d4a-1b6e-8f10-2a3b4c5d6e7f").success).toBe(false);
  });
});

describe("refusalMessage", () => {
  it("gives the four required messages without other accounts' details", () => {
    expect(refusalMessage("device_taken")).toContain(
      "Thiết bị này đã được liên kết với một tài khoản học sinh khác.",
    );
    expect(refusalMessage("device_taken")).toContain("Thiết bị đang trong thời gian khóa.");
    expect(refusalMessage("account_elsewhere")).toContain(
      "Tài khoản này đang được liên kết với một thiết bị khác.",
    );
    expect(refusalMessage("not_approved")).toContain("Thiết bị chưa được giáo viên cấp quyền.");
  });
  it("shows when the lock ends, in Vietnam time", () => {
    expect(refusalMessage("account_elsewhere", "2026-12-06T07:05:00Z")).toContain("14:05");
  });
});

describe("bindingState", () => {
  const now = Date.parse("2026-12-05T00:00:00Z");
  it("tells locked from unlocked by locked_until", () => {
    expect(bindingState("active", "2026-12-05T01:00:00Z", false, now)).toBe("locked");
    expect(bindingState("active", "2026-12-04T23:00:00Z", false, now)).toBe("unlocked");
  });
  it("shows pending and revoked devices", () => {
    expect(bindingState("pending", "2026-12-05T01:00:00Z", false, now)).toBe("pending");
    expect(bindingState("released", "2026-12-05T01:00:00Z", true, now)).toBe("blocked");
  });
});

describe("logPeriodRange", () => {
  it("turns a day, a month or a range of days into Vietnam-time instants", async () => {
    const { logPeriodRange } = await import("./device");
    expect(logPeriodRange({ kind: "day", day: "2026-12-06" })).toEqual({
      from: "2026-12-05T17:00:00.000Z",
      to: "2026-12-06T17:00:00.000Z",
    });
    expect(logPeriodRange({ kind: "month", month: "2026-12" })).toEqual({
      from: "2026-11-30T17:00:00.000Z",
      to: "2026-12-31T17:00:00.000Z",
    });
    expect(logPeriodRange({ kind: "range", from: "2026-12-01", to: "2026-12-03" })).toEqual({
      from: "2026-11-30T17:00:00.000Z",
      to: "2026-12-03T17:00:00.000Z",
    });
    expect(logPeriodRange({ kind: "range", from: "2026-12-05", to: "2026-12-01" })).toBeNull();
    expect(logPeriodRange({ kind: "day", day: "" })).toBeNull();
  });
});
