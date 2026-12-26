// The information form as it is filled in: by the student on their own account, or by the teacher
// for a student.
import { useEffect, useId, useState } from "react";
import { Camera, CheckCircle2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { missing, problemOf, type InfoAnswer, type InfoForm } from "@/lib/homeroom/info";

export interface Portrait {
  small: string;
  large: string;
}
/** 3 × 4, cut from the middle; the head is usually in the upper part. */
export async function portraitOf(file: File): Promise<Portrait> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("Không đọc được ảnh này. Hãy chọn ảnh JPG hoặc PNG.");
  });
  try {
    const w = Math.min(img.width, (img.height * 3) / 4);
    const h = (w * 4) / 3;
    const x = (img.width - w) / 2;
    const y = (img.height - h) * 0.25;
    const at = (width: number, quality: number) => {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = Math.round((width * 4) / 3);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", quality);
    };
    return { small: at(180, 0.8), large: at(Math.min(900, Math.max(300, Math.round(w))), 0.88) };
  } finally {
    img.close();
  }
}

export function InfoFields({
  form,
  answer,
  disabled = false,
  onSave,
}: {
  form: InfoForm;
  answer: InfoAnswer | null;
  disabled?: boolean;
  onSave: (values: Record<string, string>, photo: Portrait | undefined) => Promise<void>;
}) {
  const uid = useId();
  const [values, setValues] = useState<Record<string, string>>(answer?.values ?? {});
  const [photo, setPhoto] = useState<Portrait>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  const left = missing(form, {
    values,
    photo: photo?.small ?? answer?.photo ?? null,
    at: "",
    byTeacher: false,
  });
  const wrong = form.fields.filter((x) => x.kind !== "photo" && problemOf(x, values[x.id] ?? ""));
  const set = (id: string, v: string) => {
    setValues((o) => ({ ...o, [id]: v }));
    setDirty(true);
    setSaved(false);
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (wrong.length) return setError(`Hãy sửa lại: ${wrong.map((x) => x.label).join(", ")}`);
        setBusy(true);
        setError("");
        onSave(values, photo)
          .then(() => {
            setSaved(true);
            setDirty(false);
            setPhoto(undefined);
          })
          .catch((x: unknown) =>
            setError(x instanceof Error ? x.message : "Chưa lưu được, hãy thử lại"),
          )
          .finally(() => setBusy(false));
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {form.fields.map((x) => {
          const id = `${uid}-${x.id}`;
          const v = values[x.id] ?? "";
          const problem = problemOf(x, v);
          const label = (
            <label htmlFor={id} className="text-sm font-medium">
              {x.label}
              {x.required ? (
                <span className="text-destructive"> *</span>
              ) : (
                <span className="font-normal text-muted-foreground"> (không bắt buộc)</span>
              )}
            </label>
          );
          if (x.kind === "photo") {
            const src = photo?.small ?? answer?.photo;
            return (
              <div key={x.id} className="flex items-center gap-4 sm:col-span-2">
                <div className="grid h-32 w-24 shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted">
                  {src ? (
                    <img src={src} alt="Ảnh chân dung" className="h-full w-full object-cover" />
                  ) : (
                    <UserRound className="h-10 w-10 text-muted-foreground" />
                  )}
                </div>
                <div className="grid gap-1.5">
                  {label}
                  <label
                    className={`inline-flex w-fit items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm ${disabled ? "opacity-50" : "cursor-pointer hover:bg-muted"}`}
                  >
                    <Camera className="h-4 w-4" />
                    {src ? "Đổi ảnh" : "Chọn hoặc chụp ảnh"}
                    <input
                      id={id}
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      disabled={disabled}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        setError("");
                        portraitOf(f).then(
                          (p) => {
                            setPhoto(p);
                            setDirty(true);
                            setSaved(false);
                          },
                          (err: Error) => setError(err.message),
                        );
                      }}
                    />
                  </label>
                  <p className="text-xs text-muted-foreground">
                    Chụp thẳng mặt, đủ sáng. Web tự cắt cỡ 3 × 4.
                  </p>
                </div>
              </div>
            );
          }
          return (
            <div
              key={x.id}
              className={`grid content-start gap-1.5 ${x.kind === "long" ? "sm:col-span-2" : ""}`}
            >
              {label}
              {x.kind === "choice" ? (
                <select
                  id={id}
                  className="entry-select w-full"
                  value={v}
                  disabled={disabled}
                  onChange={(e) => set(x.id, e.target.value)}
                >
                  <option value="">Chọn…</option>
                  {x.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : x.kind === "long" ? (
                <Textarea
                  id={id}
                  rows={2}
                  maxLength={500}
                  value={v}
                  disabled={disabled}
                  onChange={(e) => set(x.id, e.target.value)}
                />
              ) : (
                <Input
                  id={id}
                  type={x.kind === "date" ? "date" : "text"}
                  inputMode={
                    x.kind === "phone" ? "tel" : x.kind === "digits" ? "numeric" : undefined
                  }
                  maxLength={200}
                  value={v}
                  disabled={disabled}
                  onChange={(e) => set(x.id, e.target.value)}
                />
              )}
              {problem && <p className="text-xs text-destructive">{problem}</p>}
            </div>
          );
        })}
      </div>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {!disabled && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          <p className="mr-auto text-sm" role="status">
            {saved ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                {left.length ? "Đã lưu phần đã nhập" : "Đã lưu đủ thông tin"}
              </span>
            ) : left.length ? (
              <span className="text-muted-foreground">Còn thiếu: {left.join(", ")}</span>
            ) : null}
          </p>
          <Button disabled={busy || !dirty}>{busy ? "Đang lưu…" : "Lưu thông tin"}</Button>
        </div>
      )}
    </form>
  );
}
