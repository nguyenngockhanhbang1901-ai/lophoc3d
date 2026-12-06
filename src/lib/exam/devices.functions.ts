// Teacher-side server functions for "Quản lý thiết bị" (device login control of online-exam
// student accounts). Every call runs requireOwner and touches only rows whose owner_id is the
// signed-in teacher; binding changes go through the exam_device_* database functions, which
// also delete the student's sessions so access ends at the student's next request.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { compareByGivenName } from "./accounts";
import {
  type BindingStatus,
  type DeviceSettings,
  type DeviceSettingsRow,
  type DeviceType,
  MAX_LOCK_HOURS,
  MIN_LOCK_HOURS,
  resolveDeviceSettings,
} from "./device";

const uuid = z.string().uuid();
const NOT_READY =
  "Chưa tạo bảng kiểm soát thiết bị. Hãy áp dụng docs/thi-online/13-kiem-soat-thiet-bi.sql qua Lovable.";

async function settingsRows(ownerId: string): Promise<DeviceSettingsRow[]> {
  const { examDb } = await import("./db.server");
  const { data, error } = await examDb()
    .from("exam_device_settings")
    .select("class_id,enabled,lock_duration_hours,require_approval")
    .eq("owner_id", ownerId);
  if (error) throw new Error(NOT_READY);
  return (data ?? []) as DeviceSettingsRow[];
}

async function ownerClasses(ownerId: string) {
  const { examDb } = await import("./db.server");
  const { data, error } = await examDb()
    .from("exam_classes")
    .select("id,name,archived")
    .eq("owner_id", ownerId)
    .order("name");
  if (error) throw new Error("Không đọc được danh sách lớp");
  return (data ?? []) as { id: string; name: string; archived: boolean }[];
}

export interface DeviceSettingsView {
  general: DeviceSettings;
  classes: {
    classId: string;
    name: string;
    own: DeviceSettings | null;
    effective: DeviceSettings;
  }[];
}

export const readDeviceSettings = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }): Promise<DeviceSettingsView> => {
    const [rows, classes] = await Promise.all([
      settingsRows(context.userId),
      ownerClasses(context.userId),
    ]);
    const general = resolveDeviceSettings(
      rows.filter((r) => r.class_id === null),
      "",
    );
    return {
      general,
      classes: classes
        .filter((c) => !c.archived)
        .map((c) => {
          const own = rows.find((r) => r.class_id === c.id);
          return {
            classId: c.id,
            name: c.name,
            own: own ? resolveDeviceSettings([own], c.id) : null,
            effective: resolveDeviceSettings(rows, c.id),
          };
        }),
    };
  });

