// Device login control for online-exam student accounts: pure rules shared by the server,
// the student sign-in screens and the teacher's "Quản lý thiết bị" page.
// A "device" is a random id the browser keeps in IndexedDB (see device-id.ts); the server
// stores only an HMAC of it. Bindings are created, moved and released only by the
// exam_device_* database functions (docs/thi-online/13-kiem-soat-thiet-bi.sql).
import { z } from "zod";

export const deviceIdSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

export type DeviceType = "phone" | "tablet" | "computer" | "other";

export type DeviceRefusal =
  "device_blocked" | "device_taken" | "account_elsewhere" | "not_approved" | "no_device";

export const LOCK_HOUR_CHOICES = [12, 24, 48, 72] as const;
export const MIN_LOCK_HOURS = 1;
export const MAX_LOCK_HOURS = 720;

export interface DeviceSettings {
  enabled: boolean;
  lockHours: number;
  requireApproval: boolean;
}

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  enabled: false,
  lockHours: 24,
  requireApproval: false,
};

export interface DeviceSettingsRow {
  class_id: string | null;
  enabled: boolean;
  lock_duration_hours: number;
  require_approval: boolean;
}

function fromRow(row: DeviceSettingsRow): DeviceSettings {
  return {
    enabled: row.enabled,
    lockHours: clampLockHours(row.lock_duration_hours),
    requireApproval: row.require_approval,
  };
}

/** A class's own row wins over the teacher's default row; with neither, control is off. */
export function resolveDeviceSettings(rows: DeviceSettingsRow[], classId: string): DeviceSettings {
  const own = rows.find((r) => r.class_id === classId);
  if (own) return fromRow(own);
  const general = rows.find((r) => r.class_id === null);
  return general ? fromRow(general) : { ...DEFAULT_DEVICE_SETTINGS };
}

export function clampLockHours(hours: number): number {
  if (!Number.isFinite(hours)) return DEFAULT_DEVICE_SETTINGS.lockHours;
  return Math.min(MAX_LOCK_HOURS, Math.max(MIN_LOCK_HOURS, Math.round(hours)));
}

/** A readable name for the device list, from the user agent only (browsers give no real name). */
export function describeUserAgent(ua: string): {
  label: string;
  type: DeviceType;
  browser: string;
} {
  const type: DeviceType =
    /iPad|Tablet|Kindle|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))
      ? "tablet"
      : /iPhone|iPod|Windows Phone/i.test(ua) || (/Android/i.test(ua) && /Mobile/i.test(ua))
        ? "phone"
        : /Windows|Macintosh|Mac OS X|Linux|CrOS|X11/i.test(ua)
          ? "computer"
          : "other";
  const browser = /CocCoc|coc_coc/i.test(ua)
    ? "Cốc Cốc"
    : /Edg\//i.test(ua)
      ? "Edge"
      : /OPR\/|Opera/i.test(ua)
        ? "Opera"
        : /SamsungBrowser/i.test(ua)
          ? "Samsung Internet"
          : /Zalo/i.test(ua)
            ? "Zalo"
            : /FBAN|FBAV|FB_IAB/i.test(ua)
              ? "Facebook"
              : /Firefox|FxiOS/i.test(ua)
                ? "Firefox"
                : /Chrome|CriOS/i.test(ua)
                  ? "Chrome"
                  : /Safari/i.test(ua)
                    ? "Safari"
                    : "Khác";
  const os = /iPhone|iPod/i.test(ua)
    ? "iPhone"
    : /iPad/i.test(ua)
      ? "iPad"
      : /Android/i.test(ua)
        ? androidModel(ua)
        : /Windows/i.test(ua)
          ? "Windows"
          : /CrOS/i.test(ua)
            ? "Chromebook"
            : /Macintosh|Mac OS X/i.test(ua)
              ? "Mac"
              : /Linux/i.test(ua)
                ? "Linux"
                : "Thiết bị";
  return { label: `${os} · ${browser}`.slice(0, 80), type, browser };
}

function androidModel(ua: string): string {
  // "Android 13; SM-A536E Build/…" → "Android SM-A536E"; reduced UAs ("Android 10; K") → "Android"
  const m = /Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?[;)]/i.exec(ua);
  const model = m?.[1]?.trim() ?? "";
  return model && model !== "K" && !/^wv$/i.test(model)
    ? `Android ${model}`.slice(0, 50)
    : "Android";
}

