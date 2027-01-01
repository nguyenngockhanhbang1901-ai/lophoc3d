import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { forgetAll } from "@/lib/remembered";
import latin400 from "@/assets/fonts/be-vietnam-pro-latin-400-normal.woff2?url";
import vietnamese400 from "@/assets/fonts/be-vietnam-pro-vietnamese-400-normal.woff2?url";
import appCss from "../styles.css?url";
import { STANDBY } from "../lib/standby/standby";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { supabase } from '@/integrations/supabase/client';
import { TAB_ALIVE_KEY, TEMP_SESSION_KEY } from '@/lib/session-keys';
import { isOwnerEmail, NOT_OWNER_FLAG } from '@/lib/site-owner';

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Không tìm thấy trang</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Trang này không có hoặc đã được chuyển đi.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Về trang chủ
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Lớp Học Số" },
      { name: "description", content: "Lớp học hình học không gian tương tác" },
      { name: "author", content: "Lovable" },
      { property: "og:title", content: "Hình học 3D" },
      { property: "og:description", content: "Lớp học hình học không gian tương tác" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
      // the standby copy must not turn up in searches beside the live site
      ...(STANDBY ? [{ name: "robots", content: "noindex" }] : []),
    ],
    links: [
      // the two files the first screen needs, asked for before the stylesheet is read
      ...[latin400, vietnamese400].map((href) => ({
        rel: "preload",
        as: "font" as const,
        type: "font/woff2",
        href,
        crossOrigin: "anonymous" as const,
      })),
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <HeadContent />
      </head>
      <body>
        {STANDBY && (
          <p className="pointer-events-none fixed bottom-1 left-1 z-50 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-950">
            Web dự phòng, chưa dùng chính thức
          </p>
        )}
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  useEffect(() => {
    // "Ghi nhớ đăng nhập" left unticked: a teacher session lasts only while that browser tab stays open.
    try {
      if (window.localStorage.getItem(TEMP_SESSION_KEY) && !window.sessionStorage.getItem(TAB_ALIVE_KEY)) {
        window.localStorage.removeItem(TEMP_SESSION_KEY);
        void supabase.auth.signOut();
      }
    } catch {
      // storage unavailable: keep the session
    }
  }, []);
  useEffect(() => {
    // Personal website: any signed-in account that is not the owner is signed out at once.
    const guard = (email: string | undefined) => {
      if (!email || isOwnerEmail(email)) return;
      try { window.sessionStorage.setItem(NOT_OWNER_FLAG, '1'); } catch { /* storage unavailable */ }
      void supabase.auth.signOut().then(() => { if (window.location.pathname !== '/auth') window.location.assign('/auth'); });
    };
    void supabase.auth.getSession().then(({ data: s }) => guard(s.session?.user.email));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'INITIAL_SESSION') guard(session?.user.email);
      if (event === 'SIGNED_OUT') forgetAll();
      if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT' && event !== 'USER_UPDATED') return;
      void router.invalidate();
      window.dispatchEvent(new Event('classroom-auth-changed'));
      if (event !== 'SIGNED_OUT') void queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
