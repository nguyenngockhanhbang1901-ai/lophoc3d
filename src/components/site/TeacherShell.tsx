import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import {
  Armchair,
  Award,
  BarChart3,
  Box,
  BookOpenCheck,
  CalendarCheck,
  ChevronDown,
  Contact,
  LayoutDashboard,
  Lightbulb,
  LineChart,
  ClipboardCheck,
  ClipboardList,
  Wallet,
  BookMarked,
  Database,
  Dices,
  FileBarChart,
  FileText,
  FileOutput,
  FileType2,
  Shuffle,
  GraduationCap,
  Grid2x2,
  HardDriveDownload,
  Home,
  LogOut,
  Menu,
  MessagesSquare,
  MonitorPlay,
  Network,
  Gamepad2,
  NotebookPen,
  PenLine,
  PenTool,
  Presentation,
  Smartphone,
  UserRound,
  Users,
  FileCheck2,
  Dumbbell,
  Sparkles,
  Upload,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTeacher } from "@/components/slides/use-teacher";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RecordsWaiting } from "../gradebook/RecordsWaiting";
import { AuthorCredit, SiteLogo } from "./brand";
import { GlobalSearch } from "./GlobalSearch";
import { ProfileDialog, TeacherAvatar } from "./ProfileDialog";
import { STANDBY } from "@/lib/standby/standby";
import { displayAvatar, displayName } from "@/lib/teacher-profile";

export type TeacherNavKey =
  | "overview"
  | "essay"
  | "lessons"
  | "classes"
  | "compose"
  | "mindmaps"
  | "games"
  | "exams"
  | "bank"
  | "matrix"
  | "word"
  | "homework"
  | "prep"
  | "maker"
  | "names"
  | "solve"
  | "mix"
  | "pdf"
  | "offline"
  | "board"
  | "lab3d"
  | "doctools"
  | "marking"
  | "accounts"
  | "devices"
  | "backup"
  | "restore"
  | "stats"
  | "gradebook"
  | "hr-overview"
  | "hr-profiles"
  | "hr-info"
  | "hr-fees"
  | "hr-book"
  | "hr-attendance"
  | "hr-seats"
  | "hr-stats"
  | "hr-merit"
  | "hr-grades"
  | "hr-parents"
  | "hr-reports";

