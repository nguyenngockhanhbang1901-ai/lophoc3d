// Thu thập thông tin: the teacher picks what every student fills in on their own account; the page
// puts it together as a list by name, says who has nothing or lacks something, and makes the files.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowUp,
  BellRing,
  Contact,
  Copy,
  Download,
  Images,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { displayDate } from "@/lib/exam/roster";
import {
  copyInfoToProfiles,
  getInfo,
  getInfoPhoto,
  remindInfo,
  saveInfoFor,
  saveInfoForm,
  type CareStudent,
} from "@/lib/homeroom/care.functions";
import {
  canWrite,
  COMMON,
  KINDS,
  newForm,
  noteOf,
  reminder,
  shown,
  stateOf,
  type Field,
  type FieldKind,
  type InfoAnswer,
  type InfoForm,
  type InfoState,
} from "@/lib/homeroom/info";
import { displayDay, vnToday } from "@/lib/homeroom/periods";
import { byGivenName, isActive } from "@/lib/homeroom/profiles";
import { errorText, type HomeroomContext } from "./HomeroomFrame";
import { InfoFields } from "./InfoFields";
import { fileSafe } from "./sheets";

type Data = Awaited<ReturnType<typeof getInfo>>;
interface Row {
  s: CareStudent;
  no: number;
  a: InfoAnswer | null;
  state: InfoState;
  note: string;
}

export function InfoPage({ cls }: HomeroomContext) {
  return <Collected key={cls.id} classId={cls.id} className={cls.name} />;
}

