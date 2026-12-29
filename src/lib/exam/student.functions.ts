// Student-side server functions. Students have no Supabase account: they sign in with the
// username and password the teacher issued, receive a random session token, and send it
// with every call. Only the token's hash is stored, so a database leak reveals no sessions.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { normalizeLoginName, passwordProblem } from "./accounts";
import { IN_APP_MESSAGE, inAppBrowser } from "./anticheat";
import { deviceIdSchema, refusalMessage } from "./device";

const token = z.string().regex(/^[0-9a-f]{64}$/);
const FAILED_LIMIT = 10;
const FAILED_WINDOW_MS = 10 * 60_000;

export interface StudentProfile {
  fullName: string;
  username: string;
  birthDate: string | null;
  studentCode: string | null;
  className: string;
  schoolYear: string;
  subject: string;
  teacherName: string;
}

/** Names of teachers change rarely; asking the sign-in service for every student is slow. */
const teachers = new Map<string, { name: string; until: number }>();
async function teacherNameOf(ownerId: string): Promise<string> {
  const known = teachers.get(ownerId);
  if (known && known.until > Date.now()) return known.name;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.auth.admin.getUserById(ownerId);
    const meta = (data.user?.user_metadata ?? {}) as Record<string, unknown>;
    const { DISPLAY_NAME_KEY, providerName } = await import("@/lib/teacher-profile");
    const name = String(meta[DISPLAY_NAME_KEY] ?? "").trim() || providerName(meta, null);
    if (data.user) teachers.set(ownerId, { name, until: Date.now() + 600_000 });
    return name;
  } catch {
    return known?.name ?? "";
  }
}

async function profileOf(student: import("./db.server").ExamStudentRow): Promise<StudentProfile> {
  const { examDb } = await import("./db.server");
  const [{ data: cls }, teacherName] = await Promise.all([
    examDb()
      .from("exam_classes")
      .select("name,school_year,subject")
      .eq("id", student.class_id)
      .maybeSingle(),
    teacherNameOf(student.owner_id),
  ]);
  const c = (cls ?? { name: "", school_year: "", subject: "" }) as {
    name: string;
    school_year: string;
    subject: string;
  };
  return {
    fullName: student.full_name,
    username: student.username,
    birthDate: student.birth_date,
    studentCode: student.student_code,
    className: c.name,
    schoolYear: c.school_year,
    subject: c.subject,
    teacherName,
  };
}

