// Which Gemini does the work, for every screen that calls the free models, with about how many
// requests each still takes today.
import { useEffect, useState } from "react";
import { leftToday, quotaReset, type FreeModel, type Left } from "@/lib/ai/gemini-free";
import { cleanKeys, COUNTED, mainKey, spareKeys } from "@/lib/ai/keys";

/** `also`: what was counted elsewhere (marking on the web). */
function useLeft(apiKey: string | undefined, also: string | null) {
  const [, again] = useState(0);
  useEffect(() => {
    const look = () => again((n) => n + 1);
    // counted here, in another tab, or a new day begun
    window.addEventListener(COUNTED, look);
    window.addEventListener("storage", look);
    const t = window.setInterval(look, 60_000);
    return () => {
      window.removeEventListener(COUNTED, look);
      window.removeEventListener("storage", look);
      window.clearInterval(t);
    };
  }, []);
  const main = apiKey?.trim() || mainKey();
  return leftToday(main ? [main, ...cleanKeys(spareKeys(), main)] : [], also);
}
const words = (m: Left) => (m.left ? `còn ~${m.left}/${m.limit}` : "hết lượt");

export function ModelPick({
  label,
  value,
  disabled,
  onChange,
  apiKey,
  also = null,
  need = 0,
  detail = true,
}: {
  label: string;
  value: FreeModel | null;
  disabled?: boolean;
  onChange: (m: FreeModel | null) => void;
  /** the key in use when it is not the one kept in this browser */
  apiKey?: string;
  also?: string | null;
  /** about how many requests the work takes */
  need?: number;
  /** false beside another one that tells it already */
  detail?: boolean;
}) {
  const list = useLeft(apiKey, also);
  const all = list.reduce((n, m) => n + m.left, 0);
  const strong = list.filter((m) => m.strong).reduce((n, m) => n + m.left, 0);
  const picked = list.find((m) => m.model === value);
  const has = picked ? picked.left : all;
  const reset = new Date(quotaReset(Date.now())).toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
  });
  const keys = list[0]?.each.length ?? 0;
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <label className="grid gap-1">
        {label}
        <select
          className="entry-select"
          disabled={disabled}
          value={value ?? ""}
          onChange={(e) => onChange((e.target.value || null) as FreeModel | null)}
        >
          <option value="">Tự động: còn ~{all} lượt (nên dùng)</option>
          {list.map((m) => (
            <option key={m.model} value={m.model}>
              {m.name}: {words(m)} ({m.strong ? "tốt hơn" : "nhanh"})
            </option>
          ))}
        </select>
      </label>
      {detail && (
        <>
          {!has ? (
            <p className="text-amber-800">
              {picked && all
                ? `${picked.name} đã hết lượt hôm nay. Chọn bản khác, hoặc chờ đến ${reset}.`
                : `Đã hết lượt hôm nay. Thêm khóa dự phòng, hoặc chờ đến ${reset}.`}
            </p>
          ) : need > has ? (
            <p className="text-amber-800">
              Việc này cần khoảng {need} lượt, chỉ còn {has}. Phần thiếu{" "}
              {picked && all > has ? "sẽ dùng bản khác." : `chờ đến ${reset} mới làm tiếp.`}
            </p>
          ) : !picked && need > strong ? (
            <p className="text-muted-foreground">
              Việc này cần khoảng {need} lượt, bản Flash tốt hơn còn {strong}. Phần sau dùng
              Flash-Lite.
            </p>
          ) : null}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Lượt được tính lại lúc {reset} mỗi ngày</summary>
            {keys > 1 && (
              <ul className="mt-1 grid gap-0.5">
                {Array.from({ length: keys }, (_, k) => (
                  <li key={k}>
                    {k ? `Khóa dự phòng ${k}` : "Khóa chính"}:{" "}
                    {list.map((m) => `${m.name} còn ${m.each[k]}`).join(", ")}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1">
              Google không cho biết số lượt thật. Web lấy mức miễn phí thường gặp trừ đi số lượt đã
              gửi từ máy này{also ? " và từ phần chấm trên web" : ""}; dùng khóa ở nơi khác thì số
              thật ít hơn. Khi Google báo hết, số ở đây về 0.
            </p>
          </details>
        </>
      )}
    </div>
  );
}
