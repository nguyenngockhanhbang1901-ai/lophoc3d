// Films and GeoGebra activities on a slide. Only their ids are kept, read out of the address the
// teacher pastes, so nothing but YouTube and GeoGebra can ever be opened inside a lesson.
import { z } from "zod";

const second = z.number().int().min(0).max(86_400);
export const videoSchema = z.object({
  id: z.string().regex(/^[\w-]{11}$/),
  start: second.optional(),
  end: second.optional(),
});
export type Video = z.infer<typeof videoSchema>;
export const geogebraSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9]{4,20}$/) });
export type GeoGebra = z.infer<typeof geogebraSchema>;

/** "1:30", "90", "1m30s", "1:02:03" → seconds; null when it is not a time */
export function parseTime(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const parts = /^\d+(:[0-5]?\d){0,2}$/.test(t) ? t.split(":").map(Number) : null;
  if (parts) return parts.reduce((n, p) => n * 60 + p, 0);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  if (!m || !m[0]) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}
export function showTime(s: number | undefined): string {
  if (s === undefined) return "";
  const h = Math.floor(s / 3600);
  const two = (n: number) => String(n).padStart(2, "0");
  return h
    ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
    : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

function address(text: string): URL | null {
  try {
    return new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
  } catch {
    return null;
  }
}

export function readVideo(text: string): Video | null {
  const u = address(text);
  if (!u) return null;
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  const path = u.pathname.split("/").filter(Boolean);
  const id =
    host === "youtu.be"
      ? path[0]
      : host === "youtube.com" || host === "youtube-nocookie.com"
        ? (u.searchParams.get("v") ??
          (["shorts", "embed", "live"].includes(path[0] ?? "") ? path[1] : undefined))
        : undefined;
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const start = parseTime(u.searchParams.get("t") ?? u.searchParams.get("start") ?? "");
  return { id, ...(start ? { start } : {}) };
}
export const videoAddress = (v: Video) => `https://youtu.be/${v.id}`;
export function videoFrame(v: Video): string {
  const q = new URLSearchParams({ rel: "0", playsinline: "1" });
  if (v.start) q.set("start", String(v.start));
  if (v.end) q.set("end", String(v.end));
  return `https://www.youtube-nocookie.com/embed/${v.id}?${q}`;
}
export const videoPicture = (v: Video) => `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`;

export function readGeoGebra(text: string): GeoGebra | null {
  const t = text.trim();
  if (/^[a-z0-9]{8}$/i.test(t)) return { id: t };
  const u = address(t);
  if (!u || !/(^|\.)geogebra\.org$/.test(u.hostname)) {
    return /(^|\.)ggbm\.at$/.test(u?.hostname ?? "") ? valid(u!.pathname.split("/")[1]) : null;
  }
  const path = u.pathname.split("/").filter(Boolean);
  const at = path.findIndex((p) =>
    ["m", "id", "classic", "calculator", "graphing", "geometry", "3d", "suite"].includes(p),
  );
  return valid(path[at + 1] === "id" ? path[at + 2] : at >= 0 ? path[at + 1] : undefined);
}
const valid = (id: string | undefined): GeoGebra | null =>
  id && /^[A-Za-z0-9]{4,20}$/.test(id) ? { id } : null;
export const geogebraAddress = (g: GeoGebra) => `https://www.geogebra.org/m/${g.id}`;
export const geogebraFrame = (g: GeoGebra, w: number, h: number) =>
  `https://www.geogebra.org/material/iframe/id/${g.id}/width/${Math.round(w)}/height/${Math.round(h)}/border/ffffff/sfsb/true/smb/false/stb/false/stbh/false/ai/false/asb/false/sri/true/rc/false/ld/false/sdz/true/ctl/false`;
