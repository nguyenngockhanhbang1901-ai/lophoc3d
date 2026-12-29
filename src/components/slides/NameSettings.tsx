// "Cài đặt gọi tên": how names are picked, set before the lesson, out of the class's sight.
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { nameKey } from "@/lib/exam/accounts";
import { CALL_KINDS, CALL_LABEL, MAX_SECONDS } from "@/lib/slides/names";
import { points } from "../exam/ScoreBars";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { NumberInput } from "../exam/NumberInput";
import { Input } from "../ui/input";
import { useNames } from "./use-names";

export function NameSettings({ onClose }: { onClose: () => void }) {
  const n = useNames();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogTitle>Cài đặt gọi tên</DialogTitle>
        <DialogDescription>
          Đặt trước khi trình chiếu. Màn hình lớp thấy chỉ có tên chạy ngẫu nhiên, không ghi kiểu
          gọi. Lúc đang chiếu, mở bảng gọi tên rồi bấm phím 1 đến 6 để đổi kiểu.
        </DialogDescription>
        <NameSettingsForm n={n} />
        <Button className="justify-self-end" onClick={onClose}>
          Xong
        </Button>
      </DialogContent>
    </Dialog>
  );
}

/** The settings themselves, also on the page "Gọi tên ngẫu nhiên". */
export function NameSettingsForm({ n }: { n: ReturnType<typeof useNames> }) {
  const { plan } = n;
  const [search, setSearch] = useState("");
  const found = useMemo(
    () => (n.students ?? []).filter((p) => nameKey(p.name).includes(nameKey(search))),
    [n.students, search],
  );
  const name = (id: string) => n.students?.find((p) => p.id === id)?.name;
  const chosen = plan.chosen.filter((id) => name(id));
  return (
    <div className="grid gap-4 text-sm">
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          Lớp
          <select
            className="entry-select !w-auto"
            value={n.classId}
            onChange={(e) => n.setClass(e.target.value)}
          >
            {(n.classes ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Mỗi lượt gọi
          <NumberInput
            label="Số em mỗi lượt gọi"
            integer
            className="h-9 w-20"
            min={1}
            max={n.present?.length || 100}
            value={plan.count}
            onChange={(count) => n.setPlan({ count })}
          />
          em
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!plan.repeat}
            onChange={(e) => n.setPlan({ repeat: !e.target.checked })}
          />
          Không gọi lại đến khi hết lớp
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={plan.seconds > 0}
              onChange={(e) => n.setPlan({ seconds: e.target.checked ? 30 : 0 })}
            />
            Gọi xong tự đếm ngược
          </label>
          {plan.seconds > 0 && (
            <>
              <NumberInput
                label="Số giây đếm ngược"
                integer
                className="h-9 w-20"
                min={3}
                max={MAX_SECONDS}
                value={plan.seconds}
                onChange={(seconds) => n.setPlan({ seconds })}
              />
              giây
            </>
          )}
        </div>
      </div>
      <fieldset className="grid gap-1">
        <legend className="mb-1 font-semibold">Kiểu gọi</legend>
        {CALL_KINDS.map((k, i) => (
          <label
            key={k}
            className={`flex cursor-pointer items-center gap-3 rounded-md border p-2 ${plan.kind === k ? "border-primary bg-primary/5" : ""}`}
          >
            <input
              type="radio"
              name="kieu-goi"
              checked={plan.kind === k}
              onChange={() => n.setPlan({ kind: k })}
            />
            <kbd className="rounded border bg-muted px-1.5 text-xs">{i + 1}</kbd>
            {CALL_LABEL[k]}
          </label>
        ))}
        <p className="text-xs text-muted-foreground">
          Kiểu 2, 3, 4: em được ưu tiên dễ trúng hơn, các em khác vẫn có lúc bị gọi. Điểm lấy từ các
          bài thi trên web; em chưa có điểm được tính ở mức giữa. Kiểu 5 còn dùng để chia nhóm đều
          sức.
        </p>
      </fieldset>
      {plan.kind === "list" && (
        <div>
          <p className="mb-1 font-semibold">Thứ tự sẽ gọi</p>
          {chosen.length ? (
            <ol className="flex flex-wrap gap-2">
              {chosen.map((id, i) => (
                <li
                  key={id}
                  className="flex items-center gap-1 rounded-full border bg-primary/5 py-1 pl-3 pr-1"
                >
                  {i + 1}. {name(id)}
                  <button
                    type="button"
                    aria-label={`Bỏ ${name(id)}`}
                    className="rounded-full p-1 hover:bg-muted"
                    onClick={() => n.setPlan({ chosen: chosen.filter((x) => x !== id) })}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground">Bấm “Chọn” ở danh sách bên dưới.</p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            Gọi hết các em này thì web tự chuyển sang ngẫu nhiên đều.
          </p>
        </div>
      )}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">
            Học sinh{" "}
            <span className="font-normal text-muted-foreground">
              {n.away.length ? `· vắng hôm nay ${n.away.length} em` : ""}
            </span>
          </p>
          <Input
            aria-label="Tìm học sinh"
            placeholder="Tìm tên"
            className="h-8 w-48"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {!n.students && !n.error && <p className="text-muted-foreground">Đang tải…</p>}
        {n.error && <p className="error-note">{n.error}</p>}
        <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
          {found.map((p) => {
            const out = n.away.includes(p.id);
            const mean = n.hints.means[p.id];
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-1.5">
                <span
                  className={`min-w-40 flex-1 ${out ? "text-muted-foreground line-through" : ""}`}
                >
                  {p.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {mean === undefined ? "chưa có điểm" : `TB ${points(mean)}`} · phát biểu{" "}
                  {n.hints.spoke[p.id] ?? 0}
                </span>
                <label className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={out}
                    onChange={(e) =>
                      n.setAway(
                        e.target.checked ? [...n.away, p.id] : n.away.filter((x) => x !== p.id),
                      )
                    }
                  />
                  Vắng
                </label>
                {plan.kind === "list" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7"
                    disabled={chosen.includes(p.id)}
                    onClick={() => n.setPlan({ chosen: [...chosen, p.id] })}
                  >
                    Chọn
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
