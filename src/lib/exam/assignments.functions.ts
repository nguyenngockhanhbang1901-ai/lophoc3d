// Teacher-side server functions for assignments: give a matrix to a class with a time window,
// edit or remove it, and read the results. The matrix is copied into the assignment, so later
// edits to the matrix never change an exam that is already given.
import { hasEssay, objectiveScore } from "./essay";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import {
  assignmentSettingsSchema,
  answerComplete,
  cancelledCounts,
  countedAttempt,
  assignedStudents,
  examCounts,
  bonusTiersSchema,
  readSettings,
  studentAnswerSchema,
  windowState,
  type AttemptStatus,
  type WindowState,
} from "./assignment";
import { compareByGivenName } from "./accounts";
import { needsTeacher, retakeState } from "./anticheat";
import { everyRow } from "./rows";
import { analyzeMatrix, matrixSlotsSchema, type MatrixSlot } from "./matrix";

const uuid = z.string().uuid();

/**
 * New points for the questions of an exam, same order and count. A đúng/sai question with
 * statement points is worth their sum; without them it follows the THPT rule.
 */
function applySlotPoints(
  slots: MatrixSlot[],
  points: { points: number; statementPoints: number[] | null }[],
): MatrixSlot[] {
  if (points.length !== slots.length)
    throw new Error("Số câu không khớp với đề, hãy tải lại trang");
  const next = slots.map((s, i) => {
    const p = points[i]!;
    const { statementPoints: _old, ...rest } = s;
    const sp = s.kind === "tf" ? p.statementPoints : null;
    return {
      ...rest,
      points: sp ? Math.round(sp.reduce((a, b) => a + b, 0) * 1e6) / 1e6 : p.points,
      ...(sp ? { statementPoints: sp } : {}),
    };
  });
  const total = next.reduce((t, s) => t + s.points, 0);
  if (total <= 0) throw new Error("Tổng điểm của đề phải lớn hơn 0");
  return next;
}

export interface AssignmentSummary {
  id: string;
  classId: string;
  className: string;
  matrixId: string | null;
  title: string;
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
  maxAttempts: number;
  questionCount: number;
  settings: z.infer<typeof assignmentSettingsSchema>;
  state: WindowState;
  studentCount: number;
  startedCount: number;
  finishedCount: number;
  workingCount: number;
  /** attempts exist: matrix and duration can no longer change */
  locked: boolean;
  /** "Sửa bài tập": students send in the questions they got wrong, worked out on paper */
  correction: import("@/lib/homework/correction.server").CorrectionState | null;
  /** the exam as given: kind and points of each question (points can still change) */
  slots: { kind: "mcq" | "tf" | "short"; points: number; statementPoints: number[] | null }[];
}

