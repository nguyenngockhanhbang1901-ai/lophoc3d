// "Quản lý thiết bị": the teacher's view of device login control for online-exam accounts —
// device list (filter by class, name, status), unlock / revoke / approve (one or many),
// login history and the settings (on/off, lock duration, approval, per class).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Ban,
  Check,
  History,
  Info,
  LockOpen,
  Monitor,
  RefreshCw,
  Save,
  Smartphone,
  Tablet,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  approveDevice,
  deviceLogs,
  listDevices,
  readDeviceSettings,
  releaseDevices,
  saveDeviceSettings,
  unblockDevice,
  type DeviceLogRow,
  type DeviceRow,
  type DeviceSettingsView,
} from "@/lib/exam/devices.functions";
import {
  BINDING_STATE_LABEL,
  DEVICE_EVENT_LABEL,
  DEVICE_REASON_LABEL,
  DEVICE_TYPE_LABEL,
  LOCK_HOUR_CHOICES,
  MAX_LOCK_HOURS,
  MIN_LOCK_HOURS,
  bindingState,
  type DeviceSettings,
  type DeviceType,
} from "@/lib/exam/device";
import { stripMarks } from "@/lib/exam/accounts";

/** Any part of the name, without marks or capitals ("ngoc" finds Ngọc). */
function matchesName(name: string, query: string): boolean {
  const q = stripMarks(query).toLowerCase().replace(/\s+/g, " ").trim();
  return !q || stripMarks(name).toLowerCase().replace(/\s+/g, " ").includes(q);
}

type State = keyof typeof BINDING_STATE_LABEL;

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

const STATE_TONE: Record<State, string> = {
  locked: "bg-amber-100 text-amber-900",
  unlocked: "bg-emerald-100 text-emerald-900",
  pending: "bg-sky-100 text-sky-900",
  blocked: "bg-red-100 text-red-900",
  released: "bg-muted text-muted-foreground",
};

function TypeIcon({ type }: { type: DeviceType }) {
  const Icon = type === "phone" ? Smartphone : type === "tablet" ? Tablet : Monitor;
  return <Icon className="inline size-4 text-muted-foreground" aria-hidden />;
}

export function TeacherDevices() {
  return (
    <Tabs defaultValue="list" className="space-y-4">
      <TabsList>
        <TabsTrigger value="list">Danh sách thiết bị</TabsTrigger>
        <TabsTrigger value="settings">Cấu hình</TabsTrigger>
        <TabsTrigger value="log">Lịch sử đăng nhập</TabsTrigger>
      </TabsList>
      <TabsContent value="list">
        <DeviceList />
      </TabsContent>
      <TabsContent value="settings">
        <SettingsPanel />
      </TabsContent>
      <TabsContent value="log">
        <LogPanel studentId={null} />
      </TabsContent>
    </Tabs>
  );
}

