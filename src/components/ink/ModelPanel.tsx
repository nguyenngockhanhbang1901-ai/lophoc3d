// Where the teacher's own reading model is kept, and how well it reads the lines already checked.
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { Cpu, Loader2, Save, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  labelsOf,
  type InkIndex,
  type InkItem,
  type InkPhoto,
  type InkSource,
} from "@/lib/ink/ink";
import { readInks, saveInkModel } from "@/lib/ink/ink.functions";
import {
  isStart,
  letterScore,
  modelSchema,
  scoreOf,
  START,
  type Box,
  type InkModel,
} from "@/lib/ink/model";
import { photoBlob } from "./export";
import { loadReader, readBoxes } from "./local-reader";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`.replace(".", ",");

interface Tried {
  read: string;
  truth: string;
  score: number;
}

export function ModelPanel({
  model,
  onModel,
  items,
  index,
  linksOf,
}: {
  model: InkModel;
  onModel: (m: InkModel) => void;
  items: InkItem[];
  index: InkIndex;
  linksOf: (ps: { src: InkSource; path: string }[]) => Promise<Record<string, string>>;
}) {
  const saveModel = useServerFn(saveInkModel);
  const [repo, setRepo] = useState(model.repo);
  const [host, setHost] = useState(model.host);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  const [tried, setTried] = useState<{ score: number; lines: Tried[] } | null>(null);
  const changed = repo.trim() !== model.repo || host.trim() !== model.host;

  async function save() {
    setError("");
    const v = modelSchema.safeParse({ repo, host });
    if (!v.success) return setError(v.error.issues[0]?.message ?? "Địa chỉ chưa đúng");
    try {
      await saveModel({ data: { model: v.data } });
      onModel(v.data);
      setStatus("Đã lưu địa chỉ mô hình.");
    } catch (e) {
      setError(message(e));
    }
  }

  async function tryIt() {
    setError("");
    setTried(null);
    setBusy(true);
    stop.current = false;
    const isStopped = () => stop.current;
    try {
      const { read } = await loadReader(model, setStatus);
      // checked lines from many photos, at most 40
      const from = items.filter((i) => (index[i.key]?.ok ?? 0) > 0).slice(0, 40);
      if (!from.length) throw new Error("Chưa có dòng nào được duyệt để thử.");
      const [photos, urls] = await Promise.all([
        readInks({ data: { keys: from.map((i) => i.key) } }) as Promise<Record<string, InkPhoto>>,
        linksOf(from.map((i) => ({ src: i.src, path: i.path }))),
      ]);
      const lines: Tried[] = [];
      for (const i of from) {
        if (isStopped() || lines.length >= 40) break;
        const p = photos[i.key];
        const url = urls[i.path];
        if (!p || !url) continue;
        const ok = new Set(labelsOf(i.key, p).map((r) => r.image));
        const picked = p.lines.filter((l) => ok.has(`lines/${i.key}-${l.id}.png`)).slice(0, 3);
        if (!picked.length) continue;
        const bmp = await photoBlob(url);
        const got = await readBoxes(
          read,
          bmp,
          picked.map((l) => l.box as Box),
          (s) => setStatus(`${s} (đã thử ${lines.length} dòng)`),
          isStopped,
        );
        bmp.close();
        got.forEach((r, k) => {
          const truth = picked[k]!.text;
          lines.push({ read: r, truth, score: letterScore(r, truth) });
        });
      }
      const score = scoreOf(lines);
      setTried({ score, lines: [...lines].sort((a, b) => a.score - b.score) });
      setStatus(`Đã thử ${lines.length} dòng đã duyệt.`);
    } catch (e) {
      setError(message(e));
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="font-semibold">Mô hình đọc chữ riêng (không cần API)</h2>
      <p className="text-sm text-muted-foreground">
        Mô hình chạy ngay trên máy của bạn, tải về một lần rồi dùng được cả khi không có mạng.
        {isStart(model)
          ? " Hiện là mô hình bắt đầu, chỉ đọc được chữ tiếng Anh. Khi đã huấn luyện xong, nhập địa chỉ mô hình riêng của bạn trên Hugging Face vào đây."
          : ""}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          Địa chỉ mô hình (tên-tài-khoản/tên-mô-hình)
          <Input className="mt-1 w-80" value={repo} onChange={(e) => setRepo(e.target.value)} />
        </label>
        <label className="text-sm">
          Nơi chứa khác Hugging Face (để trống nếu không có)
          <Input
            className="mt-1 w-80"
            placeholder="https://…/"
            value={host}
            onChange={(e) => setHost(e.target.value)}
          />
        </label>
        <Button variant="outline" onClick={save} disabled={!changed}>
          <Save />
          Lưu
        </Button>
        {!isStart(model) && (
          <Button
            variant="ghost"
            onClick={() => {
              setRepo(START.repo);
              setHost("");
            }}
          >
            Về mô hình bắt đầu
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {busy ? (
          <Button variant="outline" onClick={() => (stop.current = true)}>
            <Square />
            Dừng
          </Button>
        ) : (
          <Button onClick={tryIt} disabled={changed}>
            <Cpu />
            Thử mô hình trên các dòng đã duyệt
          </Button>
        )}
      </div>
      {(status || busy) && (
        <p className="flex items-center gap-2 text-sm">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {status}
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {tried && (
        <div className="space-y-2">
          <p className="font-medium">
            Mô hình đọc đúng {pct(tried.score)} số chữ trên {tried.lines.length} dòng đã duyệt.
          </p>
          <p className="text-xs text-muted-foreground">
            Gemini thường đọc đúng khoảng 90–95%. Mô hình riêng nên đạt từ 85% trở lên trước khi
            dùng để chấm.
          </p>
          <div className="max-h-72 space-y-1 overflow-y-auto text-sm">
            {tried.lines.slice(0, 12).map((l, i) => (
              <div key={i} className="rounded border p-2">
                <p>
                  <span className="text-muted-foreground">Đã duyệt: </span>
                  {l.truth}
                </p>
                <p>
                  <span className="text-muted-foreground">Mô hình đọc: </span>
                  {l.read || "(không đọc ra)"} · {pct(l.score)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
