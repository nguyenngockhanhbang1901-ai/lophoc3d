// The standby site's first page: the teacher makes their account there, with the same id as on the
// live site (read from the copy's first part), so that everything put back belongs to it.
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { standbyTeacher } from "@/lib/standby/standby.functions";
import { openChosen, ownerInCopy } from "./restore-copy";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function SetupRoom() {
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [copyName, setCopyName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function pick(file: File | undefined) {
    setError("");
    setIds([]);
    setCopyName("");
    if (!file) return;
    try {
      const { database } = await openChosen([file]);
      if (!database) throw new Error("Đây không phải gói 01 (co-so-du-lieu) của bản sao lưu.");
      const owners = await ownerInCopy(database);
      if (!owners.length) throw new Error("Gói này không có lớp hay bài giảng nào.");
      setIds(owners.slice(0, 2));
      setCopyName(file.name);
    } catch (e) {
      setError(message(e));
    }
  }

  async function submit() {
    setError("");
    if (password !== again) return setError("Hai lần nhập mật khẩu không khớp.");
    setBusy(true);
    try {
      await standbyTeacher({ data: { code, email, password, ids } });
      setDone(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Đã tạo tài khoản</h1>
        <p>Bước tiếp theo: đăng nhập, rồi mở Nạp bản sao lưu trong menu Quản lý.</p>
        <Button asChild>
          <Link to="/auth">Đăng nhập</Link>
        </Button>
      </div>
    );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Thiết lập web dự phòng</h1>
        <p className="text-muted-foreground">
          Tạo tài khoản giáo viên cho web dự phòng. Chỉ làm một lần.
        </p>
      </header>
      <label className="block text-sm">
        Gói 01 của bản sao lưu (saoluu-…-01-co-so-du-lieu.zip)
        <input
          type="file"
          accept=".zip,application/zip"
          className="mt-1 block w-full text-sm"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        {copyName && <span className="text-xs text-muted-foreground">Đã đọc {copyName}</span>}
      </label>
      <label className="block text-sm">
        Email giáo viên (email bạn dùng trên web chính)
        <Input
          className="mt-1"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        Mật khẩu mới, ít nhất 8 ký tự
        <Input
          className="mt-1"
          type="password"
          required
          minLength={8}
          maxLength={72}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        Nhập lại mật khẩu
        <Input
          className="mt-1"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        Mã thiết lập (MA_THIET_LAP bạn đã đặt trên Vercel)
        <Input
          className="mt-1"
          type="password"
          required
          autoComplete="off"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Button disabled={busy || !ids.length}>{busy ? "Đang tạo…" : "Tạo tài khoản"}</Button>
      {!ids.length && (
        <p className="text-xs text-muted-foreground">Chọn gói 01 trước để bật nút này.</p>
      )}
    </form>
  );
}
