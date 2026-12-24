import { beforeEach, describe, expect, it, vi } from "vitest";
import { newPaper } from "./marking";

const files = new Map<string, string>();
/** jsdom's Blob has no text() */
const textOf = (b: Blob) =>
  new Promise<string>((done) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result));
    r.readAsText(b);
  });
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: {
      getBucket: async () => ({ data: { id: "x" } }),
      from: () => ({
        upload: async (p: string, b: Blob) => (files.set(p, await textOf(b)), { error: null }),
        download: async (p: string) => ({
          data: files.has(p) ? { text: async () => files.get(p)! } : null,
        }),
        list: async (f: string) => ({
          data: [...files.keys()]
            .filter((k) => k.startsWith(`${f}/`))
            .map((k) => ({ name: k.slice(f.length + 1) })),
        }),
        createSignedUrls: async (l: string[]) => ({
          data: l.map((path) => ({ path, signedUrl: `s:${path}` })),
        }),
        createSignedUploadUrl: async () => ({ data: { token: "t" }, error: null }),
        remove: async (l: string[]) => (l.forEach((p) => files.delete(p)), { error: null }),
      }),
    },
  },
}));
const O = "owner";
const PID = "aaaaaaaa-0000-4000-8000-000000000001";
const job = { title: "Cuối kì", classId: null, wishes: "", model: "careful" as const, sheets: [] };

describe("marking jobs in storage", () => {
  beforeEach(() => files.clear());
  it("keeps, reads and removes a job with its papers", async () => {
    const m = await import("./marking.server");
    const { id } = await m.create(O, job);
    const [slot] = await m.photoSlots(O, id, PID, 1);
    files.set(slot!.path, "jpg");
    await m.savePaper(O, id, newPaper(PID, [{ path: slot!.path, w: 10, h: 10 }], 5));
    const r = await m.read(O, id);
    expect(r.papers).toHaveLength(1);
    expect(r.urls[slot!.path]).toBe(`s:${slot!.path}`);
    await m.saveJob(O, id, { ...job, title: "Tên mới" });
    expect((await m.listOf(O))[0]!.title).toBe("Tên mới");
    expect(await m.remove(O, id)).toEqual([]);
    expect([...files.keys()]).toEqual([`${O}/list.json`]);
  });
  it("another teacher's job and photos stay out of reach", async () => {
    const m = await import("./marking.server");
    const { id } = await m.create(O, job);
    await expect(m.read("other", id)).rejects.toThrow();
    await expect(
      m.savePaper(O, id, newPaper(PID, [{ path: `other/${id}/img/a.jpg`, w: 1, h: 1 }], 1)),
    ).rejects.toThrow();
  });
  it("joining papers keeps the photos", async () => {
    const m = await import("./marking.server");
    const { id } = await m.create(O, job);
    const path = `${O}/${id}/img/x.jpg`;
    files.set(path, "jpg");
    await m.savePaper(O, id, newPaper(PID, [{ path, w: 1, h: 1 }], 1));
    await m.removePaper(O, id, PID, true);
    expect(files.has(path)).toBe(true);
    expect((await m.read(O, id)).papers).toEqual([]);
  });
});
