// "Sơ đồ chỗ ngồi": the class as it sits. A tap on a seat takes the roll or records a plus or a
// minus; "Đổi chỗ" moves students; "Chia chỗ" shares the class out again.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeftRight,
  CheckCircle2,
  FlipVertical2,
  GraduationCap,
  Printer,
  Shuffle,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TeacherShell } from "@/components/site/TeacherShell";
import { useTeacher } from "@/components/slides/use-teacher";
import { useBehind } from "@/components/gradebook/use-behind";
import { recordBehavior, undoBehavior } from "@/lib/gradebook/gradebook.functions";
import { formatNumber, labelOf, type BehaviorKind } from "@/lib/gradebook/scores";
import {
  KIND_LABEL,
  KIND_SHORT,
  SESSION_LABEL,
  sessionsFor,
  type AbsenceKind,
  type Session,
} from "@/lib/homeroom/attendance";
import { listHomeroomClasses, type HomeroomClass } from "@/lib/homeroom/homeroom.functions";
import { displayDay, vnToday, weekdayName } from "@/lib/homeroom/periods";
import type { Gender } from "@/lib/homeroom/profiles";
import {
  arrange,
  evenCounts,
  guessGender,
  planProblem,
  seatAt,
  seatKey,
  seatLabel,
  swapSeats,
  type GroupCount,
  type SeatPlan,
} from "@/lib/homeroom/seating";
import {
  markSeat,
  saveGenders,
  saveSeating,
  seatingData,
  type SeatingData,
} from "@/lib/homeroom/seating.functions";
import { errorText } from "./HomeroomFrame";
import { printTable } from "./sheets";

const KIND_STYLE: Record<AbsenceKind, string> = {
  co_phep: "bg-amber-500 text-white",
  khong_phep: "bg-red-600 text-white",
  di_muon: "bg-sky-600 text-white",
};
const KINDS: AbsenceKind[] = ["co_phep", "khong_phep", "di_muon"];
const PICK_KEY = "lhs-so-do-lop";

export function SeatingPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="hr-seats" title="Sơ đồ chỗ ngồi">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để xem sơ đồ lớp.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap /> Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <Classes />
      )}
    </TeacherShell>
  );
}

function Classes() {
  const list = useServerFn(listHomeroomClasses);
  const [classes, setClasses] = useState<HomeroomClass[] | null>(null);
  const [classId, setClassId] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    list()
      .then((all) => {
        let want = "";
        try {
          want = localStorage.getItem(PICK_KEY) ?? "";
        } catch {
          /* private mode */
        }
        // the homeroom class first, then the one looked at last
        const first = all.find((c) => c.id === want) ?? all.find((c) => c.settings) ?? all[0];
        setClasses(all);
        setClassId(first?.id ?? "");
      })
      .catch((e) => setError(errorText(e)));
  }, [list]);
  if (error) return <p className="error-note">{error}</p>;
  if (!classes) return <p className="text-muted-foreground">Đang tải lớp…</p>;
  if (!classId)
    return (
      <Button asChild>
        <Link to="/lop-thi">Tạo lớp và nhập danh sách học sinh</Link>
      </Button>
    );
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Chọn lớp">
        {classes.map((c) => (
          <Button
            key={c.id}
            size="sm"
            variant={c.id === classId ? "default" : "outline"}
            onClick={() => {
              setClassId(c.id);
              try {
                localStorage.setItem(PICK_KEY, c.id);
              } catch {
                /* private mode */
              }
            }}
          >
            {c.name}
          </Button>
        ))}
      </div>
      <Seating key={classId} classId={classId} name={classes.find((c) => c.id === classId)!.name} />
    </div>
  );
}

const shortName = (name: string) => name.trim().split(/\s+/).slice(-2).join(" ");

