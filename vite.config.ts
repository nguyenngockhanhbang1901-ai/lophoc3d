// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// The standby copy of the site on Vercel (docs/web-du-phong): its own database, its own flag. Nothing
// here runs when Lovable builds the live site.
const standby = process.env["VERCEL"] === "1";
if (standby) {
  const url = process.env["SUPABASE_URL"] ?? "";
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
  // the .env of this repository is Lovable's: without a database of its own the copy must not exist
  if (!url || !key || /lovable|cidbjmatavkwjeiaoxzy/i.test(url))
    throw new Error("Web dự phòng chưa có cơ sở dữ liệu riêng (SUPABASE_URL).");
  process.env["VITE_SUPABASE_URL"] = url;
  process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = key;
  process.env["VITE_SUPABASE_PROJECT_ID"] = process.env["SUPABASE_PROJECT_REF"] ?? "";
  process.env["VITE_WEB_DU_PHONG"] = "1";
}

export default defineConfig({
  ...(standby && {
    nitro: {
      preset: "vercel",
      vercel: {
        // next to the database (Singapore), the nearest to Việt Nam
        functions: { regions: ["sin1"], maxDuration: 300 },
        // a free database goes to sleep after a week without a question
        config: { version: 3, crons: [{ path: "/api/public/con-song", schedule: "0 22 * * *" }] },
      },
      // the wrapper's types name only Cloudflare; what it is given goes to nitro as it is
    } as { preset: string },
  }),
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