export const listAssignments = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(
    async ({ context }): Promise<{ serverNow: string; assignments: AssignmentSummary[] }> => {
      const { examDb } = await import("./db.server");
      const db = examDb();
      const { data, error } = await db
        .from("exam_assignments")
        .select(
          "id,class_id,matrix_id,title,opens_at,closes_at,duration_minutes,max_attempts,settings,slots",
        )
        .eq("owner_id", context.userId)
        .order("opens_at", { ascending: false });
      if (error)
        throw new Error(
          "Không đọc được danh sách bài giao. Bảng dữ liệu giao bài đã được tạo chưa?",
        );
      const rows = (data ?? []) as {
        id: string;
        class_id: string;
        matrix_id: string | null;
        title: string;
        opens_at: string;
        closes_at: string;
        duration_minutes: number;
        max_attempts: number;
        settings: unknown;
        slots: unknown[];
      }[];
      const now = Date.now();
      const classIds = [...new Set(rows.map((r) => r.class_id))];
      const paperIds = rows.filter((r) => readSettings(r.settings).paper).map((r) => r.id);
      const [{ data: classes }, students, attempts, { data: sheets }] = await Promise.all([
        classIds.length
          ? db.from("exam_classes").select("id,name").in("id", classIds)
          : Promise.resolve({ data: [] }),
        classIds.length
          ? everyRow<{ id: string; class_id: string }>(
              () => db.from("exam_students").select("id,class_id").in("class_id", classIds),
              "id",
            )
          : [],
        rows.length
          ? everyRow<{
              id: string;
              assignment_id: string;
              student_id: string;
              status: AttemptStatus;
            }>(
              () =>
                db
                  .from("exam_attempts")
                  .select("id,assignment_id,student_id,status")
                  .in(
                    "assignment_id",
                    rows.map((r) => r.id),
                  ),
              "id",
            )
          : [],
        paperIds.length
          ? db.from("exam_paper_sheets").select("assignment_id").in("assignment_id", paperIds)
          : Promise.resolve({ data: [] }),
      ]);
      const { correctionStates } = await import("@/lib/homework/correction.server");
      const corrections = await correctionStates(rows.map((r) => r.id));
      const printed = new Set(
        ((sheets ?? []) as { assignment_id: string }[]).map((r) => r.assignment_id),
      );
      const className = new Map(
        ((classes ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]),
      );
      if (!students || !attempts) throw new Error("Không đọc được số học sinh đã làm bài");
      const byExam = new Map<string, { id: string; student_id: string; status: AttemptStatus }[]>();
      for (const x of attempts)
        if (byExam.has(x.assignment_id)) byExam.get(x.assignment_id)!.push(x);
        else byExam.set(x.assignment_id, [x]);
      const counts = new Map(
        rows.map((r) => {
          const settings = readSettings(r.settings);
          const own = assignedStudents(
            settings,
            students.filter((s) => s.class_id === r.class_id),
          );
          return [
            r.id,
            examCounts(
              settings,
              own.map((s) => s.id),
              byExam.get(r.id) ?? [],
            ),
          ];
        }),
      );
      return {
        serverNow: new Date(now).toISOString(),
        assignments: rows.map((r) => ({
          id: r.id,
          classId: r.class_id,
          className: className.get(r.class_id) ?? "",
          matrixId: r.matrix_id,
          title: r.title,
          opensAt: r.opens_at,
          closesAt: r.closes_at,
          durationMinutes: r.duration_minutes,
          maxAttempts: r.max_attempts,
          questionCount: Array.isArray(r.slots) ? r.slots.length : 0,
          correction: corrections.get(r.id) ?? null,
          settings: readSettings(r.settings),
          state: windowState(r.opens_at, r.closes_at, now),
          ...counts.get(r.id)!,
          locked: byExam.has(r.id) || printed.has(r.id),
          slots: (Array.isArray(r.slots) ? r.slots : []).map((x) => {
            const s = x as {
              kind: "mcq" | "tf" | "short";
              points: number;
              statementPoints?: number[];
            };
            return { kind: s.kind, points: s.points, statementPoints: s.statementPoints ?? null };
          }),
        })),
      };
    },
  );

