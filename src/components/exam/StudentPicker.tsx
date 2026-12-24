// "Giao cho: một số học sinh": pick students from one class or several. Each class's pick becomes
// its own assignment (settings.students), so scores still go to each student's own class and
// gradebook.
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { X } from "lucide-react";
import { listClassStudents } from "@/lib/exam/classes.functions";
import { compareByGivenName } from "@/lib/exam/accounts";

export interface PickedStudent {
  id: string;
  fullName: string;
  classId: string;
  className: string;
}

export function StudentPicker({
  classes,
  onlyClass,
  picked,
  onChange,
  disabled,
  note,
}: {
  classes: { id: string; name: string }[];
  /** editing an assignment: its own class only */
  onlyClass?: string | undefined;
  picked: PickedStudent[];
  onChange: (next: PickedStudent[]) => void;
  disabled?: boolean | undefined;
  /** null: picks across classes do not become one assignment per class here */
  note?: null | undefined;
}) {
  const load = useServerFn(listClassStudents);
  const choices = onlyClass ? classes.filter((c) => c.id === onlyClass) : classes;
  const [browse, setBrowse] = useState(onlyClass ?? choices[0]?.id ?? "");
  const [rosters, setRosters] = useState<Record<string, { id: string; fullName: string }[]>>({});
  const [error, setError] = useState("");
  useEffect(() => {
    if (onlyClass) setBrowse(onlyClass);
  }, [onlyClass]);
  useEffect(() => {
    if (!browse || rosters[browse]) return;
    load({ data: { classId: browse } })
      .then((rows) =>
        setRosters((r) => ({
          ...r,
          [browse]: rows
            .map((s) => ({ id: s.id, fullName: s.fullName }))
            .sort((a, b) => compareByGivenName(a.fullName, b.fullName)),
        })),
      )
      .catch((e) => setError(e instanceof Error ? e.message : "Không đọc được danh sách"));
  }, [load, browse, rosters]);

  const cls = classes.find((c) => c.id === browse);
  const roster = rosters[browse] ?? null;
  const chosen = useMemo(() => new Set(picked.map((p) => p.id)), [picked]);
  const byClass = useMemo(() => {
    const m = new Map<string, PickedStudent[]>();
    for (const p of picked) m.set(p.classId, [...(m.get(p.classId) ?? []), p]);
    return [...m.entries()].sort(([a], [b]) =>
      (classes.find((c) => c.id === a)?.name ?? "").localeCompare(
        classes.find((c) => c.id === b)?.name ?? "",
        "vi",
        { numeric: true },
      ),
    );
  }, [picked, classes]);

  function toggle(s: { id: string; fullName: string }, on: boolean) {
    if (!cls) return;
    onChange(
      on
        ? [...picked, { ...s, classId: cls.id, className: cls.name }]
        : picked.filter((p) => p.id !== s.id),
    );
  }

  const allOn = !!roster?.length && roster.every((s) => chosen.has(s.id));
  return (
    <div className="grid gap-2 rounded-md border p-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>Lớp</span>
        <select
          className="entry-select"
          aria-label="Chọn học sinh của lớp"
          value={browse}
          disabled={disabled || !!onlyClass}
          onChange={(e) => setBrowse(e.target.value)}
        >
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {roster && roster.length > 0 && (
          <button
            type="button"
            className="text-primary hover:underline"
            disabled={disabled}
            onClick={() =>
              allOn
                ? onChange(picked.filter((p) => p.classId !== browse))
                : onChange([
                    ...picked.filter((p) => p.classId !== browse),
                    ...roster.map((s) => ({ ...s, classId: browse, className: cls?.name ?? "" })),
                  ])
            }
          >
            {allOn ? "Bỏ chọn cả lớp" : "Chọn cả lớp"}
          </button>
        )}
        {!onlyClass && (
          <span className="text-xs text-muted-foreground">
            Chọn xong lớp này có thể đổi sang lớp khác để chọn thêm.
          </span>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="max-h-48 overflow-y-auto rounded border">
        {!roster ? (
          <p className="p-2 text-sm text-muted-foreground">Đang tải…</p>
        ) : !roster.length ? (
          <p className="p-2 text-sm text-muted-foreground">Lớp chưa có học sinh.</p>
        ) : (
          <ul className="grid gap-x-3 p-1 sm:grid-cols-2">
            {roster.map((s) => (
              <li key={s.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={chosen.has(s.id)}
                    disabled={disabled}
                    onChange={(e) => toggle(s, e.target.checked)}
                    aria-label={`Giao cho ${s.fullName}`}
                  />
                  {s.fullName}
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
      {picked.length > 0 ? (
        <div className="grid gap-1 text-sm">
          <b>Đã chọn {picked.length} học sinh:</b>
          {byClass.map(([classId, list]) => (
            <div key={classId} className="flex flex-wrap items-center gap-1">
              <span className="mr-1 font-medium">{list[0]!.className}:</span>
              {list.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-900"
                >
                  {p.fullName}
                  {!disabled && (
                    <button
                      type="button"
                      aria-label={`Bỏ ${p.fullName}`}
                      onClick={() => onChange(picked.filter((x) => x.id !== p.id))}
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          ))}
          {byClass.length > 1 && note !== null && (
            <p className="text-xs text-muted-foreground">
              Học sinh {byClass.length} lớp: web tạo {byClass.length} bài giao (mỗi lớp một bài,
              cùng đề và giờ), nên điểm về đúng lớp và sổ điểm của từng em.
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Chưa chọn học sinh nào.</p>
      )}
    </div>
  );
}
