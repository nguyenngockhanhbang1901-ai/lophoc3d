import { isStandby } from "./standby";

/**
 * Vercel's Supabase connection names the server's key differently from Lovable. Called before
 * anything else on the server (a bare import would be dropped: the package has no side effects);
 * does nothing on Lovable.
 */
export function readHostKeys(): void {
  if (typeof process === "undefined" || !isStandby()) return;
  const key = process.env["SUPABASE_SECRET_KEY"];
  if (key && !process.env["SUPABASE_SERVICE_ROLE_KEY"])
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = key;
}