export const saveAssignment = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      id: uuid.optional(),
      classId: uuid,
      matrixId: uuid,
      title: z.string().trim().min(1).max(150),
      opensAt: z.string().datetime({ offset: true }),
      closesAt: z.string().datetime({ offset: true }),
      durationMinutes: z.number().int().min(1).max(300),
      maxAttempts: z.number().int().min(1).max(20),
      settings: assignmentSettingsSchema,
      /** new points per question, in exam order (also after papers were handed in) */
      slotPoints: z
        .array(
          z.object({
            points: z.number().min(0).max(100),
            statementPoints: z.array(z.number().min(0).max(100)).length(4).nullable(),
          }),
        )
        .max(200)
        .optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { examDb, ownedClass } = await import("./db.server");
    const db = examDb();
    await ownedClass(context.userId, data.classId);
    if (new Date(data.closesAt) <= new Date(data.opensAt))
      throw new Error("Giờ đóng phải sau giờ mở");

    const { data: matrix } = await db
      .from("exam_matrices")
      .select("id,slots,shuffle_options,shuffle_order,shuffle_statements,purpose")
      .eq("id", data.matrixId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!matrix) throw new Error("Không tìm thấy ma trận đề");
    const slots = matrixSlotsSchema.parse((matrix as { slots: unknown }).slots) as MatrixSlot[];
    const { loadSlotPool } = await import("./pool.server");
    const { pool, titles } = await loadSlotPool(db, context.userId, slots);
    const analysis = analyzeMatrix(slots, pool, titles, data.settings.scale);
    const blocking = analysis.problems.find((p) => p.severity === "error");
    if (blocking) throw new Error(`Ma trận chưa dùng được: ${blocking.message}`);
    // "chạy trạm": the length of the exam is the sum of the questions' times (online only)
    if (data.settings.paper) {
      data.settings.station = { ...data.settings.station, enabled: false };
      data.settings.offline = false;
      if (data.settings.essay && data.settings.essay.points >= data.settings.scale)
        throw new Error("Điểm phần tự luận phải nhỏ hơn thang điểm của bài");
    } else data.settings.essay = null;
    if (data.settings.station.enabled) {
      const { stationTotalSeconds } = await import("./station");
      const seconds = stationTotalSeconds(data.settings.station, slots);
      if (seconds / 60 > 300) throw new Error("Tổng thời gian chạy trạm dài quá 300 phút");
      data.durationMinutes = Math.min(300, Math.max(1, Math.ceil(seconds / 60)));
    }

    // a paper exam with a written part, given from a Word exam: the file's tự luận questions become
    // its printed questions (only while it has none, so the teacher's own edits stay)
    const fillEssay = async (assignmentId: string) => {
      if (!hasEssay(data.settings) || (matrix as { purpose?: string }).purpose !== "word_exam")
        return;
      const { readEssayText, writeEssayText } = await import("./essay-marks.server");
      if ((await readEssayText(context.userId, assignmentId)).questions.length) return;
      const { readWordEssay } = await import("./word-exam.server");
      const essay = await readWordEssay(context.userId, data.matrixId);
      if (essay) await writeEssayText(context.userId, assignmentId, { questions: essay.questions });
    };

    const common = {
      title: data.title,
      opens_at: data.opensAt,
      closes_at: data.closesAt,
      max_attempts: data.maxAttempts,
      settings: data.settings,
      updated_at: new Date().toISOString(),
    };
    const exam = {
      matrix_id: data.matrixId,
      slots: data.slotPoints ? applySlotPoints(slots, data.slotPoints) : slots,
      shuffle_options: (matrix as { shuffle_options: boolean }).shuffle_options,
      shuffle_order: (matrix as { shuffle_order: boolean }).shuffle_order,
      shuffle_statements: !!(matrix as { shuffle_statements?: boolean }).shuffle_statements,
      duration_minutes: data.durationMinutes,
    };
    if (data.id) {
      const { data: current } = await db
        .from("exam_assignments")
        .select("id,class_id,matrix_id,duration_minutes,slots,settings")
        .eq("id", data.id)
        .eq("owner_id", context.userId)
        .maybeSingle();
      if (!current) throw new Error("Không tìm thấy bài giao");
      const { count } = await db
        .from("exam_attempts")
        .select("id", { count: "exact", head: true })
        .eq("assignment_id", data.id);
      // printed paper sheets fix the exam like handed-in papers do
      const { count: sheets } = await db
        .from("exam_paper_sheets")
        .select("id", { count: "exact", head: true })
        .eq("assignment_id", data.id);
      const started = (count ?? 0) > 0 || (sheets ?? 0) > 0;
      const c = current as {
        class_id: string;
        matrix_id: string | null;
        duration_minutes: number;
        settings: unknown;
      };
      const before = readSettings(c.settings);
      // single-paper choices for cancelled papers are made in the results table, not here
      data.settings.cancelledScore = {
        mode: data.settings.cancelledScore.mode,
        picks: before.cancelledScore.picks,
      };
      common.settings = data.settings;
      if (
        started &&
        (before.station.enabled || data.settings.station.enabled) &&
        JSON.stringify(before.station) !== JSON.stringify(data.settings.station)
      )
        throw new Error(
          "Đã có học sinh làm bài: không đổi được chạy trạm (bật/tắt hay thời gian từng câu). Hãy giao một bài mới.",
        );
      if ((sheets ?? 0) > 0 && !data.settings.paper)
        throw new Error("Đã bốc đề giấy cho học sinh: không đổi sang thi online được.");
      if (
        started &&
        (c.class_id !== data.classId ||
          c.matrix_id !== data.matrixId ||
          c.duration_minutes !== data.durationMinutes)
      )
        throw new Error(
          "Đã có học sinh làm bài (hoặc đã bốc đề giấy): không đổi được lớp, ma trận hay thời lượng. Hãy giao một bài mới.",
        );
      // once papers exist the exam stays as given; only its points may change
      const givenSlots = matrixSlotsSchema.parse((current as { slots: unknown }).slots);
      const { error } = await db
        .from("exam_assignments")
        .update(
          started
            ? {
                ...common,
                ...(data.slotPoints ? { slots: applySlotPoints(givenSlots, data.slotPoints) } : {}),
              }
            : { ...common, ...exam, class_id: data.classId },
        )
        .eq("id", data.id)
        .eq("owner_id", context.userId);
      if (error) throw new Error("Không lưu được bài giao");
      // new points, scale or score rule: grade every handed-in paper again (and the gradebook)
      const { regradeAssignment, syncGradebook } = await import("./regrade.server");
      const regraded = started ? await regradeAssignment(data.id) : 0;
      if (!started) await syncGradebook(data.id);
      await fillEssay(data.id).catch(() => undefined);
      return { id: data.id, regraded };
    }
    const { data: row, error } = await db
      .from("exam_assignments")
      .insert({ ...common, ...exam, class_id: data.classId, owner_id: context.userId })
      .select("id,title,class_id,owner_id,opens_at,closes_at")
      .single();
    if (error || !row) throw new Error("Không giao được bài");
    await fillEssay((row as { id: string }).id).catch(() => undefined);
    const { notifyNewAssignment } = await import("./retakes.server");
    // a failed notice must not undo the assignment
    await notifyNewAssignment(
      row as {
        id: string;
        title: string;
        class_id: string;
        owner_id: string;
        opens_at: string;
        closes_at: string;
      },
      Date.now(),
      data.settings.students,
    ).catch(() => undefined);
    return { id: (row as { id: string }).id };
  });