export function Seating({ classId, name }: { classId: string; name: string }) {
  const load = useServerFn(seatingData);
  const save = useServerFn(saveSeating);
  const mark = useServerFn(markSeat);
  const record = useServerFn(recordBehavior);
  const undo = useServerFn(undoBehavior);
  const { later } = useBehind();
  /** ids given here, and the ones the server gave for them ("" = it never got there) */
  const real = useRef(new Map<string, string>());
  const day = vnToday();
  const [data, setData] = useState<SeatingData | null>(null);
  const [plan, setPlan] = useState<SeatPlan | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [subject, setSubject] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [fromDesk, setFromDesk] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    try {
      const d = await load({ data: { classId, day } });
      setData(d);
      setPlan(d.plan);
      setSession(
        (s) =>
          s ??
          (d.twoSessions
            ? new Date(Date.now() + 7 * 3600_000).getUTCHours() < 12
              ? "sang"
              : "chieu"
            : "ca_ngay"),
      );
      setSubject((s) => s || (d.subjects[0]?.subject ?? ""));
    } catch (e) {
      setError(errorText(e));
    }
  }, [load, classId, day]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const byId = useMemo(() => new Map((data?.students ?? []).map((s) => [s.id, s])), [data]);
  const book = data?.subjects.find((s) => s.subject === subject) ?? null;
  const points = useMemo(() => new Map(book?.items.map((i) => [i.kind, i.points]) ?? []), [book]);
  const absence = (id: string) =>
    data?.absences.find((a) => a.studentId === id && a.session === session)?.kind ?? null;
  const sumOf = (id: string, good: boolean) =>
    (book?.events ?? [])
      .filter((e) => e.studentId === id)
      .map((e) => points.get(e.kind) ?? 0)
      .filter((p) => (good ? p > 0 : p < 0))
      .reduce((a, b) => a + b, 0);

  /** the plan as the teacher changed it, kept at once */
  async function keep(next: SeatPlan, toProfiles = false) {
    const before = plan;
    setPlan(next);
    setError("");
    try {
      await save({ data: { classId, plan: next, toProfiles } });
      return true;
    } catch (e) {
      setPlan(before);
      setError(errorText(e));
      return false;
    }
  }
  async function setAbsence(studentId: string | null, kind: AbsenceKind | null) {
    if (!data || !session) return;
    const before = data;
    setError("");
    setData({
      ...data,
      absences: studentId
        ? [
            ...data.absences.filter((a) => a.studentId !== studentId || a.session !== session),
            ...(kind ? [{ studentId, session, kind }] : []),
          ]
        : data.absences,
      taken: [...new Set([...data.taken, session])],
    });
    try {
      await mark({ data: { classId, day, session, studentId, kind } });
      if (!studentId) setNotice("Đã điểm danh. Em không bị đánh dấu được tính là có mặt.");
    } catch (e) {
      setData(before);
      setError(errorText(e));
    }
  }
  const setEvents = (fn: (l: SeatingData["subjects"][number]["events"]) => typeof l) =>
    setData((d) =>
      d
        ? {
            ...d,
            subjects: d.subjects.map((s) =>
              s.subject === subject ? { ...s, events: fn(s.events) } : s,
            ),
          }
        : d,
    );
  // shown at once, sent behind it
  function add(studentId: string, kind: BehaviorKind) {
    const id = `cho-${crypto.randomUUID()}`;
    setError("");
    setEvents((l) => [...l, { id, studentId, kind }]);
    later(studentId, async () => {
      try {
        const e = await record({ data: { classId, studentId, kind, subject, day, note: "" } });
        real.current.set(id, e.id);
        setEvents((l) => l.map((x) => (x.id === id ? { ...x, id: e.id } : x)));
      } catch (e) {
        real.current.set(id, "");
        setEvents((l) => l.filter((x) => x.id !== id));
        setError(`Chưa ghi được cho ${byId.get(studentId)?.fullName ?? "em này"}. ${errorText(e)}`);
      }
    });
  }
  function takeBack(ev: SeatingData["subjects"][number]["events"][number]) {
    setError("");
    setEvents((l) => l.filter((x) => x.id !== ev.id));
    later(ev.studentId, async () => {
      const id = real.current.get(ev.id) ?? ev.id;
      if (!id) return;
      setEvents((l) => l.filter((x) => x.id !== id));
      try {
        await undo({ data: { id } });
      } catch (e) {
        setEvents((l) => [...l, { ...ev, id }]);
        setError(errorText(e));
      }
    });
  }

  if (!data || !plan || !session)
    return error ? (
      <p className="error-note">{error}</p>
    ) : (
      <p className="text-muted-foreground">Đang tải sơ đồ…</p>
    );

  const seated = new Set(Object.values(plan.seats));
  const unseated = data.students.filter((s) => !seated.has(s.id));
  const absent = data.students.filter((s) => {
    const k = absence(s.id);
    return k === "co_phep" || k === "khong_phep";
  }).length;
  const rows = [...Array(plan.rows).keys()];
  const groups = [...Array(plan.groups).keys()];
  if (fromDesk) {
    // seen from the teacher's desk: the front row nearest, the first tổ on the other side
    rows.reverse();
    groups.reverse();
  }
  const places = [...Array(plan.perDesk).keys()];
  if (fromDesk) places.reverse();
  const board = (
    <p className="mx-auto w-3/5 rounded-md bg-emerald-800 py-1 text-center text-xs font-semibold text-white">
      BẢNG – BÀN GIÁO VIÊN
    </p>
  );

  function tap(key: string) {
    const id = plan!.seats[key];
    if (!moving) {
      if (id) setPicked(id);
      return;
    }
    if (from === null) {
      if (id) setFrom(key);
      return;
    }
    if (from !== key) void keep(swapSeats(plan!, from, key));
    setFrom(null);
  }
  function print() {
    const ok = printTable(
      `Sơ đồ chỗ ngồi lớp ${name}`,
      `Bảng ở phía trên · ${data!.students.length} học sinh`,
      ["Bàn", ...[...Array(plan!.groups).keys()].map((g) => `Tổ ${g + 1}`)],
      [...Array(plan!.rows).keys()].map((r) => [
        r + 1,
        ...[...Array(plan!.groups).keys()].map((g) =>
          [...Array(plan!.perDesk).keys()]
            .map((p) => byId.get(plan!.seats[seatKey(g, r, p)] ?? "")?.fullName ?? "–")
            .join("  |  "),
        ),
      ]),
    );
    if (!ok) setError("Trình duyệt chặn cửa sổ in. Hãy cho phép mở cửa sổ mới.");
  }
  const student = picked ? byId.get(picked) : undefined;

  return (
    <div className="grid gap-3">
      <section className="site-card grid gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setSharing(true)}>
            <Shuffle /> Chia chỗ
          </Button>
          <Button
            variant={moving ? "default" : "outline"}
            aria-pressed={moving}
            onClick={() => {
              setMoving((v) => !v);
              setFrom(null);
            }}
          >
            <ArrowLeftRight /> {moving ? "Xong đổi chỗ" : "Đổi chỗ"}
          </Button>
          <Button variant="outline" onClick={() => setFromDesk((v) => !v)}>
            <FlipVertical2 /> {fromDesk ? "Nhìn từ cuối lớp" : "Nhìn từ bàn giáo viên"}
          </Button>
          <Button variant="outline" onClick={print}>
            <Printer /> In
          </Button>
          {data.subjects.length > 1 && (
            <select
              className="entry-select !w-auto"
              aria-label="Môn ghi điểm cộng, trừ"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            >
              {data.subjects.map((s) => (
                <option key={s.subject}>{s.subject}</option>
              ))}
            </select>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <b>
            {weekdayName(day)}, {displayDay(day)}
          </b>
          {data.twoSessions &&
            sessionsFor(true).map((s) => (
              <Button
                key={s}
                size="sm"
                variant={s === session ? "secondary" : "ghost"}
                onClick={() => setSession(s)}
              >
                {SESSION_LABEL[s]}
              </Button>
            ))}
          <span>
            Có mặt <b>{data.students.length - absent}</b>/{data.students.length}
          </span>
          {data.taken.includes(session) ? (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> Đã điểm danh
            </span>
          ) : (
            <Button size="sm" variant="outline" onClick={() => void setAbsence(null, null)}>
              Cả lớp có mặt
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {moving
            ? from
              ? "Bấm chỗ muốn chuyển tới. Hai em sẽ đổi chỗ cho nhau."
              : "Bấm em cần chuyển."
            : `Bấm vào một em để điểm danh${book ? `, cộng hoặc trừ điểm môn ${book.subject}` : ""}.`}
        </p>
      </section>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {notice && <p className="text-sm text-emerald-700">{notice}</p>}

      {seated.size === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          Lớp chưa có sơ đồ. Bấm “Chia chỗ” để xếp {data.students.length} em vào chỗ.
        </p>
      ) : (
        <section className="site-card overflow-x-auto p-3">
          <div className="grid min-w-[640px] gap-3">
            {!fromDesk && board}
            <div
              className="grid gap-x-4 gap-y-2"
              style={{ gridTemplateColumns: `repeat(${plan.groups}, minmax(0, 1fr))` }}
            >
              {groups.map((g) => (
                <p key={g} className="text-center text-xs font-semibold text-muted-foreground">
                  Tổ {g + 1}
                </p>
              ))}
              {rows.flatMap((r) =>
                groups.map((g) => (
                  <div
                    key={`${g}-${r}`}
                    className="grid gap-1 rounded-lg bg-muted/60 p-1"
                    style={{ gridTemplateColumns: `repeat(${plan.perDesk}, minmax(0, 1fr))` }}
                  >
                    {places.map((p) => {
                      const key = seatKey(g, r, p);
                      const s = byId.get(plan.seats[key] ?? "");
                      if (!s)
                        return (
                          <button
                            key={key}
                            type="button"
                            aria-label={`Chỗ trống, ${seatLabel(key)}`}
                            disabled={!moving || from === null}
                            onClick={() => tap(key)}
                            className={`h-16 rounded-md border border-dashed ${moving && from ? "border-primary" : ""}`}
                          />
                        );
                      const k = absence(s.id);
                      const plus = sumOf(s.id, true);
                      const minus = sumOf(s.id, false);
                      return (
                        <button
                          key={key}
                          type="button"
                          title={s.fullName}
                          aria-label={`${s.fullName}, ${seatLabel(key)}${k ? `, ${KIND_LABEL[k]}` : ""}`}
                          onClick={() => tap(key)}
                          className={`relative flex h-16 flex-col items-center justify-center rounded-md border-2 bg-card px-0.5 text-center text-[13px] font-medium leading-tight hover:bg-blue-50 ${
                            from === key
                              ? "border-primary ring-2 ring-primary"
                              : s.gender === "nu"
                                ? "border-pink-300"
                                : s.gender === "nam"
                                  ? "border-sky-300"
                                  : "border-border"
                          } ${k === "co_phep" || k === "khong_phep" ? "opacity-60" : ""}`}
                        >
                          {shortName(s.fullName)}
                          {k && (
                            <span
                              className={`absolute left-0.5 top-0.5 grid size-4 place-items-center rounded text-[10px] font-bold ${KIND_STYLE[k]}`}
                            >
                              {KIND_SHORT[k]}
                            </span>
                          )}
                          {(plus > 0 || minus < 0) && (
                            <span className="text-[11px] font-bold">
                              {plus > 0 && (
                                <span className="text-emerald-700">+{formatNumber(plus)} </span>
                              )}
                              {minus < 0 && (
                                <span className="text-red-700">−{formatNumber(-minus)}</span>
                              )}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )),
              )}
            </div>
            {fromDesk && board}
          </div>
        </section>
      )}
      {seated.size > 0 && unseated.length > 0 && (
        <section className="site-card p-3 text-sm">
          <p className="mb-2 font-semibold">
            Chưa có chỗ ({unseated.length} em), bấm để xếp vào chỗ trống
          </p>
          <div className="flex flex-wrap gap-1">
            {unseated.map((s) => (
              <Button
                key={s.id}
                size="sm"
                variant="outline"
                onClick={() => void keep(seatAt(plan, s.id))}
              >
                {s.fullName}
              </Button>
            ))}
          </div>
        </section>
      )}

      {student && (
        <Dialog open onOpenChange={(o) => !o && setPicked(null)}>
          <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
            <DialogTitle>{student.fullName}</DialogTitle>
            <DialogDescription>
              {SESSION_LABEL[session]}, {displayDay(day)}
            </DialogDescription>
            <div>
              <p className="mb-1 text-sm font-semibold">Điểm danh</p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant={absence(student.id) ? "outline" : "default"}
                  onClick={() => void setAbsence(student.id, null)}
                >
                  Có mặt
                </Button>
                {KINDS.map((k) => (
                  <Button
                    key={k}
                    variant="outline"
                    aria-pressed={absence(student.id) === k}
                    className={absence(student.id) === k ? KIND_STYLE[k] : ""}
                    onClick={() => void setAbsence(student.id, k)}
                  >
                    {KIND_LABEL[k]}
                  </Button>
                ))}
              </div>
            </div>
            {book ? (
              <>
                {[true, false].map((good) => (
                  <div key={String(good)}>
                    <p
                      className={`mb-1 text-sm font-semibold ${good ? "text-emerald-700" : "text-red-700"}`}
                    >
                      {good ? "Cộng điểm" : "Trừ điểm"} môn {book.subject}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {book.items
                        .filter((i) => !i.off && (good ? i.points > 0 : i.points < 0))
                        .map((i) => (
                          <Button
                            key={i.kind}
                            size="sm"
                            variant="outline"
                            className={
                              good
                                ? "border-emerald-300 text-emerald-800"
                                : "border-red-300 text-red-800"
                            }
                            onClick={() => add(student.id, i.kind)}
                          >
                            {i.label} {i.points > 0 ? "+" : "−"}
                            {formatNumber(Math.abs(i.points))}
                          </Button>
                        ))}
                    </div>
                  </div>
                ))}
                {book.events.some((e) => e.studentId === student.id) && (
                  <div className="rounded-lg border p-2 text-sm">
                    <p className="font-semibold">Đã ghi hôm nay</p>
                    <ul>
                      {book.events
                        .filter((e) => e.studentId === student.id)
                        .map((e) => (
                          <li key={e.id} className="flex items-center gap-2">
                            <span className="flex-1">{labelOf(e.kind, book.items)}</span>
                            <Button size="sm" variant="ghost" onClick={() => takeBack(e)}>
                              <Undo2 /> Bỏ
                            </Button>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Muốn cộng, trừ điểm tại đây thì lớp cần có Sổ điểm của học kỳ này.
              </p>
            )}
            {error && <p className="error-note">{error}</p>}
          </DialogContent>
        </Dialog>
      )}
      {sharing && (
        <ShareDialog
          classId={classId}
          data={data}
          plan={plan}
          onClose={() => setSharing(false)}
          onGenders={(list) =>
            setData((d) =>
              d
                ? {
                    ...d,
                    students: d.students.map((s) => ({ ...s, gender: list.get(s.id) ?? s.gender })),
                  }
                : d,
            )
          }
          onPlan={async (next, toProfiles) => {
            if (await keep(next, toProfiles)) {
              setSharing(false);
              setNotice("Đã chia chỗ và lưu sơ đồ. Muốn khác nữa thì bấm Chia chỗ lần nữa.");
            }
          }}
        />
      )}
    </div>
  );
}

function ShareDialog({
  classId,
  data,
  plan,
  onClose,
  onGenders,
  onPlan,
}: {
  classId: string;
  data: SeatingData;
  plan: SeatPlan;
  onClose: () => void;
  onGenders: (list: Map<string, Gender>) => void;
  onPlan: (plan: SeatPlan, toProfiles: boolean) => Promise<void>;
}) {
  const saveSex = useServerFn(saveGenders);
  const [groups, setGroups] = useState(plan.groups);
  const [rows, setRows] = useState(plan.rows);
  const [perDesk, setPerDesk] = useState(plan.perDesk);
  const [way, setWay] = useState<"any" | "mix">("any");
  const [own, setOwn] = useState<GroupCount[] | null>(null);
  const [front, setFront] = useState<Set<string>>(new Set(plan.front));
  const [find, setFind] = useState("");
  const [toProfiles, setToProfiles] = useState(false);
  const [genders, setGenders] = useState<Map<string, Gender>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const students = useMemo(
    () => data.students.map((s) => ({ ...s, gender: genders.get(s.id) ?? s.gender })),
    [data.students, genders],
  );
  const missing = data.students.filter((s) => !s.gender);
  const counts = way === "mix" ? (own ?? evenCounts(students, groups)) : null;
  const problem =
    planProblem({ groups, rows, perDesk }, students, counts) ??
    (way === "mix" && students.some((s) => !s.gender)
      ? "Hãy chọn nam hoặc nữ cho đủ các em ở danh sách bên dưới."
      : null);
  const tooMany = front.size > groups * perDesk;

  async function go() {
    setBusy(true);
    setError("");
    try {
      if (genders.size) {
        await saveSex({
          data: { classId, list: [...genders].map(([id, gender]) => ({ id, gender })) },
        });
        onGenders(genders);
      }
      await onPlan(
        arrange({ groups, rows, perDesk }, students, { counts, front: [...front] }),
        toProfiles,
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const number = (
    label: string,
    value: number,
    set: (n: number) => void,
    min: number,
    max: number,
  ) => (
    <label className="grid gap-1 text-sm">
      {label}
      <Input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          set(Math.max(min, Math.min(max, Math.round(Number(e.target.value)) || min)));
          setOwn(null);
        }}
      />
    </label>
  );
  const q = find.trim().toLowerCase();
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogTitle>Chia chỗ ngồi</DialogTitle>
        <DialogDescription>
          {data.students.length} học sinh
          {data.saved ? ". Sơ đồ đang dùng sẽ được thay bằng sơ đồ mới." : "."}
        </DialogDescription>
        <div className="grid grid-cols-3 gap-2">
          {number("Số tổ (dãy bàn)", groups, setGroups, 1, 8)}
          {number("Số bàn mỗi tổ", rows, setRows, 1, 12)}
          {number("Số em mỗi bàn", perDesk, setPerDesk, 1, 4)}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant={way === "any" ? "default" : "outline"} onClick={() => setWay("any")}>
            Ngẫu nhiên
          </Button>
          <Button variant={way === "mix" ? "default" : "outline"} onClick={() => setWay("mix")}>
            Theo số nam, nữ mỗi tổ
          </Button>
        </div>
        {way === "mix" && counts && (
          <div className="grid gap-2 rounded-lg border p-3 text-sm">
            <p>
              Lớp có {students.filter((s) => s.gender === "nam").length} nam,{" "}
              {students.filter((s) => s.gender === "nu").length} nữ. Đã chia đều sẵn, sửa số nếu
              muốn khác.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {counts.map((c, g) => (
                <fieldset key={g} className="rounded-md border p-2">
                  <legend className="px-1 font-semibold">Tổ {g + 1}</legend>
                  {(["nam", "nu"] as const).map((k) => (
                    <label key={k} className="flex items-center gap-1">
                      <span className="w-9">{k === "nam" ? "Nam" : "Nữ"}</span>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        className="h-8"
                        aria-label={`Số ${k === "nam" ? "nam" : "nữ"} tổ ${g + 1}`}
                        value={c[k]}
                        onChange={(e) =>
                          setOwn(
                            counts.map((x, i) =>
                              i === g
                                ? {
                                    ...x,
                                    [k]: Math.max(0, Math.round(Number(e.target.value)) || 0),
                                  }
                                : x,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            {missing.length > 0 && (
              <div className="grid gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="flex-1">
                    {missing.filter((s) => !genders.has(s.id)).length} em chưa có giới tính
                  </b>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setGenders((m) => {
                        const next = new Map(m);
                        for (const s of missing) {
                          const g = guessGender(s.fullName);
                          if (g && !next.has(s.id)) next.set(s.id, g);
                        }
                        return next;
                      })
                    }
                  >
                    Điền theo chữ lót Văn, Thị
                  </Button>
                </div>
                <ul className="max-h-52 overflow-y-auto rounded-md border">
                  {missing.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center gap-1 border-b px-2 py-1 last:border-0"
                    >
                      <span className="flex-1">{s.fullName}</span>
                      {(["nam", "nu"] as const).map((g) => (
                        <Button
                          key={g}
                          size="sm"
                          className="h-7"
                          variant={genders.get(s.id) === g ? "default" : "outline"}
                          aria-pressed={genders.get(s.id) === g}
                          onClick={() => {
                            setGenders((m) => new Map(m).set(s.id, g));
                            setOwn(null);
                          }}
                        >
                          {g === "nam" ? "Nam" : "Nữ"}
                        </Button>
                      ))}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  Chỉ cần chọn một lần, web lưu vào hồ sơ học sinh.
                </p>
              </div>
            )}
          </div>
        )}
        <div className="grid gap-2 rounded-lg border p-3 text-sm">
          <p className="font-semibold">Ngồi bàn đầu{front.size ? ` (${front.size} em)` : ""}</p>
          <Input
            placeholder="Tìm tên, bấm để chọn em ngồi bàn đầu"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
          <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto">
            {data.students
              .filter((s) => front.has(s.id) || !q || s.fullName.toLowerCase().includes(q))
              .map((s) => (
                <Button
                  key={s.id}
                  size="sm"
                  className="h-7"
                  variant={front.has(s.id) ? "default" : "outline"}
                  aria-pressed={front.has(s.id)}
                  onClick={() =>
                    setFront((f) => {
                      const next = new Set(f);
                      if (!next.delete(s.id)) next.add(s.id);
                      return next;
                    })
                  }
                >
                  {s.fullName}
                </Button>
              ))}
          </div>
          {tooMany && (
            <p className="text-amber-800">
              Bàn đầu chỉ có {groups * perDesk} chỗ, các em còn lại sẽ ngồi bàn thứ hai.
            </p>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={toProfiles}
            onChange={(e) => setToProfiles(e.target.checked)}
          />
          Ghi luôn Tổ và Chỗ ngồi vào hồ sơ học sinh
        </label>
        {problem && <p className="text-sm text-destructive">{problem}</p>}
        {error && <p className="error-note">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button disabled={busy || !!problem} onClick={() => void go()}>
            <Shuffle /> {busy ? "Đang lưu…" : "Chia chỗ"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
