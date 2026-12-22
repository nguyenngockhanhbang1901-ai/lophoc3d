import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { inAppBrowser } from "@/lib/exam/anticheat";

vi.mock("@/components/site/brand", () => ({ SiteLogo: () => null, AuthorCredit: () => null }));
const { RealBrowser, chromeLink } = await import("./RealBrowser");

const ZALO =
  "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Version/4.0 Chrome/159.0 Mobile Safari/537.36 Zalo android/26";
describe("only real browsers", () => {
  it("knows chat apps from browsers", () => {
    expect(inAppBrowser(ZALO)).toBe("Zalo");
    expect(inAppBrowser("Mozilla/5.0 (iPhone) Mobile/15E148 [FBAN/FBIOS;FBAV/500]")).toBe(
      "Facebook",
    );
    for (const ok of [
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/451.3 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36 Edg/159.0",
    ])
      expect(inAppBrowser(ok)).toBeNull();
  });
  it("offers Chrome on Android, and the link to copy", () => {
    render(<RealBrowser app="Zalo" userAgent={ZALO} />);
    const a = screen.getByRole("link", { name: /Mở bằng Chrome/ });
    expect(a.getAttribute("href")).toContain("package=com.android.chrome");
    expect(screen.getByRole("button", { name: /Chép link/ })).toBeTruthy();
    expect(chromeLink("https://lophoc3d.lovable.app/hoc-sinh")).toMatch(
      /^intent:\/\/lophoc3d\.lovable\.app\/hoc-sinh#Intent;scheme=https;/,
    );
  });
});