export const deleteAssignment = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id: uuid }))
  .handler(async ({ data, context }) => {
    const { examDb } = await import("./db.server");
    // its "Sửa bài" (same id) goes with it, photos included
    const { deleteHomework } = await import("@/lib/homework/homework.server");
    await deleteHomework(context.userId, data.id).catch((e: unknown) => {
      if (!(e instanceof Error) || !/Không tìm thấy/.test(e.message)) throw e;
    });
    const { data: gone, error } = await examDb()
      .from("exam_assignments")
      .delete()
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .select("settings");
    if (error) throw new Error("Không xóa được bài giao");
    const was = readSettings((gone as { settings: unknown }[] | null)?.[0]?.settings);
    if (was.paper) {
      // the written part: its photos, key and marks
      const { dropTest } = await import("@/lib/marking/marking.server");
      const { dropEssays } = await import("./essay-marks.server");
      await Promise.all([
        dropTest(context.userId, data.id),
        dropEssays(context.userId, data.id),
      ]).catch(() => undefined);
    }
    const bonus = was.bonus;
    if (bonus) {
      const { refreshBookById } = await import("@/lib/gradebook/subscores.server");
      await refreshBookById(bonus.bookId).catch(() => undefined);
    }
    return { ok: true };
  });

export interface StudentResult {
  studentId: string;
  fullName: string;
  username: string;
  /** the attempt whose score counts (per the assignment's rule), or null */
  score: number | null;
  /** why the student cannot start again without the teacher, or null */
  waiting: string | null;
  /** an unused permission to retake */
  grant: { id: string; reason: string; expiresAt: string | null } | null;
  /** permissions given so far (revoked ones excluded) */
  grantCount: number;
  attempts: {
    id: string;
    attemptNo: number;
    status: AttemptStatus;
    code: string;
    startedAt: string;
    finishedAt: string | null;
    score: number | null;
    correctCount: number | null;
    questionCount: number;
    counts: boolean;
    violationCount: number;
    disconnectCount: number;
    editCount: number;
    /** live view of a paper being taken */
    reachedIndex: number;
    deadlineAt: string;
    lastSeenAt: string | null;
    /** a paper exam with a written part: the answer card alone */
    objective: number | null;
    /** a paper cancelled because the connection was lost: the drop that cancelled it */
    drop: { at: string; durationMs: number; dropNumber: number } | null;
    /** a paper cancelled because the connection was lost: may its score count? */
    scoreCounts: boolean;
    /** questions answered (a paper cancelled for a lost connection is graded on these) */
    answeredCount: number;
    /** "kiểm tra không cần mạng": the paper runs on the student's device */
    local: boolean;
  }[];
  /** the attempt whose score counts, or null */
  countedAttemptId: string | null;
}

