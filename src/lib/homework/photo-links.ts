// Links to homework photos. Each answer of the server signs new ones, and a browser keeps a picture
// under its link: with a new link every time the same photo is downloaded again. So for a while a
// photo keeps the link it was first shown with. No imports: used by the server too.

interface Linked {
  id: string;
  url: string;
  small?: string | undefined;
}

/** The server signs links for two hours; the browser keeps a photo for one. */
export const LINK_SECONDS = 2 * 3600;
const KEEP_MS = 50 * 60_000;
const known = new Map<string, { url: string; small: string | undefined; at: number }>();

export function sameLinks<T extends Linked>(photos: readonly T[], now = Date.now()): T[] {
  if (known.size > 5000) known.clear();
  return photos.map((p) => {
    const had = known.get(p.id);
    if (had && now - had.at < KEEP_MS)
      return { ...p, url: had.url, ...(had.small ? { small: had.small } : {}) };
    if (p.url) known.set(p.id, { url: p.url, small: p.small, at: now });
    return p;
  });
}

/**
 * A photo sent with a small copy says so in its name, so no column is needed:
 * …/<id>-co-nho.jpg has …/<id>-nho.jpg beside it. Null for the older ones.
 */
export const smallOf = (path: string): string | null =>
  /-co-nho\.\w+$/.test(path) ? path.replace(/-co-nho\.\w+$/, "-nho.jpg") : null;
/** The files of these photos, small copies too. */
export const withSmall = (paths: readonly string[]): string[] =>
  paths.flatMap((p) => [p, smallOf(p) ?? []].flat());
