import { strFromU8, unzipSync } from "fflate";

/**
 * A .pptx opened in the browser: its files, XML parts by path, relationships and the theme.
 * Only reading; nothing here talks to the network.
 */
export type Xml = Element;

export const kids = (el: Element | null | undefined, name?: string): Element[] =>
  el ? Array.from(el.children).filter((c) => !name || c.localName === name) : [];
export const kid = (el: Element | null | undefined, name: string): Element | undefined =>
  kids(el, name)[0];
/** The first descendant with this local name (any namespace). */
export function find(el: Element | null | undefined, name: string): Element | undefined {
  if (!el) return undefined;
  const w = el.ownerDocument.createTreeWalker(el, 1);
  for (let n = w.nextNode() as Element | null; n; n = w.nextNode() as Element | null)
    if (n.localName === name) return n;
  return undefined;
}
export function findAll(el: Element | null | undefined, name: string): Element[] {
  if (!el) return [];
  const out: Element[] = [];
  const w = el.ownerDocument.createTreeWalker(el, 1);
  for (let n = w.nextNode() as Element | null; n; n = w.nextNode() as Element | null)
    if (n.localName === name) out.push(n);
  return out;
}
/** A path of children: path(el, "spPr", "xfrm", "off") */
export function path(el: Element | null | undefined, ...names: string[]): Element | undefined {
  let cur: Element | undefined = el ?? undefined;
  for (const n of names) cur = kid(cur, n);
  return cur;
}
export const attr = (el: Element | null | undefined, name: string): string | undefined =>
  el?.getAttribute(name) ?? undefined;
export const num = (el: Element | null | undefined, name: string): number | undefined => {
  const v = el?.getAttribute(name);
  if (v === null || v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

export class PptxPackage {
  readonly files: Record<string, Uint8Array>;
  private xml = new Map<string, Document>();
  constructor(bytes: Uint8Array) {
    try {
      this.files = unzipSync(bytes);
    } catch {
      throw new Error("Không mở được file. Hãy chọn file PowerPoint .pptx");
    }
    if (!this.files["ppt/presentation.xml"])
      throw new Error(
        "File này không phải bài trình chiếu .pptx (file .ppt cũ hãy mở bằng PowerPoint và lưu lại thành .pptx)",
      );
  }
  doc(p: string): Document | undefined {
    if (this.xml.has(p)) return this.xml.get(p);
    const raw = this.files[p];
    if (!raw) return undefined;
    const d = new DOMParser().parseFromString(strFromU8(raw), "application/xml");
    this.xml.set(p, d);
    return d;
  }
  /** Relationships of a part: id → { target path, type } */
  rels(part: string): Map<string, { target: string; type: string; external: boolean }> {
    const dir = part.slice(0, part.lastIndexOf("/"));
    const name = part.slice(part.lastIndexOf("/") + 1);
    const d = this.doc(`${dir}/_rels/${name}.rels`);
    const out = new Map<string, { target: string; type: string; external: boolean }>();
    if (!d) return out;
    for (const r of Array.from(d.documentElement.children)) {
      const id = r.getAttribute("Id");
      const t = r.getAttribute("Target");
      if (!id || !t) continue;
      const external = r.getAttribute("TargetMode") === "External";
      out.set(id, {
        target: external ? t : resolvePath(dir, t),
        type: (r.getAttribute("Type") ?? "").split("/").pop() ?? "",
        external,
      });
    }
    return out;
  }
  relOfType(part: string, type: string): string | undefined {
    for (const r of this.rels(part).values()) if (r.type === type) return r.target;
    return undefined;
  }
}

export function resolvePath(dir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = dir.split("/").filter(Boolean);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

export function mimeOf(p: string): string | null {
  const ext = p.slice(p.lastIndexOf(".") + 1).toLowerCase();
  return (
    (
      {
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        gif: "image/gif",
        webp: "image/webp",
        bmp: "image/bmp",
      } as Record<string, string>
    )[ext] ?? null
  );
}