export const assignmentResults = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }): Promise<{ serverNow: string; students: StudentResult[] }> => {
    const { examDb } = await import("./db.server");
    const { finishIfExpired, isLocalAttempt } = await import("./attempt.server");
    const db = examDb();
    const { data: a } = await db
      .from("exam_assignments")
      .select("id,class_id,settings,opens_at,closes_at,max_attempts")
      .eq("id", data.assignmentId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!a) throw new Error("Không tìm thấy bài giao");
    const assignment = a as {
      id: string;
      class_id: string;
      settings: unknown;
      opens_at: string;
      closes_at: string;
      max_attempts: number;
    };
    const { grantsByStudent } = await import("./retakes.server");
    const grants = await grantsByStudent(assignment.id);
    const window = windowState(assignment.opens_at, assignment.closes_at, Date.now());
    const settings = readSettings(assignment.settings);
    const [{ data: students }, { data: attempts }] = await Promise.all([
      db
        .from("exam_students")
        .select("id,full_name,username")
        .eq("class_id", assignment.class_id)
        .order("created_at")
        .order("full_name"),
      db
        .from("exam_attempts")
        .select(
          "id,student_id,attempt_no,status,code,started_at,deadline_at,finished_at,score,correct_count,results,items,counts_toward_attempts,violation_count,disconnect_count,edit_count,reached_index,last_heartbeat_at",
        )
        .eq("assignment_id", assignment.id)
        .order("attempt_no"),
    ]);
    type Row = {
      id: string;
      student_id: string;
      attempt_no: number;
      status: AttemptStatus;
      code: string;
      started_at: string;
      deadline_at: string;
      finished_at: string | null;
      score: number | null;
      correct_count: number | null;
      results: unknown;
      items: unknown[];
      counts_toward_attempts: boolean;
      violation_count: number | null;
      disconnect_count: number | null;
      edit_count: number | null;
      reached_index: number;
      last_heartbeat_at: string | null;
    };
    const rows = (attempts ?? []) as Row[];
    // papers whose time ran out are collected now, so the table never shows a stale "đang làm"
    for (const r of rows) {
      if (r.status === "in_progress" && new Date(r.deadline_at).getTime() < Date.now()) {
        const done = await finishIfExpired(r.id);
        if (done) Object.assign(r, done);
      }
    }
    const byStudent = new Map<string, Row[]>();
    for (const r of rows) byStudent.set(r.student_id, [...(byStudent.get(r.student_id) ?? []), r]);
    // papers cancelled for a lost connection: the drop that cancelled each, and how many
    // questions it had answered (the note the teacher sees next to its score)
    const cancelledIds = rows.filter((r) => r.status === "cancelled_network").map((r) => r.id);
    const dropOf = new Map<string, { at: string; durationMs: number; dropNumber: number }>();
    const answeredOf = new Map<string, number>();
    for (let i = 0; i < cancelledIds.length; i += 100) {
      const chunk = cancelledIds.slice(i, i + 100);
      const [{ data: drops }, answered] = await Promise.all([
        db
          .from("exam_connection_events")
          .select("attempt_id,started_at,duration_ms,drop_number,outcome")
          .in("attempt_id", chunk),
        everyRow<{ attempt_id: string; answer: unknown }>(
          () => db.from("exam_answers").select("attempt_id,answer").in("attempt_id", chunk),
          "attempt_id",
          "item_index",
        ),
      ]);
      for (const d of (drops ?? []) as {
        attempt_id: string;
        started_at: string;
        duration_ms: number;
        drop_number: number;
        outcome: string;
      }[])
        if (d.outcome !== "continue")
          dropOf.set(d.attempt_id, {
            at: d.started_at,
            durationMs: d.duration_ms,
            dropNumber: d.drop_number,
          });
      for (const a of answered ?? []) {
        const parsed = studentAnswerSchema.safeParse(a.answer);
        if (parsed.success && answerComplete(parsed.data))
          answeredOf.set(a.attempt_id, (answeredOf.get(a.attempt_id) ?? 0) + 1);
      }
    }
    return {
      serverNow: new Date().toISOString(),
      students: assignedStudents(
        settings,
        (students ?? []) as { id: string; full_name: string; username: string }[],
      )
        .slice()
        .sort((a, b) => compareByGivenName(a.full_name, b.full_name))
        .map((s) => {
          const list = byStudent.get(s.id) ?? [];
          const chosen = countedAttempt(
            list.map((r) => ({
              ...r,
              score: r.score === null ? null : Number(r.score),
              counts: true,
            })),
            settings,
          );
          const g = grants.get(s.id);
          const retake = retakeState(list, assignment.max_attempts, settings.autoRetakes, window);
          return {
            studentId: s.id,
            fullName: s.full_name,
            username: s.username,
            score: chosen?.score ?? null,
            countedAttemptId: chosen?.id ?? null,
            waiting: needsTeacher(list, retake),
            grant: g?.active
              ? { id: g.active.id, reason: g.active.reason, expiresAt: g.active.expires_at }
              : null,
            grantCount: g?.total ?? 0,
            attempts: list.map((r) => ({
              id: r.id,
              attemptNo: r.attempt_no,
              status: r.status,
              code: r.code,
              startedAt: r.started_at,
              finishedAt: r.finished_at,
              score: r.score === null ? null : Number(r.score),
              correctCount: r.correct_count,
              questionCount: Array.isArray(r.items) ? r.items.length : 0,
              counts: r.counts_toward_attempts,
              violationCount: r.violation_count ?? 0,
              disconnectCount: r.disconnect_count ?? 0,
              editCount: r.edit_count ?? 0,
              reachedIndex: r.reached_index,
              deadlineAt: r.deadline_at,
              lastSeenAt: r.last_heartbeat_at,
              objective: hasEssay(settings) ? objectiveScore(r.results, settings) : null,
              drop: dropOf.get(r.id) ?? null,
              scoreCounts: r.status === "cancelled_network" && cancelledCounts(settings, r.id),
              answeredCount: answeredOf.get(r.id) ?? 0,
              local: isLocalAttempt(r as { items: { local?: boolean }[] }),
            })),
          };
        }),
    };
  });