function Collected({ classId, className }: { classId: string; className: string }) {
  const load = useServerFn(getInfo);
  const saveForm = useServerFn(saveInfoForm);
  const saveFor = useServerFn(saveInfoFor);
  const photoOf = useServerFn(getInfoPhoto);
  const remind = useServerFn(remindInfo);
  const toProfiles = useServerFn(copyInfoToProfiles);
  const [data, setData] = useState<Data | null>(null);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "left">("all");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const fetchAll = useCallback(async () => {
    try {
      setData(await load({ data: { classId } }));
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [load, classId]);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const form = data?.form ?? null;
  const rows: Row[] = useMemo(
    () =>
      data?.form
        ? data.students
            .filter((s) => isActive(s.status))
            .sort(byGivenName)
            .map((s, i) => {
              const a = data.answers[s.id] ?? null;
              return {
                s,
                no: i + 1,
                a,
                state: stateOf(data.form!, a),
                note: noteOf(data.form!, a),
              };
            })
        : [],
    [data],
  );
  const run = async (what: string, fn: () => Promise<string | void>) => {
    setBusy(what);
    setError("");
    setNote("");
    try {
      setNote((await fn()) || "");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };

  if (!data)
    return error ? (
      <p className="error-note">{error}</p>
    ) : (
      <p className="text-muted-foreground">Đang tải…</p>
    );
  const dialog = asking && (
    <FormDialog
      form={form}
      onClose={() => setAsking(false)}
      onSave={async (f) => {
        await saveForm({ data: { classId, form: f } });
        setData((d) => d && { ...d, form: f });
        setAsking(false);
        setNote(
          f.open
            ? "Đã lưu. Học sinh đăng nhập sẽ thấy mục Thông tin cá nhân."
            : "Đã lưu và đóng phiếu.",
        );
      }}
    />
  );
  if (!form)
    return (
      <div className="site-card mx-auto grid max-w-xl justify-items-center gap-3 p-8 text-center">
        <h1 className="site-section-title">Thu thập thông tin học sinh</h1>
        <p className="text-sm text-muted-foreground">
          Chọn những thông tin cần thu. Mỗi em đăng nhập tài khoản của mình để nhập và gửi ảnh, web
          tự tổng hợp thành danh sách.
        </p>
        <Button onClick={() => setAsking(true)}>
          <Plus />
          Chọn thông tin cần thu
        </Button>
        {dialog}
      </div>
    );

  const left = rows.filter((r) => r.state !== "done");
  const none = rows.filter((r) => r.state === "none").length;
  const list = filter === "left" ? left : rows;
  const opened = rows.find((r) => r.s.id === open);
  const columns = form.fields.filter((x) => x.kind !== "photo");
  const withPhoto = form.fields.some((x) => x.kind === "photo");
  const live = canWrite(form, vnToday());

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="site-title mr-auto text-2xl">Thông tin học sinh lớp {className}</h1>
        <Button variant="outline" onClick={() => setAsking(true)}>
          <Settings2 />
          Mục cần thu
        </Button>
        <Button
          disabled={!!busy}
          onClick={() => void run("excel", () => downloadInfo(className, form, rows))}
        >
          <Download />
          {busy === "excel" ? "Đang tạo…" : "Tải file tổng hợp"}
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {(
          [
            ["Đã nhập đủ", rows.length - left.length, "text-emerald-700"],
            ["Còn thiếu mục", left.length - none, "text-amber-700"],
            ["Chưa nhập", none, "text-red-700"],
          ] as const
        ).map(([label, n, tone]) => (
          <div key={label} className="site-card p-3">
            <div className="text-sm text-muted-foreground">{label}</div>
            <div className={`text-2xl font-bold ${tone}`}>{n}</div>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {live
          ? `Phiếu đang mở${form.until ? ` đến hết ${displayDay(form.until)}` : ""}. Học sinh sửa được tới khi đóng.`
          : "Phiếu đã đóng, học sinh không sửa được. Mở lại ở Mục cần thu."}
      </p>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {note && (
        <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
          {note}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={filter === "left" ? "default" : "outline"}
          aria-pressed={filter === "left"}
          onClick={() => setFilter(filter === "left" ? "all" : "left")}
        >
          Chỉ em chưa đủ ({left.length})
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!left.length || !!busy || !live}
          onClick={() =>
            void run("remind", async () => {
              const r = await remind({ data: { classId } });
              return `${r.asked} em chưa đủ thông tin, đã gửi thông báo tới điện thoại của ${r.reached} em. Em nào chưa bật thông báo sẽ thấy lời nhắc khi mở web.`;
            })
          }
        >
          <BellRing />
          Nhắc trên điện thoại
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!left.length}
          onClick={() =>
            void run("copy", async () => {
              await navigator.clipboard.writeText(
                reminder(left.map((r) => ({ name: r.s.fullName, note: r.note }))),
              );
              return "Đã chép danh sách, dán vào Zalo nhóm lớp để nhắc.";
            })
          }
        >
          <Copy />
          Chép danh sách nhắc
        </Button>
        {withPhoto && (
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy || !rows.some((r) => r.a?.photo)}
            onClick={() =>
              void run("photos", () =>
                downloadPhotos(
                  className,
                  rows,
                  async (id) => (await photoOf({ data: { classId, studentId: id } })).photo,
                ),
              )
            }
          >
            <Images />
            {busy === "photos" ? "Đang lấy ảnh…" : "Tải ảnh cỡ lớn"}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={!!busy || none === rows.length}
          title="Chỉ điền vào ô đang trống"
          onClick={() =>
            void run("profiles", async () => {
              const r = await toProfiles({ data: { classId } });
              return r.changed
                ? `Đã bổ sung vào hồ sơ của ${r.changed} em. Những ô thầy cô đã ghi thì giữ nguyên.`
                : "Hồ sơ đã có đủ, không có ô trống nào cần điền thêm.";
            })
          }
        >
          <Contact />
          Điền vào Hồ sơ học sinh
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void fetchAll()}>
          <RefreshCw />
          Cập nhật
        </Button>
      </div>

      <div className="site-card max-h-[75vh] overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left">
              <th className="sticky left-0 top-0 z-20 border-b bg-card px-2 py-2">Học sinh</th>
              <th className="sticky top-0 z-10 min-w-[170px] border-b bg-card px-2 py-2">
                Ghi chú
              </th>
              {columns.map((x) => (
                <th
                  key={x.id}
                  className="sticky top-0 z-10 whitespace-nowrap border-b bg-card px-2 py-2"
                >
                  {x.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.s.id} className="hover:bg-muted/40">
                <th className="sticky left-0 z-10 border-b bg-card px-2 py-1.5 text-left font-medium">
                  <button
                    type="button"
                    className="flex items-center gap-2 text-left hover:underline"
                    title="Xem hoặc nhập giúp"
                    onClick={() => setOpen(r.s.id)}
                  >
                    <span className="w-5 shrink-0 text-right text-xs text-muted-foreground">
                      {r.no}
                    </span>
                    {withPhoto && (
                      <span className="grid h-10 w-[30px] shrink-0 place-items-center overflow-hidden rounded border bg-muted">
                        {r.a?.photo ? (
                          <img src={r.a.photo} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <UserRound className="h-4 w-4 text-muted-foreground" />
                        )}
                      </span>
                    )}
                    <span className="max-w-[120px] sm:max-w-none sm:whitespace-nowrap">
                      {r.s.fullName}
                    </span>
                  </button>
                </th>
                <td
                  className={`border-b px-2 py-1.5 text-xs ${r.state === "none" ? "text-red-700" : r.state === "part" ? "text-amber-800" : "text-emerald-700"}`}
                >
                  {r.note || "Đủ"}
                </td>
                {columns.map((x) => (
                  <td key={x.id} className="max-w-[240px] border-b px-2 py-1.5">
                    {shown(x, r.a)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && (
          <p className="p-4 text-sm text-emerald-700">Cả lớp đã nhập đủ thông tin.</p>
        )}
      </div>

      {dialog}
      {opened && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogTitle>{opened.s.fullName}</DialogTitle>
            <DialogDescription>
              {[
                displayDate(opened.s.birthDate),
                opened.s.studentCode,
                opened.a?.at &&
                  `${opened.a.byTeacher ? "Giáo viên" : "Em"} nhập lần cuối ${new Date(opened.a.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" })}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </DialogDescription>
            <InfoFields
              key={opened.s.id}
              form={form}
              answer={opened.a}
              onSave={async (values, photo) => {
                const id = opened.s.id;
                const a = await saveFor({ data: { classId, studentId: id, values, photo } });
                setData((d) => d && { ...d, answers: { ...d.answers, [id]: a } });
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// ---------- what is asked for ----------
function FormDialog({
  form,
  onClose,
  onSave,
}: {
  form: InfoForm | null;
  onClose: () => void;
  onSave: (f: InfoForm) => Promise<void>;
}) {
  const [f, setF] = useState<InfoForm>(form ?? newForm());
  const [name, setName] = useState("");
  const [kind, setKind] = useState<FieldKind>("text");
  const [options, setOptions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (fields: Field[]) => setF((o) => ({ ...o, fields }));
  const change = (id: string, x: Partial<Field>) =>
    set(f.fields.map((y) => (y.id === id ? { ...y, ...x } : y)));
  const move = (i: number, by: number) => {
    const l = [...f.fields];
    const [x] = l.splice(i, 1);
    l.splice(i + by, 0, x!);
    set(l);
  };
  const more = COMMON.filter((c) => !f.fields.some((x) => x.id === c.field.id));
  const list = options
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const ready = !!name.trim() && (kind !== "choice" || list.length >= 2);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogTitle>Thông tin cần thu</DialogTitle>
        <DialogDescription>
          Họ tên và ngày sinh đã có trong danh sách lớp nên không cần hỏi lại.
        </DialogDescription>
        <div className="grid gap-4">
          <ul className="grid gap-1.5">
            {f.fields.map((x, i) => (
              <li
                key={x.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border px-2 py-1.5 text-sm"
              >
                <span className="min-w-[130px] flex-1 font-medium">
                  {x.label}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {x.kind === "choice" ? x.options.join(" / ") : KINDS[x.kind]}
                  </span>
                </span>
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={x.required}
                    onChange={(e) => change(x.id, { required: e.target.checked })}
                  />
                  Bắt buộc
                </label>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Đưa ${x.label} lên`}
                  disabled={!i}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Đưa ${x.label} xuống`}
                  disabled={i === f.fields.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Bỏ ${x.label}`}
                  onClick={() => set(f.fields.filter((y) => y.id !== x.id))}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
          {more.length > 0 && (
            <div>
              <p className="mb-1.5 text-sm font-medium">Thêm mục có sẵn</p>
              <div className="flex flex-wrap gap-1.5">
                {more.map((c) => (
                  <Button
                    key={c.field.id}
                    size="sm"
                    variant="outline"
                    onClick={() => set([...f.fields, c.field])}
                  >
                    <Plus />
                    {c.field.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_160px_auto] sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="i-name">Mục tự đặt</Label>
              <Input
                id="i-name"
                value={name}
                maxLength={80}
                placeholder="Ví dụ: Phương tiện đến trường"
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <select
              aria-label="Kiểu của mục"
              className="entry-select w-full"
              value={kind}
              onChange={(e) => setKind(e.target.value as FieldKind)}
            >
              {(Object.keys(KINDS) as FieldKind[])
                .filter((k) => k !== "photo")
                .map((k) => (
                  <option key={k} value={k}>
                    {KINDS[k]}
                  </option>
                ))}
            </select>
            <Button
              variant="outline"
              disabled={!ready}
              onClick={() => {
                set([
                  ...f.fields,
                  {
                    id: `x-${crypto.randomUUID().slice(0, 12)}`,
                    label: name.trim(),
                    kind,
                    required: true,
                    options: kind === "choice" ? [...new Set(list)] : [],
                  },
                ]);
                setName("");
                setOptions("");
              }}
            >
              <Plus />
              Thêm
            </Button>
            {kind === "choice" && (
              <Input
                className="sm:col-span-3"
                aria-label="Các lựa chọn"
                placeholder="Các lựa chọn, cách nhau dấu phẩy: Xe đạp, Xe máy điện, Đi bộ"
                value={options}
                onChange={(e) => setOptions(e.target.value)}
              />
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="i-note">Lời dặn học sinh</Label>
            <Textarea
              id="i-note"
              rows={2}
              maxLength={500}
              value={f.note}
              onChange={(e) => setF({ ...f, note: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="i-until">Hạn nhập (không bắt buộc)</Label>
              <Input
                id="i-until"
                type="date"
                className="w-auto"
                value={f.until ?? ""}
                onChange={(e) => setF({ ...f, until: e.target.value || null })}
              />
            </div>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <Switch checked={f.open} onCheckedChange={(open) => setF({ ...f, open })} />
              Cho học sinh nhập
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            Bỏ một mục không xóa thông tin các em đã nhập ở mục đó; thêm lại là thấy.
          </p>
          {error && <p className="error-note">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Hủy
            </Button>
            <Button
              disabled={busy || !f.fields.length}
              onClick={() => {
                setBusy(true);
                setError("");
                onSave({ ...f, note: f.note.trim() }).catch((e) => {
                  setError(errorText(e));
                  setBusy(false);
                });
              }}
            >
              {busy ? "Đang lưu…" : f.open ? "Lưu và mở cho học sinh" : "Lưu"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- files ----------
const bytesOf = (url: string) =>
  Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));

export async function downloadInfo(className: string, form: InfoForm, rows: readonly Row[]) {
  const { default: write } = await import("write-excel-file/browser");
  const photo = form.fields.some((x) => x.kind === "photo");
  const columns = form.fields.filter((x) => x.kind !== "photo");
  const head = [
    "STT",
    ...(photo ? ["Ảnh"] : []),
    "Họ và tên",
    "Ngày sinh",
    "Mã học sinh",
    ...columns.map((x) => x.label),
    "Ghi chú",
  ];
  const cell = (value: string, more: object = {}) => ({
    value,
    alignVertical: "center" as const,
    wrap: true,
    ...more,
  });
  await write(
    [
      head.map((value) => ({
        value,
        fontWeight: "bold" as const,
        backgroundColor: "#E8EEF7",
        wrap: true,
      })),
      ...rows.map((r, i) => [
        // the height makes room for the picture
        cell(`${i + 1}`, { align: "center" as const, ...(photo ? { height: 62 } : {}) }),
        ...(photo ? [cell("")] : []),
        cell(r.s.fullName, { fontWeight: "bold" as const }),
        cell(displayDate(r.s.birthDate)),
        cell(r.s.studentCode ?? ""),
        ...columns.map((x) => cell(shown(x, r.a))),
        cell(r.note, r.note ? { textColor: "#B42318" } : {}),
      ]),
    ],
    {
      sheet: "Thông tin",
      stickyRowsCount: 1,
      orientation: "landscape",
      columns: head.map((h) => ({
        width:
          h === "STT"
            ? 5
            : h === "Ảnh"
              ? 9
              : h === "Họ và tên"
                ? 24
                : h === "Ghi chú"
                  ? 34
                  : Math.max(13, Math.min(30, h.length + 4)),
      })),
      ...(photo
        ? {
            images: rows.flatMap((r, i) =>
              r.a?.photo
                ? [
                    {
                      content: new Blob([bytesOf(r.a.photo) as BlobPart], { type: "image/jpeg" }),
                      contentType: "image/jpeg" as const,
                      width: 58,
                      height: 77,
                      dpi: 96,
                      anchor: { row: i + 2, column: 2 },
                      offsetX: 4,
                      offsetY: 3,
                      title: r.s.fullName,
                    },
                  ]
                : [],
            ),
          }
        : {}),
    },
  ).toFile(`thong-tin-${fileSafe(className)}.xlsx`);
}

async function downloadPhotos(
  className: string,
  rows: readonly Row[],
  get: (id: string) => Promise<string | null>,
) {
  const { zipSync } = await import("fflate");
  const files: Record<string, Uint8Array> = {};
  const list = rows.filter((r) => r.a?.photo);
  for (let i = 0; i < list.length; i += 5)
    await Promise.all(
      list.slice(i, i + 5).map(async (r) => {
        const p = (await get(r.s.id)) ?? r.a!.photo!;
        files[`${String(r.no).padStart(2, "0")}_${fileSafe(r.s.fullName)}.jpg`] = bytesOf(p);
      }),
    );
  const url = URL.createObjectURL(
    new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: "application/zip" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `anh-${fileSafe(className)}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