type Item = { key: TeacherNavKey; label: string; icon: typeof Home; href: string };
const GROUPS: { title?: string; items: Item[] }[] = [
  { items: [{ key: "overview", label: "Tổng quan", icon: Home, href: "/" }] },
  {
    title: "Giảng dạy",
    items: [
      { key: "lessons", label: "Bài giảng", icon: MonitorPlay, href: "/?vao=bai-giang" },
      { key: "classes", label: "Lớp học", icon: Users, href: "/?vao=lop-hoc" },
      { key: "compose", label: "Soạn bài giảng", icon: PenLine, href: "/soan-bai" },
      { key: "board", label: "Bảng viết & sửa bài", icon: Presentation, href: "/sua-bai" },
      { key: "lab3d", label: "Dựng hình 3D", icon: Box, href: "/dung-hinh" },
      { key: "mindmaps", label: "Sơ đồ tư duy", icon: Network, href: "/so-do-tu-duy" },
      { key: "games", label: "Trò chơi mẫu", icon: Gamepad2, href: "/tro-choi" },
    ],
  },
  {
    title: "Kiểm tra – Đánh giá",
    items: [
      { key: "exams", label: "Thi trực tuyến", icon: ClipboardCheck, href: "/giao-bai" },
      { key: "homework", label: "Bài tập về nhà", icon: BookMarked, href: "/bai-tap-ve-nha" },
      { key: "prep", label: "Luyện thi", icon: Dumbbell, href: "/luyen-thi" },
      { key: "bank", label: "Ngân hàng đề", icon: Database, href: "/ngan-hang-de" },
      { key: "matrix", label: "Ma trận đề", icon: Grid2x2, href: "/ma-tran-de" },
      { key: "word", label: "Tạo đề thi Word", icon: FileText, href: "/giao-bai#de-thi-word" },
      { key: "maker", label: "Sinh đề bằng AI", icon: Sparkles, href: "/sinh-de" },
      { key: "mix", label: "Trộn đề", icon: Shuffle, href: "/tron-de" },
      { key: "marking", label: "Chấm bài viết tay", icon: PenTool, href: "/cham-viet-tay" },
      {
        key: "offline",
        label: "Chấm điểm & trả bài",
        icon: FileCheck2,
        href: "/cham-diem-tra-bai",
      },
      { key: "gradebook", label: "Sổ điểm cá nhân", icon: NotebookPen, href: "/so-diem" },
      { key: "stats", label: "Thống kê", icon: BarChart3, href: "/thong-ke" },
    ],
  },
  {
    title: "Chủ nhiệm",
    items: [
      { key: "hr-overview", label: "Lớp chủ nhiệm", icon: LayoutDashboard, href: "/chu-nhiem" },
      { key: "hr-profiles", label: "Hồ sơ học sinh", icon: Contact, href: "/chu-nhiem/ho-so" },
      {
        key: "hr-info",
        label: "Thu thập thông tin",
        icon: ClipboardList,
        href: "/chu-nhiem/thong-tin",
      },
      { key: "hr-fees", label: "Thu chi", icon: Wallet, href: "/chu-nhiem/thu-chi" },
      { key: "hr-book", label: "Sổ chủ nhiệm", icon: NotebookPen, href: "/chu-nhiem/so" },
      {
        key: "hr-attendance",
        label: "Điểm danh",
        icon: CalendarCheck,
        href: "/chu-nhiem/diem-danh",
      },
      {
        key: "hr-seats",
        label: "Sơ đồ chỗ ngồi",
        icon: Armchair,
        href: "/chu-nhiem/so-do-cho-ngoi",
      },
      { key: "hr-stats", label: "Chuyên cần", icon: LineChart, href: "/chu-nhiem/chuyen-can" },
      { key: "hr-merit", label: "Thi đua – Khen thưởng", icon: Award, href: "/chu-nhiem/thi-dua" },
      {
        key: "hr-grades",
        label: "Điểm & đánh giá",
        icon: GraduationCap,
        href: "/chu-nhiem/danh-gia",
      },
      { key: "hr-parents", label: "Phụ huynh", icon: MessagesSquare, href: "/chu-nhiem/phu-huynh" },
      { key: "hr-reports", label: "Báo cáo", icon: FileBarChart, href: "/chu-nhiem/bao-cao" },
    ],
  },
  {
    title: "Tiện ích",
    items: [
      { key: "names", label: "Gọi tên ngẫu nhiên", icon: Dices, href: "/goi-ten" },
      { key: "solve", label: "Giải bài bằng AI", icon: Lightbulb, href: "/giai-bai" },
      { key: "pdf", label: "PDF sang Word", icon: FileOutput, href: "/pdf-sang-word" },
      { key: "doctools", label: "Xử lý văn bản", icon: FileType2, href: "/xu-ly-van-ban" },
      { key: "essay", label: "Chấm bài tự luận", icon: NotebookPen, href: "/cham-tu-luan" },
    ],
  },
  {
    title: "Quản lý",
    items: [
      { key: "accounts", label: "Tài khoản học sinh", icon: BookOpenCheck, href: "/lop-thi" },
      { key: "devices", label: "Quản lý thiết bị", icon: Smartphone, href: "/thiet-bi" },
      { key: "backup", label: "Sao lưu", icon: HardDriveDownload, href: "/sao-luu" },
      ...(STANDBY
        ? [{ key: "restore" as const, label: "Nạp bản sao lưu", icon: Upload, href: "/khoi-phuc" }]
        : []),
    ],
  },
];

/** The teacher's display name: their own choice (Thông tin tài khoản), else the Google name. */
const PAGES = GROUPS.flatMap((g) => g.items.map(({ label, href }) => ({ label, href })));

export function teacherName(user: User | null | undefined): string {
  if (!user) return "";
  return displayName(user.user_metadata, user.email);
}