/**
 * The teacher's choice for one paper cancelled because the connection was lost: count its score
 * (true), never count it (false) or follow the assignment's rule (null). The gradebook follows.
 */
export const setCancelledScore = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid, attemptId: uuid, counts: z.boolean().nullable() }))
  .handler(async ({ data, context }) => {
    const { examDb } = await import("./db.server");
    const db = examDb();
    const { data: row } = await db
      .from("exam_assignments")
      .select("id,settings")
      .eq("id", data.assignmentId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!row) throw new Error("Không tìm thấy bài giao");
    const { data: attempt } = await db
      .from("exam_attempts")
      .select("id,status")
      .eq("id", data.attemptId)
      .eq("assignment_id", data.assignmentId)
      .maybeSingle();
    if ((attempt as { status?: string } | null)?.status !== "cancelled_network")
      throw new Error("Chỉ chọn được cho bài bị hủy do mất mạng");
    const settings = readSettings((row as { settings: unknown }).settings);
    const picks = { ...settings.cancelledScore.picks };
    if (data.counts === null) delete picks[data.attemptId];
    else picks[data.attemptId] = data.counts;
    const { error } = await db
      .from("exam_assignments")
      .update({
        settings: { ...settings, cancelledScore: { ...settings.cancelledScore, picks } },
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.assignmentId)
      .eq("owner_id", context.userId);
    if (error) throw new Error("Không lưu được lựa chọn");
    const { syncGradebook } = await import("./regrade.server");
    await syncGradebook(data.assignmentId).catch(() => undefined);
    return { ok: true };
  });

export const grantRetake = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      assignmentId: uuid,
      studentIds: z.array(uuid).min(1).max(200),
      reason: z.string().max(300),
      expiresAt: z.string().datetime({ offset: true }).nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { grantRetakes } = await import("./retakes.server");
    return grantRetakes(
      context.userId,
      data.assignmentId,
      data.studentIds,
      data.reason,
      data.expiresAt,
    );
  });

export const revokeRetake = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ grantId: uuid }))
  .handler(async ({ data, context }) => {
    const { revokeGrant } = await import("./retakes.server");
    return revokeGrant(context.userId, data.grantId);
  });

export const attemptDetail = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ attemptId: uuid }))
  .handler(async ({ data, context }) => {
    const { teacherAttemptDetail } = await import("./review.server");
    return teacherAttemptDetail(context.userId, data.attemptId);
  });

export const assignmentReport = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }) => {
    const { teacherAssignmentReport } = await import("./review.server");
    return teacherAssignmentReport(context.userId, data.assignmentId);
  });

/** The live ranking (teacher only): top 15, each student timed from their own start. */
export const assignmentRace = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }) => {
    const { teacherRace } = await import("./race.server");
    return teacherRace(context.userId, data.assignmentId);
  });

/** "Giao bài ngay": open a scheduled assignment for everyone now; the closing time stays. */
export const openNow = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }) => {
    const { openAssignmentNow } = await import("./race.server");
    return openAssignmentNow(context.userId, data.assignmentId);
  });

/** Per-question analysis: who got each question right, partly right, wrong or left it blank. */
export const assignmentQuestionStats = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }) => {
    const { questionAnalysis } = await import("./analysis.server");
    return questionAnalysis(context.userId, data.assignmentId);
  });

/** "Đóng bài": close now and collect papers still being written. */
export const closeNow = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: uuid }))
  .handler(async ({ data, context }) => {
    const { closeAssignmentNow } = await import("./analysis.server");
    return closeAssignmentNow(context.userId, data.assignmentId);
  });

