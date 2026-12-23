// The students' link: they watch the writing as it happens and look back at it afterwards.
import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import QRCode from "qrcode";
import { shareBoard } from "@/lib/board/board.functions";
import type { LiveStatus } from "@/lib/board/live";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";

export const watchUrl = (key: string) => `${window.location.origin}/xem-sua-bai#${key}`;

export function ShareDialog({
  id,
  share,
  status,
  onChange,
  onClose,
}: {
  id: string;
  share: string | null;
  status: LiveStatus;
  onChange: (key: string | null) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (share)
      void QRCode.toDataURL(watchUrl(share), { margin: 1, width: 480 }).then(
        setQr,
        () => undefined,
      );
  }, [share]);
  const turn = async (on: boolean) => {
    setBusy(true);
    setError("");
    try {
      onChange(await shareBoard({ data: { id, on } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Cho học sinh xem</DialogTitle>
        <DialogDescription>
          Ai có link đều xem được, không cần đăng nhập. Nét viết hiện trên máy học sinh ngay khi bạn
          viết. Đáp án chỉ hiện ở câu bạn đã bấm “Hiện đáp án”.
        </DialogDescription>
        {share ? (
          <>
            {qr && <img src={qr} alt="Mã QR để học sinh xem" className="mx-auto w-60" />}
            <div className="flex gap-2">
              <Input
                readOnly
                aria-label="Link cho học sinh"
                value={watchUrl(share)}
                onFocus={(e) => e.target.select()}
              />
              <Button
                onClick={() =>
                  void navigator.clipboard
                    .writeText(watchUrl(share))
                    .then(() => setCopied(true))
                    .catch(() => setError("Không chép được, hãy chọn link rồi bấm Ctrl + C"))
                }
              >
                <Copy />
                {copied ? "Đã chép" : "Chép"}
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              {status === "on"
                ? "Đang truyền trực tiếp."
                : status === "connecting"
                  ? "Đang nối…"
                  : "Chưa nối được. Học sinh vẫn thấy nét viết, nhưng chậm hơn khoảng 15 giây."}{" "}
              Tắt đi thì link này không mở được nữa.
            </p>
            <Button variant="outline" disabled={busy} onClick={() => void turn(false)}>
              Tắt link
            </Button>
          </>
        ) : (
          <Button disabled={busy} onClick={() => void turn(true)}>
            {busy ? "Đang tạo…" : "Tạo link và mã QR"}
          </Button>
        )}
        {error && <p className="error-note">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
