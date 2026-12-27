import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KeyManager } from "@/components/ai/KeyManager";
import { uploadTeacherAvatar } from "@/lib/teacher-profile.functions";
import {
  AVATAR_KEY,
  DISPLAY_NAME_KEY,
  DISPLAY_NAME_MAX,
  NO_AVATAR,
  displayAvatar,
  displayName,
  displayNameProblem,
  initialOf,
  providerAvatar,
  providerName,
} from "@/lib/teacher-profile";

const AVATAR_SIZE = 256;

/** Round picture of the teacher, or the initial of the given name on a coloured disc. */
export function TeacherAvatar({
  src,
  name,
  size = 32,
}: {
  src: string | null;
  name: string;
  size?: number;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (src && !broken)
    return (
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {initialOf(name)}
    </span>
  );
}

/** Centre-crops a picture to a square and shrinks it to AVATAR_SIZE px, as a JPEG data URL. */
async function squareAvatar(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Không đọc được ảnh này"));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(AVATAR_SIZE, side);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}

type AvatarChoice =
  { kind: "keep" } | { kind: "upload"; dataUrl: string } | { kind: "google" } | { kind: "none" };

/** "Thông tin tài khoản": the teacher's own display name and avatar, and the Gemini keys. */
export function ProfileDialog({
  user,
  open,
  onOpenChange,
}: {
  user: User;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const meta = user.user_metadata ?? {};
  const upload = useServerFn(uploadTeacherAvatar);
  const fileInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [choice, setChoice] = useState<AvatarChoice>({ kind: "keep" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(displayName(meta, user.email));
    setChoice({ kind: "keep" });
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const google = providerAvatar(meta);
  const preview =
    choice.kind === "upload"
      ? choice.dataUrl
      : choice.kind === "google"
        ? google
        : choice.kind === "none"
          ? null
          : displayAvatar(meta);
  const problem = displayNameProblem(name);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) return setError("Hãy chọn một tệp ảnh");
    try {
      setChoice({ kind: "upload", dataUrl: await squareAvatar(file) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được ảnh này");
    }
  };

  const save = async () => {
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const clean = name.replace(/\s+/g, " ").trim();
      const data: Record<string, string | null> = {
        // Same as the Google name: store nothing, so a later change of the Google name shows.
        [DISPLAY_NAME_KEY]: clean === providerName(meta, user.email) ? null : clean,
      };
      if (choice.kind === "upload")
        data[AVATAR_KEY] = (await upload({ data: { dataUrl: choice.dataUrl } })).url;
      else if (choice.kind === "google") data[AVATAR_KEY] = null;
      else if (choice.kind === "none") data[AVATAR_KEY] = NO_AVATAR;
      const { error: e } = await supabase.auth.updateUser({ data });
      if (e) throw new Error("Không lưu được thông tin tài khoản");
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được thông tin tài khoản");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Thông tin tài khoản</DialogTitle>
          <DialogDescription>
            Tên và ảnh đại diện hiển thị trên trang giáo viên và trang của học sinh. Đăng nhập bằng
            Google lần sau không làm thay đổi lựa chọn này.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-4">
          <TeacherAvatar src={preview} name={name || "G"} size={80} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInput.current?.click()}
            >
              <ImagePlus /> Chọn ảnh
            </Button>
            {google && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setChoice({ kind: "google" })}
              >
                <RotateCcw /> Dùng ảnh Google
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setChoice({ kind: "none" })}
            >
              <Trash2 /> Bỏ ảnh
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="teacher-display-name">Tên hiển thị</Label>
          <Input
            id="teacher-display-name"
            value={name}
            maxLength={DISPLAY_NAME_MAX + 10}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ: Thầy Nguyễn Văn A"
          />
          <p className="text-xs text-muted-foreground">
            Tên Google: {providerName(meta, user.email) || "—"} · Email: {user.email}
          </p>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Hủy
          </Button>
          <Button type="button" disabled={busy || !!problem} onClick={() => void save()}>
            {busy && <Loader2 className="animate-spin" />} Lưu tên và ảnh
          </Button>
        </DialogFooter>
        <div className="border-t pt-4">
          <KeyManager />
        </div>
      </DialogContent>
    </Dialog>
  );
}