export const saveDeviceSettings = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      classId: uuid.nullable(), // null = áp dụng chung cho mọi lớp
      inherit: z.boolean().default(false), // lớp dùng lại cấu hình chung (xóa cấu hình riêng)
      enabled: z.boolean(),
      lockHours: z.number().int().min(MIN_LOCK_HOURS).max(MAX_LOCK_HOURS),
      requireApproval: z.boolean(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { examDb, ownedClass } = await import("./db.server");
    const db = examDb();
    const owner = context.userId;
    if (data.classId) await ownedClass(owner, data.classId);
    const classes = await ownerClasses(owner);
    const before = await settingsRows(owner);

    const scope = data.classId
      ? db.from("exam_device_settings").delete().eq("owner_id", owner).eq("class_id", data.classId)
      : db.from("exam_device_settings").delete().eq("owner_id", owner).is("class_id", null);
    const { error: delError } = await scope;
    if (delError) throw new Error("Không lưu được cấu hình");
    if (!(data.classId && data.inherit)) {
      const { error } = await db.from("exam_device_settings").insert({
        owner_id: owner,
        class_id: data.classId,
        enabled: data.enabled,
        lock_duration_hours: data.lockHours,
        require_approval: data.requireApproval,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error("Không lưu được cấu hình");
    }

    // Classes where control has just been switched on: sessions opened without a device
    // binding are signed out, so every student has to pass the device check once.
    const after = await settingsRows(owner);
    const switchedOn = classes
      .map((c) => c.id)
      .filter(
        (id) =>
          !resolveDeviceSettings(before, id).enabled && resolveDeviceSettings(after, id).enabled,
      );
    let signedOut = 0;
    if (switchedOn.length) {
      const { data: students } = await db
        .from("exam_students")
        .select("id")
        .eq("owner_id", owner)
        .in("class_id", switchedOn);
      const ids = ((students ?? []) as { id: string }[]).map((s) => s.id);
      for (let i = 0; i < ids.length; i += 200) {
        const { count } = await db
          .from("exam_student_sessions")
          .delete({ count: "exact" })
          .in("student_id", ids.slice(i, i + 200))
          .is("device_id", null);
        signedOut += count ?? 0;
      }
    }
    return { ok: true, signedOut };
  });

export interface DeviceRow {
  bindingId: string;
  status: BindingStatus;
  releaseReason: string | null;
  boundAt: string;
  lockedUntil: string;
  studentId: string;
  fullName: string;
  studentCode: string | null;
  username: string;
  classId: string;
  className: string;
  deviceId: string;
  deviceLabel: string;
  deviceType: DeviceType;
  browser: string;
  deviceBlocked: boolean;
  lastSeenAt: string;
  userAgent: string;
}

interface BindingJoin {
  id: string;
  status: BindingStatus;
  release_reason: string | null;
  bound_at: string;
  locked_until: string;
  student_id: string;
  device_id: string;
  created_at: string;
  student: {
    full_name: string;
    student_code: string | null;
    username: string;
    class_id: string;
  } | null;
  device: {
    label: string;
    device_type: DeviceType;
    browser: string;
    status: "active" | "blocked";
    last_seen_at: string;
    user_agent: string;
  } | null;
}

/** Active and pending bindings, plus devices the teacher revoked (still blocked). */
export const listDevices = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }): Promise<DeviceRow[]> => {
    const { examDb } = await import("./db.server");
    const db = examDb();
    const classes = await ownerClasses(context.userId);
    const className = new Map(classes.map((c) => [c.id, c.name]));
    const select =
      "id,status,release_reason,bound_at,locked_until,student_id,device_id,created_at," +
      "student:exam_students(full_name,student_code,username,class_id)," +
      "device:exam_devices(label,device_type,browser,status,last_seen_at,user_agent)";
    const [live, revoked] = await Promise.all([
      db
        .from("exam_device_bindings")
        .select(select)
        .eq("owner_id", context.userId)
        .in("status", ["active", "pending"])
        .limit(2000),
      db
        .from("exam_device_bindings")
        .select(select)
        .eq("owner_id", context.userId)
        .eq("status", "released")
        .eq("release_reason", "revoked")
        .order("released_at", { ascending: false })
        .limit(500),
    ]);
    if (live.error) throw new Error(NOT_READY);
    const seenDevice = new Set<string>();
    const rows: DeviceRow[] = [];
    const all = [
      ...((live.data ?? []) as unknown as BindingJoin[]),
      ...((revoked.data ?? []) as unknown as BindingJoin[]).filter(
        (b) => b.device?.status === "blocked",
      ),
    ];
    for (const b of all) {
      if (!b.student || !b.device) continue;
      // a revoked device is listed once (its latest revocation), and not if it is in use again
      if (b.status === "released") {
        if (seenDevice.has(b.device_id)) continue;
      }
      seenDevice.add(b.device_id);
      rows.push({
        bindingId: b.id,
        status: b.status,
        releaseReason: b.release_reason,
        boundAt: b.bound_at,
        lockedUntil: b.locked_until,
        studentId: b.student_id,
        fullName: b.student.full_name,
        studentCode: b.student.student_code,
        username: b.student.username,
        classId: b.student.class_id,
        className: className.get(b.student.class_id) ?? "",
        deviceId: b.device_id,
        deviceLabel: b.device.label,
        deviceType: b.device.device_type,
        browser: b.device.browser,
        deviceBlocked: b.device.status === "blocked",
        lastSeenAt: b.device.last_seen_at,
        userAgent: b.device.user_agent,
      });
    }
    return rows.sort(
      (a, b) =>
        a.className.localeCompare(b.className, "vi", { numeric: true }) ||
        compareByGivenName(a.fullName, b.fullName),
    );
  });

/** Mở khóa / thu hồi / hủy yêu cầu, one or many bindings (mở khóa hàng loạt). */
export const releaseDevices = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      bindingIds: z.array(uuid).min(1).max(500),
      action: z.enum(["unlock", "revoke", "cancel"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const { examDb } = await import("./db.server");
    const { data: n, error } = await examDb().rpc("exam_device_release", {
      p_owner: context.userId,
      p_binding_ids: data.bindingIds,
      p_action: data.action,
    });
    if (error) throw new Error("Không thực hiện được, hãy thử lại");
    return { changed: Number(n ?? 0) };
  });

/** Xác nhận chuyển thiết bị: a pending request becomes the student's binding. */
export const approveDevice = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ bindingId: uuid }))
  .handler(async ({ data, context }) => {
    const { examDb } = await import("./db.server");
    const { classDeviceSettings } = await import("./device.server");
    const db = examDb();
    const { data: row } = await db
      .from("exam_device_bindings")
      .select("student:exam_students(class_id)")
      .eq("id", data.bindingId)
      .eq("owner_id", context.userId)
      .eq("status", "pending")
      .maybeSingle();
    const classId = (row as { student: { class_id: string } | null } | null)?.student?.class_id;
    if (!classId) throw new Error("Yêu cầu không còn chờ duyệt");
    const settings = await classDeviceSettings(context.userId, classId);
    const { data: ok, error } = await db.rpc("exam_device_approve", {
      p_owner: context.userId,
      p_binding_id: data.bindingId,
      p_lock_hours: settings.lockHours,
    });
    if (error) throw new Error("Không duyệt được, hãy thử lại");
    if (!ok) throw new Error("Yêu cầu không còn chờ duyệt");
    return { ok: true };
  });

