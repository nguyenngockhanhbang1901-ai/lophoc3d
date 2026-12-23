// "Chuyển đổi công thức": Word files in, the same files with the formulas in the other form out.
import { useState } from "react";
import { ArrowRight, Download, FileUp, X } from "lucide-react";
import type { Target } from "@/lib/docconv/convert";
import { Button } from "../ui/button";

interface Done {
  name: string;
  url: string;
  outName: string;
  count: { equation: number; mathtype: number; latex: number; failed: number };
}
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const NAME: Record<Target, string> = { equation: "Equation", mathtype: "MathType" };
const MAX_FILE = 40 * 1024 * 1024;

export function FormulaConverter() {
  const [to, setTo] = useState<Target>("mathtype");
  const [latex, setLatex] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState<Done[]>([]);
  const [errors, setErrors] = useState<string[]>([]);

  const choose = (list: File[]) => {
    const wrong: string[] = [];
    const good = list.filter((f) => {
      if (/\.doc$/i.test(f.name))
        wrong.push(`${f.name}: file .doc cũ, hãy mở bằng Word rồi Lưu thành dạng .docx`);
      else if (!/\.docx$/i.test(f.name)) wrong.push(`${f.name}: không phải file Word .docx`);
      else if (f.size > MAX_FILE) wrong.push(`${f.name}: lớn quá 40 MB`);
      else return true;
      return false;
    });
    setErrors(wrong);
    setFiles((had) => [
      ...had,
      ...good.filter((f) => !had.some((h) => h.name === f.name && h.size === f.size)),
    ]);
  };
  const run = async () => {
    setErrors([]);
    done.forEach((d) => URL.revokeObjectURL(d.url));
    setDone([]);
    const { convertDocx } = await import("@/lib/docconv/convert");
    const { drawFormulas } = await import("./draw-formulas");
    const made: Done[] = [];
    for (const [i, f] of files.entries()) {
      const say = (t: string) => setBusy(files.length > 1 ? `${i + 1}/${files.length}: ${t}` : t);
      say("Đang đọc file…");
      try {
        const r = await convertDocx(new Uint8Array(await f.arrayBuffer()), to, {
          latex,
          draw: (list) => drawFormulas(list, say),
          onProgress: say,
        });
        if (!r.equation && !r.mathtype && !r.latex) {
          setErrors((e) => [
            ...e,
            r.failed
              ? `${f.name}: có ${r.failed} công thức nhưng không đọc được cái nào`
              : `${f.name}: không có công thức nào cần chuyển sang ${NAME[to]}`,
          ]);
          continue;
        }
        const url = URL.createObjectURL(new Blob([r.file as BlobPart], { type: DOCX }));
        const { equation, mathtype, latex: typed, failed } = r;
        made.push({
          name: f.name,
          url,
          outName: `${f.name.replace(/\.docx$/i, "")} (${NAME[to]}).docx`,
          count: { equation, mathtype, latex: typed, failed },
        });
        setDone([...made]);
      } catch (e) {
        setErrors((l) => [
          ...l,
          `${f.name}: ${e instanceof Error && e.message ? e.message : "không chuyển được"}`,
        ]);
      }
    }
    setBusy("");
  };

  return (
    <section className="grid gap-5 rounded-lg border bg-card p-5">
      <div>
        <h2 className="text-lg font-semibold">Chuyển đổi công thức trong file Word</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Chữ, hình, bảng giữ nguyên, chỉ công thức được đổi. File được xử lý ngay trên máy bạn,
          không gửi lên máy chủ.
        </p>
      </div>
      <fieldset className="grid gap-2 sm:grid-cols-2" disabled={!!busy}>
        <legend className="mb-1 text-sm font-medium">Đổi mọi công thức thành</legend>
        {(["mathtype", "equation"] as const).map((t) => (
          <label
            key={t}
            className={`flex cursor-pointer items-center gap-3 rounded-md border p-3 ${to === t ? "border-primary bg-primary/5" : ""}`}
          >
            <input type="radio" name="dich" checked={to === t} onChange={() => setTo(t)} />
            <span className="flex items-center gap-2 font-medium">
              {NAME[t === "mathtype" ? "equation" : "mathtype"]}
              <ArrowRight size={15} />
              {NAME[t]}
            </span>
          </label>
        ))}
      </fieldset>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={latex}
          disabled={!!busy}
          onChange={(e) => setLatex(e.target.checked)}
        />
        <span>
          Đổi cả công thức gõ dạng LaTeX, ví dụ <code>$\frac{"{1}{2}"}$</code> (thường gặp khi chép
          từ ChatGPT, Gemini)
        </span>
      </label>
      <label
        className="grid cursor-pointer justify-items-center gap-2 rounded-lg border-2 border-dashed p-7 text-center hover:bg-muted"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy) choose(Array.from(e.dataTransfer.files));
        }}
      >
        <FileUp className="size-7 text-primary" />
        <span className="font-medium">Chọn hoặc kéo file Word (.docx) vào đây</span>
        <span className="text-sm text-muted-foreground">Có thể chọn nhiều file một lần</span>
        <input
          type="file"
          multiple
          accept=".docx"
          className="sr-only"
          disabled={!!busy}
          onChange={(e) => {
            choose(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </label>
      {files.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {files.map((f) => (
            <li key={`${f.name}${f.size}`} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <Button
                size="icon"
                variant="ghost"
                className="size-7"
                disabled={!!busy}
                aria-label={`Bỏ ${f.name}`}
                onClick={() => setFiles(files.filter((x) => x !== f))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button disabled={!files.length || !!busy} onClick={() => void run()}>
        {busy || `Chuyển sang ${NAME[to]}`}
      </Button>
      {errors.map((e) => (
        <p key={e} className="error-note" role="alert">
          {e}
        </p>
      ))}
      {done.length > 0 && (
        <ul className="divide-y rounded-lg border" aria-label="File đã chuyển">
          {done.map((d) => (
            <li key={d.url} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.outName}</p>
                <p className="text-sm text-muted-foreground">
                  Đã chuyển {d.count.equation + d.count.mathtype + d.count.latex} công thức
                  {d.count.latex > 0 && ` (${d.count.latex} gõ dạng LaTeX)`}
                  {d.count.failed > 0 && `, giữ nguyên ${d.count.failed} công thức không đọc được`}
                </p>
              </div>
              <Button asChild size="sm">
                <a href={d.url} download={d.outName}>
                  <Download />
                  Tải về
                </a>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">
        Công thức MathType mở sửa được bằng cách bấm đúp (máy cần cài MathType). Nếu muốn mọi công
        thức cùng một cỡ và phông, trong Word chọn thẻ MathType → Format Equations → Whole document.
        Nên xem lại file một lượt trước khi in.
      </p>
    </section>
  );
}
