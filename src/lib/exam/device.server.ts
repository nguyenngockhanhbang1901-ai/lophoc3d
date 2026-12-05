// Server side of device login control. The binding rules themselves run inside the
// exam_device_login database function (one transaction, advisory locks), so two sign-ins
// at the same moment can never both pass; this module only prepares its arguments.
import { examDb, passwordKey } from "./db.server";
import {
  type DeviceRefusal,
  type DeviceSettings,
  type DeviceSettingsRow,
  DEFAULT_DEVICE_SETTINGS,
  describeUserAgent,
  resolveDeviceSettings,
} from "./device";

const encoder = new TextEncoder();
let hmacKey: Promise<CryptoKey> | null = null;

function deviceKey(): Promise<CryptoKey> {
  if (!hmacKey) {
    hmacKey = crypto.subtle.importKey(
      "raw",
      encoder.encode(`lophoc3d-device-v1:${passwordKey()}`),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    hmacKey.catch(() => (hmacKey = null));
  }
  return hmacKey;
}

/** HMAC of the browser's device id: the database never sees the id itself. */
export async function deviceHash(deviceId: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", await deviceKey(), encoder.encode(deviceId));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Settings that apply to a class. Until docs/thi-online/13-kiem-soat-thiet-bi.sql is applied
 * the table does not exist: then control is simply off and sign-in works exactly as before.
 */
export async function classDeviceSettings(
  ownerId: string,
  classId: string,
): Promise<DeviceSettings> {
  const { data, error } = await examDb()
    .from("exam_device_settings")
    .select("class_id,enabled,lock_duration_hours,require_approval")
    .eq("owner_id", ownerId)
    .or(`class_id.is.null,class_id.eq.${classId}`);
  if (error) return { ...DEFAULT_DEVICE_SETTINGS };
  return resolveDeviceSettings((data ?? []) as DeviceSettingsRow[], classId);
}

export type DeviceLoginResult =
  | { ok: true; lockedUntil: string | null }
  | { ok: false; reason: DeviceRefusal; lockedUntil: string | null };

/** Checks the device and, when allowed, creates the binding and the session together. */
export async function deviceLogin(args: {
  ownerId: string;
  studentId: string;
  deviceId: string;
  userAgent: string;
  tokenHash: string;
  sessionExpires: string;
  settings: DeviceSettings;
}): Promise<DeviceLoginResult> {
  const info = describeUserAgent(args.userAgent);
  const { data, error } = await examDb().rpc("exam_device_login", {
    p_owner: args.ownerId,
    p_student: args.studentId,
    p_device_hash: await deviceHash(args.deviceId),
    p_label: info.label,
    p_device_type: info.type,
    p_browser: info.browser,
    p_user_agent: args.userAgent,
    p_token_hash: args.tokenHash,
    p_session_expires: args.sessionExpires,
    p_lock_hours: args.settings.lockHours,
    p_require_approval: args.settings.requireApproval,
  });
  if (error || !data) throw new Error("Không kiểm tra được thiết bị, hãy thử lại");
  const r = data as { ok: boolean; reason?: DeviceRefusal; locked_until?: string | null };
  if (r.ok) return { ok: true, lockedUntil: r.locked_until ?? null };
  return {
    ok: false,
    reason: r.reason ?? "account_elsewhere",
    lockedUntil: r.locked_until ?? null,
  };
}