/** Bỏ chặn một thiết bị đã thu hồi (it may be bound again at the next sign-in). */
export const unblockDevice = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ deviceId: uuid, studentId: uuid.nullable() }))
  .handler(async ({ data, context }) => {
    const { examDb } = await import("./db.server");
    const db = examDb();
    const { data: rows, error } = await db
      .from("exam_devices")
      .update({ status: "active" })
      .eq("id", data.deviceId)
      .eq("owner_id", context.userId)
      .select("id");
    if (error || !rows?.length) throw new Error("Không tìm thấy thiết bị");
    await db.from("exam_device_logs").insert({
      owner_id: context.userId,
      student_id: data.studentId,
      device_id: data.deviceId,
      event: "unblock",
    });
    return { ok: true };
  });

export interface DeviceLogRow {
  at: string;
  event: string;
  reason: string;
  fullName: string;
  className: string;
  deviceLabel: string;
  studentId: string | null;
  classId: string;
}

/** The teacher's classes (not archived), ABC order: the class filter of the device page. */
export const deviceClasses = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }): Promise<{ id: string; name: string }[]> =>
    (await ownerClasses(context.userId))
      .filter((c) => !c.archived)
      .map(({ id, name }) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true })),
  );

/** The teacher's students of one class, or null for every class. */
async function classStudentIds(ownerId: string, classId: string): Promise<string[]> {
  const { examDb } = await import("./db.server");
  const { data, error } = await examDb()
    .from("exam_students")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("class_id", classId);
  if (error) throw new Error("Không đọc được danh sách học sinh");
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

const logFilter = z.object({
  studentId: uuid.nullable(),
  classId: uuid.nullable().default(null),
  from: z.string().datetime().nullable().default(null),
  to: z.string().datetime().nullable().default(null),
});

/** Login history: one student, or the newest events of one class / all the teacher's students. */
export const deviceLogs = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(logFilter)
  .handler(async ({ data, context }): Promise<DeviceLogRow[]> => {
    const { examDb } = await import("./db.server");
    const classes = await ownerClasses(context.userId);
    const className = new Map(classes.map((c) => [c.id, c.name]));
    let q = examDb()
      .from("exam_device_logs")
      .select(
        "at,event,reason,student_id,student:exam_students(full_name,class_id),device:exam_devices(label)",
      )
      .eq("owner_id", context.userId)
      .order("at", { ascending: false })
      .limit(data.studentId ? 100 : 500);
    if (data.studentId) q = q.eq("student_id", data.studentId);
    else if (data.classId) {
      const ids = await classStudentIds(context.userId, data.classId);
      if (!ids.length) return [];
      q = q.in("student_id", ids);
    }
    if (data.from) q = q.gte("at", data.from);
    if (data.to) q = q.lt("at", data.to);
    const { data: rows, error } = await q;
    if (error) throw new Error(NOT_READY);
    return (
      (rows ?? []) as unknown as {
        at: string;
        event: string;
        reason: string;
        student_id: string | null;
        student: { full_name: string; class_id: string } | null;
        device: { label: string } | null;
      }[]
    ).map((r) => ({
      at: r.at,
      event: r.event,
      reason: r.reason,
      fullName: r.student?.full_name ?? "",
      className: r.student ? (className.get(r.student.class_id) ?? "") : "",
      deviceLabel: r.device?.label ?? "",
      studentId: r.student_id,
      classId: r.student?.class_id ?? "",
    }));
  });

/**
 * Deletes login history: of one student, or of one class / every class within a period
 * ([from, to)). A student or a period is required, so one click never wipes everything.
 */
export const deleteDeviceLogs = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    logFilter.refine((d) => d.studentId || (d.from && d.to), "Chọn học sinh hoặc thời gian"),
  )
  .handler(async ({ data, context }): Promise<{ deleted: number }> => {
    const { examDb } = await import("./db.server");
    let q = examDb()
      .from("exam_device_logs")
      .delete({ count: "exact" })
      .eq("owner_id", context.userId);
    if (data.studentId) q = q.eq("student_id", data.studentId);
    else if (data.classId) {
      const ids = await classStudentIds(context.userId, data.classId);
      if (!ids.length) return { deleted: 0 };
      q = q.in("student_id", ids);
    }
    if (data.from) q = q.gte("at", data.from);
    if (data.to) q = q.lt("at", data.to);
    const { count, error } = await q;
    if (error) throw new Error("Không xóa được lịch sử đăng nhập");
    return { deleted: count ?? 0 };
  });