export const studentLogin = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      username: z.string().min(1).max(64),
      password: z.string().min(1).max(64),
      // browser's device id (IndexedDB); optional so pages loaded before this update still work
      deviceId: deviceIdSchema.optional(),
    }),
  )
  .handler(async ({ data }): Promise<{ token: string; profile: StudentProfile }> => {
    const { examDb, requestUserAgent, SERVER_BUSY } = await import("./db.server");
    const { verifyPassword, newSessionToken, hashToken, SESSION_DAYS } = await import("./secrets");
    const db = examDb();
    const username = normalizeLoginName(data.username).slice(0, 64);
    const userAgent = requestUserAgent();
    if (inAppBrowser(userAgent)) throw new Error(IN_APP_MESSAGE);
    const since = new Date(Date.now() - FAILED_WINDOW_MS).toISOString();
    // Everything that can be asked together is: right after an exam a whole class signs in at once.
    // A question the database did not answer is "busy" (the page asks again), never "wrong".
    const [failed, found] = await Promise.all([
      db
        .from("exam_login_logs")
        .select("id", { count: "exact", head: true })
        .eq("username", username)
        .eq("success", false)
        .gte("at", since),
      db.from("exam_students").select("*").eq("username", username).maybeSingle(),
    ]);
    if ((failed.count ?? 0) >= FAILED_LIMIT)
      throw new Error(
        "Đăng nhập sai quá nhiều lần. Hãy thử lại sau 10 phút hoặc hỏi giáo viên mật khẩu.",
      );
    if (found.error) throw new Error(SERVER_BUSY);
    const student = found.data as import("./db.server").ExamStudentRow | null;
    const ok = student ? await verifyPassword(data.password, student.password_hash) : false;
    const noted = db
      .from("exam_login_logs")
      .insert({
        student_id: student?.id ?? null,
        username,
        success: ok && !student?.locked,
        user_agent: userAgent,
      })
      .then(
        () => undefined,
        () => undefined,
      );
    if (!student || !ok || student.locked) await noted;
    if (!student || !ok) throw new Error("Tên đăng nhập hoặc mật khẩu không đúng");
    if (student.locked) throw new Error("Tài khoản đang bị khóa. Hãy liên hệ giáo viên.");
    // a paper being taken right now stays on its device: no second login meanwhile
    const { DEVICE_TAKEOVER_MS } = await import("./anticheat");
    const { classDeviceSettings, deviceLogin } = await import("./device.server");
    const [{ data: busy }, settings] = await Promise.all([
      db
        .from("exam_attempts")
        .select("id")
        .eq("student_id", student.id)
        .eq("status", "in_progress")
        .gte("last_heartbeat_at", new Date(Date.now() - DEVICE_TAKEOVER_MS).toISOString())
        .limit(1),
      classDeviceSettings(student.owner_id, student.class_id),
      noted,
    ]);
    if (busy?.length)
      throw new Error(
        "Tài khoản đang làm bài trên một thiết bị khác. Nếu đó là máy của em vừa bị tắt, hãy chờ 30 giây rồi đăng nhập lại.",
      );

    const sessionToken = newSessionToken();
    const tokenHash = await hashToken(sessionToken);
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
    if (settings.enabled) {
      // binding check and session creation happen in one locked database transaction
      if (!data.deviceId) throw new Error(refusalMessage("no_device"));
      const result = await deviceLogin({
        ownerId: student.owner_id,
        studentId: student.id,
        deviceId: data.deviceId,
        userAgent,
        tokenHash,
        sessionExpires: expiresAt,
        settings,
      });
      if (!result.ok) throw new Error(refusalMessage(result.reason, result.lockedUntil));
    } else {
      const { error } = await db.from("exam_student_sessions").insert({
        token_hash: tokenHash,
        student_id: student.id,
        user_agent: userAgent,
        expires_at: expiresAt,
      });
      if (error) throw new Error(SERVER_BUSY);
    }
    // Drop expired sessions of this student while we are here.
    const [profile] = await Promise.all([
      profileOf(student),
      db
        .from("exam_student_sessions")
        .delete()
        .eq("student_id", student.id)
        .lt("expires_at", new Date().toISOString()),
    ]);
    return { token: sessionToken, profile };
  });

export const studentLogout = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }) => {
    const { examDb } = await import("./db.server");
    const { hashToken } = await import("./secrets");
    await examDb()
      .from("exam_student_sessions")
      .delete()
      .eq("token_hash", await hashToken(data.token));
    return { ok: true };
  });

export const studentProfile = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }): Promise<StudentProfile> => {
    const { sessionStudent } = await import("./db.server");
    const { student } = await sessionStudent(data.token);
    return profileOf(student);
  });

/** The student changes their own password; other devices are signed out and the teacher sees the new one. */
export const studentChangePassword = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, current: z.string().min(1).max(64), next: z.string().max(64) }))
  .handler(async ({ data }) => {
    const { sessionStudent, examDb, passwordKey } = await import("./db.server");
    const { verifyPassword, hashPassword, encryptSecret } = await import("./secrets");
    const problem = passwordProblem(data.next);
    if (problem) throw new Error(problem);
    const { student, tokenHash } = await sessionStudent(data.token);
    if (!(await verifyPassword(data.current, student.password_hash)))
      throw new Error("Mật khẩu hiện tại không đúng");
    if (data.current === data.next) throw new Error("Mật khẩu mới phải khác mật khẩu cũ");
    const db = examDb();
    const { error } = await db
      .from("exam_students")
      .update({
        password_hash: await hashPassword(data.next),
        // readable copy so the teacher's list shows the new password
        password_enc: await encryptSecret(data.next, passwordKey()),
        password_by_student: true,
        password_set_at: new Date().toISOString(),
      })
      .eq("id", student.id);
    if (error) throw new Error("Không đổi được mật khẩu");
    await db
      .from("exam_student_sessions")
      .delete()
      .eq("student_id", student.id)
      .neq("token_hash", tokenHash);
    return { ok: true };
  });