export const DEVICE_TYPE_LABEL: Record<DeviceType, string> = {
  phone: "Điện thoại",
  tablet: "Máy tính bảng",
  computer: "Máy tính",
  other: "Khác",
};

/** "14:05 06/12" in Vietnam time. */
export function formatLockTime(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

/** What the student sees; never names or details of the other account. */
export function refusalMessage(reason: DeviceRefusal, lockedUntil?: string | null): string {
  const until = lockedUntil ? ` Vui lòng thử lại sau ${formatLockTime(lockedUntil)}` : "";
  switch (reason) {
    case "device_taken":
      return `Thiết bị này đã được liên kết với một tài khoản học sinh khác. Thiết bị đang trong thời gian khóa.${until ? until + "." : " Vui lòng thử lại sau."} Nếu cần gấp, hãy báo giáo viên.`;
    case "account_elsewhere":
      return `Tài khoản này đang được liên kết với một thiết bị khác.${until ? until + "," : ""} hoặc dùng lại đúng máy và trình duyệt em đã đăng nhập lần trước. Nếu cần gấp, hãy báo giáo viên mở khóa.`;
    case "not_approved":
      return "Thiết bị chưa được giáo viên cấp quyền. Hãy báo giáo viên xác nhận thiết bị này rồi đăng nhập lại.";
    case "device_blocked":
      return "Thiết bị này đã bị giáo viên thu hồi quyền đăng nhập. Hãy liên hệ giáo viên.";
    case "no_device":
      return "Trình duyệt chưa gửi mã thiết bị. Hãy tải lại trang rồi đăng nhập lại (không dùng chế độ ẩn danh).";
  }
}

export type BindingStatus = "active" | "pending" | "released";

/** Status shown in the teacher's list. */
export function bindingState(
  status: BindingStatus,
  lockedUntil: string,
  deviceBlocked: boolean,
  now = Date.now(),
): "locked" | "unlocked" | "pending" | "blocked" | "released" {
  if (deviceBlocked) return "blocked";
  if (status === "pending") return "pending";
  if (status === "released") return "released";
  return new Date(lockedUntil).getTime() > now ? "locked" : "unlocked";
}

export const BINDING_STATE_LABEL = {
  locked: "Đang khóa",
  unlocked: "Hết khóa",
  pending: "Chờ duyệt",
  blocked: "Đã thu hồi",
  released: "Đã gỡ",
} as const;

export const DEVICE_EVENT_LABEL: Record<string, string> = {
  login: "Đăng nhập",
  bind: "Liên kết thiết bị",
  transfer: "Chuyển thiết bị",
  refused: "Bị từ chối",
  pending: "Chờ giáo viên duyệt",
  approve: "Giáo viên duyệt",
  unlock: "Giáo viên mở khóa",
  revoke: "Giáo viên thu hồi",
  unblock: "Giáo viên bỏ chặn thiết bị",
};

export const DEVICE_REASON_LABEL: Record<string, string> = {
  device_blocked: "thiết bị đã bị thu hồi",
  device_taken: "thiết bị thuộc tài khoản khác",
  account_elsewhere: "tài khoản đang ở thiết bị khác",
  not_approved: "chưa được duyệt",
  cancelled: "hủy yêu cầu",
};

/** Which login-history events a teacher picks (to show or delete), in Vietnam time. */
export type LogPeriod =
  | { kind: "day"; day: string } // YYYY-MM-DD
  | { kind: "month"; month: string } // YYYY-MM
  | { kind: "range"; from: string; to: string }; // YYYY-MM-DD, both days included

const vnMidnight = (day: string) => new Date(`${day}T00:00:00+07:00`);
const nextDay = (day: string) => new Date(vnMidnight(day).getTime() + 86_400_000);

/** The period as [from, to) instants, or null when it is not filled in correctly. */
export function logPeriodRange(p: LogPeriod): { from: string; to: string } | null {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (p.kind === "day") {
    if (!day.test(p.day)) return null;
    return { from: vnMidnight(p.day).toISOString(), to: nextDay(p.day).toISOString() };
  }
  if (p.kind === "month") {
    const m = /^(\d{4})-(\d{2})$/.exec(p.month);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12) return null;
    const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
    return {
      from: vnMidnight(`${p.month}-01`).toISOString(),
      to: vnMidnight(`${next}-01`).toISOString(),
    };
  }
  if (!day.test(p.from) || !day.test(p.to) || p.from > p.to) return null;
  return { from: vnMidnight(p.from).toISOString(), to: nextDay(p.to).toISOString() };
}
