// "Thông báo về điện thoại": on the home page until it is on (or put away), always in Cài đặt.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phoneState, thisPhone, turnOff, turnOn, type PhoneState } from "@/lib/push/phone";
import { pushKey, pushOff, pushOn } from "@/lib/push/push.functions";

const AWAY = "lhs-thong-bao-an";

export function PhoneNotices({ token, home = false }: { token: string; home?: boolean }) {
  const key = useServerFn(pushKey);
  const on = useServerFn(pushOn);
  const off = useServerFn(pushOff);
  const [state, setState] = useState<PhoneState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [away, setAway] = useState(() => {
    try {
      return localStorage.getItem(AWAY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    void phoneState().then(async (s) => {
      setState(s);
      // told again each visit: another student may have used this phone since
      const phone = s === "on" ? await thisPhone() : null;
      if (phone) await on({ data: { token, phone } }).catch(() => undefined);
    });
  }, [on, token]);

  if (!state || (home && (away || state === "on" || state === "none" || state === "blocked")))
    return null;
  async function enable() {
    setBusy(true);
    setError("");
    try {
      const phone = await turnOn(async () => (await key({ data: { token } })).key);
      if (phone) await on({ data: { token, phone } });
      setState(await phoneState());
    } catch {
      setError("Chưa bật được thông báo trên máy này. Em thử lại sau nhé.");
    } finally {
      setBusy(false);
    }
  }
  async function disable() {
    setBusy(true);
    setError("");
    try {
      const phone = await thisPhone();
      if (phone) await off({ data: { token, endpoint: phone.endpoint } });
      await turnOff();
      setState("off");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="relative flex flex-wrap items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm">
      <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
      <div className={`min-w-56 flex-1 ${home ? "pr-8" : ""}`}>
        <p className="font-semibold text-[color:var(--site-navy)]">Thông báo về điện thoại</p>
        {state === "install" ? (
          <ol className="mt-1 list-decimal pl-5">
            <li>Mở trang này bằng Safari.</li>
            <li>
              Bấm nút Chia sẻ, chọn <b>Thêm vào MH chính</b>.
            </li>
            <li>Mở Lớp Học Số từ biểu tượng mới, đăng nhập rồi bật thông báo.</li>
          </ol>
        ) : (
          <p className="mt-0.5 text-muted-foreground">
            {state === "on"
              ? "Đang bật trên máy này. Em sẽ được báo khi có bài mới, thầy cô nhắc bài hoặc trả bài."
              : state === "blocked"
                ? "Trình duyệt đang chặn thông báo của trang này. Em mở cài đặt trang web trong trình duyệt, cho phép Thông báo rồi tải lại trang."
                : state === "none"
                  ? "Trình duyệt này không nhận được thông báo. Em dùng Chrome trên Android, hoặc iPhone có iOS 16.4 trở lên."
                  : "Bật để được báo ngay khi có bài mới, thầy cô nhắc bài hoặc trả bài."}
          </p>
        )}
        {error && <p className="mt-1 text-destructive">{error}</p>}
      </div>
      {state === "off" && (
        <Button size="sm" disabled={busy} onClick={() => void enable()}>
          {busy ? "Đang bật…" : "Bật thông báo"}
        </Button>
      )}
      {state === "on" && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void disable()}>
          Tắt
        </Button>
      )}
      {home && (
        <Button
          size="icon"
          variant="ghost"
          className="absolute right-2 top-2 size-7"
          aria-label="Ẩn, bật sau trong Cài đặt"
          title="Ẩn, bật sau trong Cài đặt"
          onClick={() => {
            setAway(true);
            try {
              localStorage.setItem(AWAY, "1");
            } catch {
              /* private mode */
            }
          }}
        >
          <X />
        </Button>
      )}
    </section>
  );
}
