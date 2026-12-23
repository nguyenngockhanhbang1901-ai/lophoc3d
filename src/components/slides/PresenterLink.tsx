// Panels of the slide show that need another device: the QR code for the phone, and "Hỏi nhanh"
// (answer cards read by the phone's camera).
import { useEffect, useState } from "react";
import { Maximize, X } from "lucide-react";
import QRCode from "qrcode";
import { LETTERS, MAX_CARDS, tally, type Letter } from "@/lib/slides/cards";
import type { LinkStatus } from "@/lib/slides/show-link";
import { useNames } from "./use-names";

/** A window opened from another one may only go full screen after a click in it. */
export function FullscreenAsk() {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const f = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  if (on || !document.documentElement.requestFullscreen) return null;
  return (
    <button
      type="button"
      className="slide-ask-full"
      onClick={() =>
        void document.documentElement
          .requestFullscreen({ navigationUI: "hide" })
          .catch(() => undefined)
      }
    >
      <Maximize />
      Kéo cửa sổ này sang màn chiếu rồi bấm vào đây để chiếu toàn màn hình
    </button>
  );
}

export function PhonePanel({
  showKey,
  status,
  here,
  onClose,
}: {
  showKey: string;
  status: LinkStatus;
  here: boolean;
  onClose: () => void;
}) {
  const [picture, setPicture] = useState("");
  useEffect(() => {
    const url = `${window.location.origin}/dieu-khien#${showKey}`;
    void QRCode.toDataURL(url, { margin: 1, width: 440 }).then(setPicture);
  }, [showKey]);
  return (
    <section className="slide-presenter-panel" aria-label="Điều khiển bằng điện thoại">
      <button type="button" className="close" aria-label="Đóng mã điện thoại" onClick={onClose}>
        <X />
      </button>
      <p className="mb-2">Mở camera điện thoại, quét mã này</p>
      {picture && (
        <img src={picture} alt="Mã QR điều khiển" className="mx-auto w-[220px] rounded" />
      )}
      <small>
        {here
          ? "Điện thoại đã nối. Quét lại nếu muốn nối máy khác."
          : status === "off"
            ? "Chưa nối được máy chủ, hãy kiểm tra mạng của máy tính."
            : status === "on"
              ? "Đang chờ điện thoại… Không cần đăng nhập trên điện thoại."
              : "Đang chuẩn bị…"}
      </small>
    </section>
  );
}

export function VotePanel({
  answers,
  phone,
  onSize,
  onAnswers,
  onPhone,
  onClose,
}: {
  answers: Record<number, Letter>;
  phone: boolean;
  onSize: (n: number) => void;
  onAnswers: (a: Record<number, Letter>) => void;
  onPhone: () => void;
  onClose: () => void;
}) {
  const n = useNames();
  const [show, setShow] = useState(false);
  const [right, setRight] = useState<Letter | null>(null);
  const size = Math.min(MAX_CARDS, n.students?.length ?? 0);
  useEffect(() => onSize(size), [size, onSize]);
  const t = tally(answers, size);
  const most = Math.max(1, ...LETTERS.map((l) => t.counts[l]));
  const away = new Set(n.away);
  const name = (no: number) => n.students?.[no - 1]?.name ?? `Thẻ ${no}`;
  const missing = t.missing.filter((no) => !away.has(n.students?.[no - 1]?.id ?? ""));
  return (
    <section className="slide-presenter-panel vote" aria-label="Hỏi nhanh">
      <button type="button" className="close" aria-label="Đóng hỏi nhanh" onClick={onClose}>
        <X />
      </button>
      <div className="row">
        <select
          aria-label="Lớp"
          value={n.classId}
          onChange={(e) => {
            n.setClass(e.target.value);
            onAnswers({});
            e.target.blur();
          }}
        >
          {(n.classes ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <b className="self-center">
          Đã quét {t.seen}/{size}
        </b>
      </div>
      {!phone && (
        <p className="mt-2">
          Cần điện thoại để quét thẻ.{" "}
          <button type="button" className="underline" onClick={onPhone}>
            Nối điện thoại
          </button>
        </p>
      )}
      {show ? (
        <ul className="bars">
          {LETTERS.map((l) => (
            <li key={l} data-right={right === l || undefined}>
              <button
                type="button"
                aria-pressed={right === l}
                title={`Đáp án đúng là ${l}`}
                onClick={() => setRight(right === l ? null : l)}
              >
                {l}
              </button>
              <span className="bar">
                <i style={{ width: `${(t.counts[l] / most) * 100}%` }} />
              </span>
              <b>{t.counts[l]}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 opacity-80">Kết quả đang giấu để các em không nhìn theo nhau.</p>
      )}
      {show && right && (
        <p className="mt-1">
          Đúng{" "}
          <b>
            {t.counts[right]}/{t.seen}
          </b>
        </p>
      )}
      {!show && t.seen > 0 && missing.length > 0 && missing.length <= 12 && (
        <small>Chưa thấy thẻ: {missing.map(name).join(", ")}</small>
      )}
      <div className="row">
        <button type="button" disabled={!t.seen} onClick={() => setShow((s) => !s)}>
          {show ? "Giấu kết quả" : "Hiện kết quả"}
        </button>
        <button
          type="button"
          onClick={() => {
            onAnswers({});
            setShow(false);
            setRight(null);
          }}
        >
          Câu mới
        </button>
      </div>
      {show && <small>Bấm vào chữ cái để chọn đáp án đúng.</small>}
      {n.error && <p className="text-red-300">{n.error}</p>}
    </section>
  );
}
