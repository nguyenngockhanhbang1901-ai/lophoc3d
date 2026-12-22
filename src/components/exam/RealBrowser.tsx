// Shown instead of the student page inside a chat or social app: exams are done in Chrome or
// Safari, where the page keeps what the student did.
import { useState } from "react";
import { Compass, Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthorCredit, SiteLogo } from "@/components/site/brand";

/** Android opens this straight in Chrome (or offers the installed browsers). */
export function chromeLink(href: string): string {
  const url = new URL(href);
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.replace(":", "")};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent("https://play.google.com/store/apps/details?id=com.android.chrome")};end`;
}

export function RealBrowser({ app, userAgent }: { app: string; userAgent: string }) {
  const [copied, setCopied] = useState(false);
  const ios = /iPhone|iPad|iPod/i.test(userAgent);
  const link = window.location.origin + "/hoc-sinh";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const box = document.createElement("textarea");
      box.value = link;
      document.body.appendChild(box);
      box.select();
      document.execCommand("copy");
      box.remove();
    }
    setCopied(true);
  };
  return (
    <div className="site-page grid min-h-screen place-items-center px-4 py-8">
      <div className="grid w-full max-w-md gap-4 rounded-2xl border bg-card p-6 text-center shadow-sm">
        <SiteLogo compact className="mx-auto" />
        <Compass className="mx-auto text-primary" size={44} />
        <h1 className="text-xl font-semibold">
          Hãy mở bằng {ios ? "Safari hoặc Chrome" : "Chrome"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Em đang mở trang này bên trong {app}. Em cần mở bằng{" "}
          {ios ? "Safari hoặc Chrome" : "Chrome"} rồi mới đăng nhập và làm bài được.
        </p>
        {!ios && (
          <Button asChild size="lg">
            <a href={chromeLink(link)}>
              <ExternalLink />
              Mở bằng Chrome
            </a>
          </Button>
        )}
        <Button
          size={ios ? "lg" : "default"}
          variant={ios ? "default" : "outline"}
          onClick={() => void copy()}
        >
          <Copy />
          {copied ? "Đã chép link" : "Chép link"}
        </Button>
        <ol className="list-decimal space-y-1 pl-5 text-left text-sm">
          <li>Bấm “Chép link”.</li>
          <li>Ra màn hình chính, mở {ios ? "Safari hoặc Chrome" : "Chrome"}.</li>
          <li>Bấm vào ô địa chỉ, dán link rồi mở.</li>
          <li>Đăng nhập bằng tài khoản của em.</li>
        </ol>
        <p className="break-all rounded bg-muted p-2 font-mono text-xs">{link}</p>
        <AuthorCredit />
      </div>
    </div>
  );
}