function SideNav({
  current,
  actions,
  onPick,
  onProfile,
}: {
  current: TeacherNavKey;
  actions?: Partial<Record<TeacherNavKey, () => void>> | undefined;
  onPick?: () => void;
  onProfile?: (() => void) | undefined;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-2 pt-5">
        <SiteLogo />
      </div>
      <nav className="flex-1 overflow-y-auto px-4 pb-4" aria-label="Điều hướng giáo viên">
        {GROUPS.map((g, gi) => (
          <div key={gi}>
            {g.title ? <p className="side-nav-group">{g.title}</p> : <div className="h-3" />}
            {g.items.map((it) => {
              const Icon = it.icon;
              const cls = `side-nav-link ${current === it.key ? "active" : ""}`;
              const action = actions?.[it.key];
              const body = (
                <>
                  <Icon />
                  {it.label}
                </>
              );
              return action ? (
                <button
                  key={it.key}
                  type="button"
                  className={cls}
                  onClick={() => {
                    onPick?.();
                    action();
                  }}
                >
                  {body}
                </button>
              ) : it.href.includes("?") ? (
                <a key={it.key} href={it.href} className={cls}>
                  {body}
                </a>
              ) : (
                <Link
                  key={it.key}
                  to={it.href.split("#")[0] as "/"}
                  {...(it.href.includes("#") ? { hash: it.href.split("#")[1]! } : {})}
                  className={cls}
                  onClick={onPick}
                  // two entries lead to /giao-bai: only `current` says which one is lit
                  activeProps={{ className: "" }}
                  activeOptions={{ exact: true, includeHash: true }}
                  aria-current={current === it.key ? "page" : undefined}
                >
                  {body}
                </Link>
              );
            })}
          </div>
        ))}
        <p className="side-nav-group">Cá nhân</p>
        {onProfile && (
          <button
            type="button"
            className="side-nav-link"
            onClick={() => {
              onPick?.();
              onProfile();
            }}
          >
            <UserRound />
            Thông tin tài khoản
          </button>
        )}
        <button
          type="button"
          className="side-nav-link"
          onClick={() => {
            void (async () => {
              await queryClient.cancelQueries();
              queryClient.clear();
              await supabase.auth.signOut();
              await navigate({ to: "/auth", replace: true });
            })();
          }}
        >
          <LogOut />
          Đăng xuất
        </button>
      </nav>
      <div className="mx-4 mb-5 flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-[11px] text-muted-foreground">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        <span>
          Phiên bản v1.0.0
          <br />
          <span className="font-medium text-emerald-700">Đang hoạt động</span>
        </span>
      </div>
    </div>
  );
}

/** Sidebar layout for every signed-in teacher page (Lớp Học Số style). */
export function TeacherShell({
  current,
  children,
  actions,
  title,
}: {
  current: TeacherNavKey;
  children: ReactNode;
  title?: string;
  /** Replace a sidebar link with an in-page action (used on the dashboard itself). */
  actions?: Partial<Record<TeacherNavKey, () => void>>;
}) {
  const user = useTeacher();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const [profileOpen, setProfileOpen] = useState(false);
  const name = teacherName(user);
  const avatar = user ? displayAvatar(user.user_metadata) : null;
  const openProfile = user ? () => setProfileOpen(true) : undefined;
  return (
    <div className="site-page lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="sticky top-0 hidden h-screen border-r bg-card/80 backdrop-blur lg:block">
        <SideNav current={current} actions={actions} onProfile={openProfile} />
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-[260px] p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SideNav
            current={current}
            actions={actions}
            onPick={() => setOpen(false)}
            onProfile={openProfile}
          />
        </SheetContent>
      </Sheet>
      <div className="flex min-h-screen min-w-0 flex-col">
        <RecordsWaiting />
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-card/85 px-4 backdrop-blur md:px-6">
          <button
            type="button"
            className="rounded-md p-2 hover:bg-muted lg:hidden"
            aria-label="Mở menu"
            onClick={() => setOpen(true)}
          >
            <Menu size={20} />
          </button>
          <div className="lg:hidden">
            <SiteLogo compact />
          </div>
          {user ? <GlobalSearch pages={PAGES} /> : <div className="flex-1" />}
          {user && (
            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 text-sm hover:bg-muted">
                <TeacherAvatar src={avatar} name={name} size={32} />
                <span className="hidden max-w-[180px] truncate font-medium sm:inline">{name}</span>
                <ChevronDown size={14} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>
                  <div className="truncate">{name}</div>
                  <div className="truncate text-xs font-normal text-muted-foreground">
                    {user.email}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setProfileOpen(true)}>
                  <UserRound />
                  Thông tin tài khoản
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    void supabase.auth
                      .signOut()
                      .then(() => navigate({ to: "/auth", replace: true }));
                  }}
                >
                  <LogOut />
                  Đăng xuất
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </header>
        <main className="flex-1 px-4 py-5 md:px-6">
          {title && <h1 className="site-title mb-4 text-xl md:text-2xl">{title}</h1>}
          {children}
        </main>
        <footer className="flex justify-end px-6 pb-4">
          <AuthorCredit />
        </footer>
        {user && <ProfileDialog user={user} open={profileOpen} onOpenChange={setProfileOpen} />}
      </div>
    </div>
  );
}