/** The class's gradebooks and their score columns, for "Lấy điểm". */
export const gradebookTargets = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: uuid }))
  .handler(async ({ data, context }) => {
    const { examDb } = await import("./db.server");
    const { data: rows } = await examDb()
      .from("gb_books")
      .select("id,subject,semester,school_year,columns")
      .eq("owner_id", context.userId)
      .eq("class_id", data.classId);
    return (
      (rows ?? []) as {
        id: string;
        subject: string;
        semester: number;
        school_year: string;
        columns: unknown;
      }[]
    ).map((b) => ({
      id: b.id,
      label: `${b.subject} · HK${b.semester === 1 ? "I" : "II"} · ${b.school_year}`,
      columns: (Array.isArray(b.columns) ? b.columns : [])
        .filter((c: { kind?: string }) => ["tx", "gk", "ck"].includes(c?.kind ?? ""))
        .map((c: { key: string; label: string; subs?: { labels: string[]; split?: boolean } }) => ({
          key: c.key,
          label: c.label,
          /** names of the sub-score slots when the column is made of them (the online table of a split column) */
          subs: c.subs?.labels ?? null,
          /** slot of the first name (30 for the online table of a split column) */
          subBase: c.subs?.split ? 30 : 0,
        })),
    }));
  });

/** Turn "Lấy điểm" on (book + column) or off for one assignment; on copies the scores now. */
export const setGradebookLink = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      id: uuid,
      /** column "auto": the first empty TX column, or a new TX column when all are used */
      target: z
        .object({
          bookId: uuid,
          column: z.union([z.literal("auto"), z.string().regex(/^[a-z0-9_]{1,20}$/)]),
          mode: z.enum(["replace", "max", "avg"]).default("replace"),
          /** column with sub-scores: the slot (0 = x.1) or "new" for one more sub-score column */
          slot: z
            .union([z.number().int().min(0).max(29), z.literal("new")])
            .nullable()
            .default(null),
        })
        .nullable(),
      /** instead of a mark in a column: points added to or taken off the book's bonus */
      bonus: z.object({ bookId: uuid, tiers: bonusTiersSchema }).nullable().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { examDb } = await import("./db.server");
    const db = examDb();
    const { data: row } = await db
      .from("exam_assignments")
      .select("id,class_id,settings")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!row) throw new Error("Không tìm thấy bài giao");
    const a = row as { class_id: string; settings: unknown };
    const bonus = data.bonus ?? null;
    if (bonus) {
      if (data.target) throw new Error("Chỉ chọn một cách: ghi điểm hoặc cộng/trừ điểm");
      const { data: book } = await db
        .from("gb_books")
        .select("id,class_id")
        .eq("id", bonus.bookId)
        .eq("owner_id", context.userId)
        .maybeSingle();
      if ((book as { class_id: string } | null)?.class_id !== a.class_id)
        throw new Error("Sổ điểm này không phải của lớp được giao bài");
    }
    let target: { bookId: string; column: string } | null = null;
    let columnLabel: string | null = null;
    let addedColumn = false;
    let slot: number | null = null;
    if (data.target) {
      const { data: book } = await db
        .from("gb_books")
        .select("id,class_id,columns")
        .eq("id", data.target.bookId)
        .eq("owner_id", context.userId)
        .maybeSingle();
      const b = book as { class_id: string; columns: unknown } | null;
      if (!b || b.class_id !== a.class_id)
        throw new Error("Sổ điểm này không phải của lớp được giao bài");
      let column = data.target.column;
      if (column === "auto") {
        // the first TX column nobody has a score in, or a new TX column after the last one
        const { columnsSchema, nextTxColumn } = await import("@/lib/gradebook/scores");
        const columns = columnsSchema.parse(b.columns);
        const { data: filled } = await db
          .from("gb_scores")
          .select("column_key,num,txt")
          .eq("book_id", data.target.bookId);
        const used = new Set(
          ((filled ?? []) as { column_key: string; num: number | null; txt: string | null }[])
            .filter((r) => r.num !== null || !!r.txt)
            .map((r) => r.column_key),
        );
        const pick = nextTxColumn(columns, used);
        if ("error" in pick) throw new Error(pick.error);
        if (pick.columns) {
          const { error } = await db
            .from("gb_books")
            .update({ columns: pick.columns, updated_at: new Date().toISOString() })
            .eq("id", data.target.bookId);
          if (error) throw new Error("Không thêm được cột điểm mới");
          b.columns = pick.columns;
          addedColumn = true;
        }
        column = pick.key;
      }
      const col = (Array.isArray(b.columns) ? b.columns : []).find(
        (c: { key?: string }) => c?.key === column,
      ) as
        { kind?: string; label?: string; subs?: { labels: string[]; split?: boolean } } | undefined;
      if (!col || !["tx", "gk", "ck"].includes(col.kind ?? ""))
        throw new Error("Hãy chọn một cột điểm số (TX, GK hoặc CK)");
      target = { bookId: data.target.bookId, column };
      columnLabel = col.label ?? column;
      if (col.subs) {
        // a column made of sub-scores: the exam goes into one of them (a new one by default)
        let at = data.target.slot ?? "new";
        if (at === "new") {
          const { columnsSchema, withExtraSub } = await import("@/lib/gradebook/scores");
          const columns = withExtraSub(columnsSchema.parse(b.columns), column);
          const { error } = await db
            .from("gb_books")
            .update({ columns, updated_at: new Date().toISOString() })
            .eq("id", data.target.bookId);
          if (error) throw new Error("Không thêm được cột điểm phụ");
          at = col.subs.labels.length;
          columnLabel = columns.find((c) => c.key === column)!.subs!.labels[at]!;
          addedColumn = true;
        } else {
          if (at >= col.subs.labels.length) throw new Error("Không có ô điểm phụ này");
          columnLabel = col.subs.labels[at]!;
        }
        // the online table of a split column starts at slot 30
        slot = (col.subs.split ? 30 : 0) + at;
      }
    }
    let gradebook = null;
    if (target) {
      // remember the column's marks now: "higher"/"average" always compare with them, and they
      // come back when the exam is turned into points
      let base: Record<string, number> = {};
      const before = readSettings(a.settings).gradebook;
      if (
        before &&
        before.bookId === target.bookId &&
        before.column === target.column &&
        before.slot === slot
      )
        // linked to this column already: the cells now hold this exam's marks, keep the old ones
        base = before.base;
      else {
        const { data: students } = await db
          .from("exam_students")
          .select("id")
          .eq("class_id", a.class_id);
        const inClass = new Set(((students ?? []) as { id: string }[]).map((s) => s.id));
        const { data: cells } =
          slot === null
            ? await db
                .from("gb_scores")
                .select("student_id,num")
                .eq("book_id", target.bookId)
                .eq("column_key", target.column)
            : await db
                .from("gb_subscores")
                .select("student_id,num")
                .eq("book_id", target.bookId)
                .eq("column_key", target.column)
                .eq("slot", slot)
                .eq("green", false);
        base = Object.fromEntries(
          ((cells ?? []) as { student_id: string; num: number | string | null }[])
            .filter((c) => c.num !== null && inClass.has(c.student_id))
            .map((c) => [c.student_id, Number(c.num)]),
        );
      }
      gradebook = { ...target, mode: data.target!.mode, base, slot };
    }
    const settings = { ...readSettings(a.settings), gradebook, bonus };
    const { error } = await db
      .from("exam_assignments")
      .update({ settings, updated_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error("Không lưu được");
    const { syncGradebook } = await import("./regrade.server");
    let withdrawn: { cells: number; columns: string[] } = { cells: 0, columns: [] };
    if (bonus) {
      // never a mark and points for the same exam
      const { withdrawMarks } = await import("./withdraw.server");
      const was = readSettings(a.settings);
      withdrawn = await withdrawMarks(data.id, bonus.bookId, was);
      if (was.gradebook && was.gradebook.bookId !== bonus.bookId) {
        const other = await withdrawMarks(data.id, was.gradebook.bookId, was);
        withdrawn = {
          cells: withdrawn.cells + other.cells,
          columns: [...withdrawn.columns, ...other.columns],
        };
        const { refreshBookById } = await import("@/lib/gradebook/subscores.server");
        await refreshBookById(was.gradebook.bookId);
      }
    }
    const old = readSettings(a.settings).bonus;
    if (old && old.bookId !== bonus?.bookId) {
      // no longer counted there: that book's bonus goes back to what it was
      const { refreshBookById } = await import("@/lib/gradebook/subscores.server");
      await refreshBookById(old.bookId);
    }
    return {
      written: target || bonus ? await syncGradebook(data.id) : 0,
      column: columnLabel,
      addedColumn,
      /** marks of this exam taken out of the columns, as it now gives points */
      withdrawn,
    };
  });
