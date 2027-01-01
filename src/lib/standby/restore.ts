// "Nạp bản sao lưu" on the standby site: in which order the tables go back, and what is left out.
import type { TableName } from "@/lib/backup/backup";

/** Tables in an order where every row finds the rows it points at. */
export const RESTORE_ORDER: TableName[] = [
  "lessons",
  "classrooms",
  "classroom_teams",
  "lesson111_students",
  "lesson_ai_prepared",
  "lesson_ai_solutions",
  "exam_classes",
  "exam_students",
  "exam_topics",
  "exam_banks",
  "exam_questions",
  "exam_matrices",
  "exam_assignments",
  "exam_attempts",
  "exam_answers",
  "exam_answer_events",
  "exam_violations",
  "exam_connection_events",
  "exam_retake_grants",
  "exam_paper_sheets",
  "exam_lesson_assignments",
  "exam_lesson_views",
  "exam_notifications",
  "exam_login_logs",
  "exam_device_settings",
  "gb_books",
  "gb_scores",
  "gb_subscores",
  "gb_bonus",
  "gb_bonus_log",
  "hr_class_settings",
  "hr_student_profiles",
  "hr_guardians",
  "hr_attendance_days",
  "hr_absences",
  "hr_behavior_events",
  "hr_incidents",
  "hr_weekly_results",
  "hr_evaluations",
  "hr_parent_contacts",
  "slide_game_runs",
  "slide_game_players",
  "slide_game_photos",
  "hw_assignments",
  "hw_targets",
  "hw_submissions",
  "hw_photos",
  "offline_tests",
  "offline_test_papers",
];

/**
 * A browser is known by a mark of its own at each web address, so the phones and sign-ins of the
 * live site mean nothing here; kept, they would only lock students out.
 */
export const LEFT_OUT: TableName[] = [
  "exam_devices",
  "exam_device_bindings",
  "exam_device_logs",
  "exam_student_sessions",
];

/** Files of no use at another address: notices to phones, and keys sealed by the live server. */
export function uselessFile(bucket: string, path: string): boolean {
  if (bucket !== "app-data") return false;
  return (
    path === "vapid.json" ||
    path === "hw-auto-owners.json" ||
    path === "hw-auto-beat.json" ||
    /^[^/]+\/ai-keys\.json$/.test(path) ||
    /^[^/]+\/push\//.test(path)
  );
}

/** The teacher whose data this is: the owner most rows name. */
export function ownersOf(rows: readonly { owner_id?: unknown }[]): string[] {
  const n = new Map<string, number>();
  for (const r of rows)
    if (typeof r.owner_id === "string") n.set(r.owner_id, (n.get(r.owner_id) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** Rows cut into requests small enough for the host (4.5 MB at most). */
export function inLoads(rows: readonly unknown[], max = 2_000_000, most = 500): string[] {
  const out: string[] = [];
  let now: string[] = [];
  let size = 0;
  for (const r of rows) {
    const text = JSON.stringify(r);
    if (now.length && (size + text.length > max || now.length >= most)) {
      out.push(`[${now.join(",")}]`);
      now = [];
      size = 0;
    }
    now.push(text);
    size += text.length;
  }
  if (now.length) out.push(`[${now.join(",")}]`);
  return out;
}

export interface PasswordRow {
  username: string;
  password: string;
}
/** "danh-sach-….xlsx" from "Sao lưu": the columns are found by their headings. */
export function passwordsIn(sheet: readonly (readonly unknown[])[]): PasswordRow[] {
  const at = sheet.findIndex((r) => r.some((c) => String(c ?? "").trim() === "Tên đăng nhập"));
  if (at < 0) return [];
  const head = sheet[at]!.map((c) => String(c ?? "").trim());
  const user = head.indexOf("Tên đăng nhập");
  const pass = head.indexOf("Mật khẩu");
  if (pass < 0) return [];
  return sheet.slice(at + 1).flatMap((r) => {
    const username = String(r[user] ?? "").trim();
    const password = String(r[pass] ?? "");
    return username && password ? [{ username, password }] : [];
  });
}