function DeviceList() {
  const load = useServerFn(listDevices);
  const release = useServerFn(releaseDevices);
  const approve = useServerFn(approveDevice);
  const unblock = useServerFn(unblockDevice);
  const [rows, setRows] = useState<DeviceRow[] | null>(null);
  const [classId, setClassId] = useState("");
  const [query, setQuery] = useState("");
  const [state, setState] = useState<State | "">("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<DeviceRow | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const refresh = useCallback(async () => {
    try {
      setRows(await load());
      setNow(Date.now());
      setError("");
    } catch (e) {
      setRows([]);
      setError(message(e));
    }
  }, [load]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  const classes = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows ?? []) m.set(r.classId, r.className);
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "vi", { numeric: true }));
  }, [rows]);

  const visible = useMemo(
    () =>
      (rows ?? []).filter(
        (r) =>
          (!classId || r.classId === classId) &&
          (!query || matchesName(r.fullName, query) || (r.studentCode ?? "").includes(query)) &&
          (!state || bindingState(r.status, r.lockedUntil, r.deviceBlocked, now) === state),
      ),
    [rows, classId, query, state, now],
  );
  const picked = visible.filter((r) => selected.has(r.bindingId));

  async function act(label: string, run: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await run();
      setNotice(label);
      setSelected(new Set());
      setDetail(null);
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  function unlock(list: DeviceRow[]) {
    const ids = list.filter((r) => r.status === "active").map((r) => r.bindingId);
    if (!ids.length) return;
    if (
      !window.confirm(
        `Mở khóa ${ids.length} tài khoản? Học sinh bị đăng xuất ngay và có thể đăng nhập lại trên bất kỳ thiết bị nào.`,
      )
    )
      return;
    void act(`Đã mở khóa ${ids.length} tài khoản.`, () =>
      release({ data: { bindingIds: ids, action: "unlock" } }),
    );
  }

  function revoke(r: DeviceRow) {
    if (
      !window.confirm(
        `Thu hồi thiết bị "${r.deviceLabel}" của ${r.fullName}? Học sinh bị đăng xuất ngay; thiết bị này không đăng nhập được tài khoản nào cho đến khi thầy/cô bỏ chặn.`,
      )
    )
      return;
    void act("Đã thu hồi thiết bị.", () =>
      release({ data: { bindingIds: [r.bindingId], action: "revoke" } }),
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs text-muted-foreground">
          Lớp
          <select
            className="entry-select"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
          >
            <option value="">Tất cả lớp</option>
            {classes.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Trạng thái
          <select
            className="entry-select"
            value={state}
            onChange={(e) => setState(e.target.value as State | "")}
          >
            <option value="">Tất cả</option>
            {(["locked", "unlocked", "pending", "blocked"] as const).map((s) => (
              <option key={s} value={s}>
                {BINDING_STATE_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <Input
          className="w-56"
          placeholder="Tìm tên hoặc mã học sinh"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={busy}>
          <RefreshCw /> Tải lại
        </Button>
        {picked.length ? (
          <Button size="sm" onClick={() => unlock(picked)} disabled={busy}>
            <LockOpen /> Mở khóa {picked.length} tài khoản đã chọn
          </Button>
        ) : null}
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {notice ? <p className="text-sm text-emerald-700">{notice}</p> : null}
      {rows === null ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : !visible.length ? (
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          {rows.length
            ? "Không có thiết bị nào khớp bộ lọc."
            : "Chưa có thiết bị nào được liên kết. Bật kiểm soát ở thẻ Cấu hình; thiết bị được liên kết khi học sinh đăng nhập."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="p-2">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả"
                    checked={picked.length > 0 && picked.length === visible.length}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked ? new Set(visible.map((r) => r.bindingId)) : new Set(),
                      )
                    }
                  />
                </th>
                <th className="p-2">Học sinh</th>
                <th className="p-2">Mã HS</th>
                <th className="p-2">Lớp</th>
                <th className="p-2">Thiết bị</th>
                <th className="p-2">Loại</th>
                <th className="p-2">Trình duyệt</th>
                <th className="p-2">Ngày liên kết</th>
                <th className="p-2">Hết khóa</th>
                <th className="p-2">Trạng thái</th>
                <th className="p-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const s = bindingState(r.status, r.lockedUntil, r.deviceBlocked, now);
                return (
                  <tr key={r.bindingId} className="border-b last:border-0">
                    <td className="p-2">
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${r.fullName}`}
                        checked={selected.has(r.bindingId)}
                        onChange={(e) => {
                          const next = new Set(selected);
                          if (e.target.checked) next.add(r.bindingId);
                          else next.delete(r.bindingId);
                          setSelected(next);
                        }}
                      />
                    </td>
                    <td className="p-2 font-medium">
                      <button
                        type="button"
                        className="text-left hover:underline"
                        onClick={() => setDetail(r)}
                      >
                        {r.fullName}
                      </button>
                    </td>
                    <td className="p-2">{r.studentCode ?? ""}</td>
                    <td className="p-2">{r.className}</td>
                    <td className="p-2">{r.deviceLabel}</td>
                    <td className="p-2 whitespace-nowrap">
                      <TypeIcon type={r.deviceType} /> {DEVICE_TYPE_LABEL[r.deviceType]}
                    </td>
                    <td className="p-2">{r.browser}</td>
                    <td className="p-2 whitespace-nowrap">{when(r.boundAt)}</td>
                    <td className="p-2 whitespace-nowrap">
                      {r.status === "active" ? when(r.lockedUntil) : ""}
                    </td>
                    <td className="p-2">
                      <span className={`rounded px-2 py-0.5 text-xs ${STATE_TONE[s]}`}>
                        {BINDING_STATE_LABEL[s]}
                      </span>
                    </td>
                    <td className="p-2">
                      <div className="flex justify-end gap-1">
                        {r.status === "pending" ? (
                          <>
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void act(`Đã xác nhận thiết bị cho ${r.fullName}.`, () =>
                                  approve({ data: { bindingId: r.bindingId } }),
                                )
                              }
                            >
                              <Check /> Xác nhận
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() =>
                                void act("Đã hủy yêu cầu.", () =>
                                  release({
                                    data: { bindingIds: [r.bindingId], action: "cancel" },
                                  }),
                                )
                              }
                            >
                              Hủy
                            </Button>
                          </>
                        ) : r.status === "active" ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => unlock([r])}
                            >
                              <LockOpen /> Mở khóa
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive"
                              disabled={busy}
                              onClick={() => revoke(r)}
                              title="Thu hồi thiết bị"
                            >
                              <Ban />
                            </Button>
                          </>
                        ) : r.deviceBlocked ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void act("Đã bỏ chặn thiết bị.", () =>
                                unblock({ data: { deviceId: r.deviceId, studentId: r.studentId } }),
                              )
                            }
                          >
                            <Undo2 /> Bỏ chặn
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={detail !== null} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-2xl">
          {detail ? (
            <>
              <DialogTitle>{detail.fullName}</DialogTitle>
              <DialogDescription>
                {detail.className} · {detail.username}
              </DialogDescription>
              <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Thiết bị</dt>
                <dd>{detail.deviceLabel}</dd>
                <dt className="text-muted-foreground">Loại / trình duyệt</dt>
                <dd>
                  {DEVICE_TYPE_LABEL[detail.deviceType]} · {detail.browser}
                </dd>
                <dt className="text-muted-foreground">Ngày liên kết</dt>
                <dd>{when(detail.boundAt)}</dd>
                <dt className="text-muted-foreground">Hết khóa</dt>
                <dd>{detail.status === "active" ? when(detail.lockedUntil) : "—"}</dd>
                <dt className="text-muted-foreground">Dùng gần nhất</dt>
                <dd>{when(detail.lastSeenAt)}</dd>
                <dt className="text-muted-foreground">User agent</dt>
                <dd className="break-all text-xs text-muted-foreground">{detail.userAgent}</dd>
              </dl>
              <h3 className="mt-3 flex items-center gap-1 text-sm font-semibold">
                <History className="size-4" /> Lịch sử đăng nhập
              </h3>
              <div className="max-h-72 overflow-y-auto">
                <LogPanel studentId={detail.studentId} compact />
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SettingsPanel() {
  const load = useServerFn(readDeviceSettings);
  const save = useServerFn(saveDeviceSettings);
  const [view, setView] = useState<DeviceSettingsView | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    try {
      setView(await load());
    } catch (e) {
      setError(message(e));
    }
  }, [load]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function store(classId: string | null, value: DeviceSettings, inherit = false) {
    setError("");
    setNotice("");
    try {
      const r = await save({ data: { classId, inherit, ...value } });
      setNotice(
        r.signedOut
          ? `Đã lưu. ${r.signedOut} phiên đăng nhập cũ bị đăng xuất để học sinh qua bước kiểm tra thiết bị.`
          : "Đã lưu cấu hình.",
      );
      await refresh();
    } catch (e) {
      setError(message(e));
    }
  }

  if (!view) return error ? <p className="text-sm text-destructive">{error}</p> : <p>Đang tải…</p>;
  return (
    <div className="space-y-4">
      <div className="flex gap-2 rounded-lg border bg-sky-50 p-3 text-sm text-sky-950">
        <Info className="mt-0.5 size-4 shrink-0" />
        <p>
          Chỉ áp dụng cho tài khoản thi online của học sinh. Mỗi tài khoản chỉ dùng được một thiết
          bị, mỗi thiết bị chỉ dùng được một tài khoản trong thời gian khóa (tính từ lúc liên kết;
          đăng xuất không làm mất khóa). "Thiết bị" là <b>một trình duyệt trên một máy</b>: đổi
          trình duyệt, dùng tab ẩn danh hoặc xóa dữ liệu trình duyệt được tính là thiết bị mới. Hãy
          dặn học sinh dùng một trình duyệt cố định.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {notice ? <p className="text-sm text-emerald-700">{notice}</p> : null}
      <section className="rounded-lg border bg-card p-4">
        <h3 className="mb-3 font-semibold">Cấu hình chung (mọi lớp không có cấu hình riêng)</h3>
        <SettingsForm value={view.general} onSave={(v) => void store(null, v)} />
      </section>
      <section className="rounded-lg border bg-card p-4">
        <h3 className="mb-3 font-semibold">Cấu hình riêng theo lớp</h3>
        <div className="space-y-3">
          {view.classes.map((c) => (
            <div key={c.classId} className="rounded-md border p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{c.name}</span>
                <span className="text-xs text-muted-foreground">
                  {c.own ? "Đang dùng cấu hình riêng" : "Theo cấu hình chung"} ·{" "}
                  {c.effective.enabled ? `Bật, khóa ${c.effective.lockHours} giờ` : "Tắt"}
                </span>
              </div>
              {c.own ? (
                <div className="space-y-2">
                  <SettingsForm value={c.own} onSave={(v) => void store(c.classId, v)} />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void store(c.classId, c.own!, true)}
                  >
                    Dùng lại cấu hình chung
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void store(c.classId, c.effective)}
                >
                  Tạo cấu hình riêng cho lớp này
                </Button>
              )}
            </div>
          ))}
          {!view.classes.length ? (
            <p className="text-sm text-muted-foreground">Chưa có lớp thi online nào.</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function SettingsForm({
  value,
  onSave,
}: {
  value: DeviceSettings;
  onSave: (v: DeviceSettings) => void;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const custom = !(LOCK_HOUR_CHOICES as readonly number[]).includes(v.lockHours);
  return (
    <div className="flex flex-wrap items-end gap-4 text-sm">
      <label className="flex items-center gap-2">
        <Switch checked={v.enabled} onCheckedChange={(enabled) => setV({ ...v, enabled })} />
        Bật kiểm soát thiết bị
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">
        Thời gian khóa
        <select
          className="entry-select"
          value={custom ? "custom" : String(v.lockHours)}
          onChange={(e) =>
            setV({
              ...v,
              lockHours: e.target.value === "custom" ? 36 : Number(e.target.value),
            })
          }
        >
          {LOCK_HOUR_CHOICES.map((h) => (
            <option key={h} value={h}>
              {h} giờ
            </option>
          ))}
          <option value="custom">Tùy chỉnh…</option>
        </select>
      </label>
      {custom ? (
        <label className="grid gap-1 text-xs text-muted-foreground">
          Số giờ ({MIN_LOCK_HOURS}–{MAX_LOCK_HOURS})
          <Input
            type="number"
            className="w-24"
            min={MIN_LOCK_HOURS}
            max={MAX_LOCK_HOURS}
            value={v.lockHours}
            onChange={(e) =>
              setV({
                ...v,
                lockHours: Math.min(
                  MAX_LOCK_HOURS,
                  Math.max(MIN_LOCK_HOURS, Math.round(Number(e.target.value) || 1)),
                ),
              })
            }
          />
        </label>
      ) : null}
      <label className="flex items-center gap-2">
        <Switch
          checked={v.requireApproval}
          onCheckedChange={(requireApproval) => setV({ ...v, requireApproval })}
        />
        Thiết bị mới phải được giáo viên xác nhận
      </label>
      <Button size="sm" onClick={() => onSave(v)}>
        <Save /> Lưu
      </Button>
    </div>
  );
}

function LogPanel({ studentId, compact = false }: { studentId: string | null; compact?: boolean }) {
  const load = useServerFn(deviceLogs);
  const [rows, setRows] = useState<DeviceLogRow[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    load({ data: { studentId } })
      .then((r) => alive && setRows(r))
      .catch((e: unknown) => alive && setError(message(e)));
    return () => {
      alive = false;
    };
  }, [load, studentId]);
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!rows) return <p className="text-sm text-muted-foreground">Đang tải…</p>;
  if (!rows.length) return <p className="text-sm text-muted-foreground">Chưa có sự kiện nào.</p>;
  return (
    <div className={compact ? "" : "overflow-x-auto rounded-lg border bg-card"}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="p-2">Thời điểm</th>
            {compact ? null : <th className="p-2">Học sinh</th>}
            {compact ? null : <th className="p-2">Lớp</th>}
            <th className="p-2">Sự kiện</th>
            <th className="p-2">Thiết bị</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0">
              <td className="p-2 whitespace-nowrap">{when(r.at)}</td>
              {compact ? null : <td className="p-2">{r.fullName}</td>}
              {compact ? null : <td className="p-2">{r.className}</td>}
              <td className={`p-2 ${r.event === "refused" ? "text-destructive" : ""}`}>
                {DEVICE_EVENT_LABEL[r.event] ?? r.event}
                {r.reason ? ` (${DEVICE_REASON_LABEL[r.reason] ?? r.reason})` : ""}
              </td>
              <td className="p-2">{r.deviceLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
