import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { NewOfflineTest } from "./offline.server";

let db: FakeDb;
const removed: string[] = [];
const files = new Map<string, string>();
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: {
      getBucket: async () => ({ data: { id: "offline-tests" } }),
      createBucket: async () => ({ error: null }),
      from: () => ({
        createSignedUploadUrl: async (path: string) => ({
          data: { path, token: `tok-${path}`, signedUrl: `https://up/${path}` },
          error: null,
        }),
        copy: async (a: string, b: string) => {
          if (files.has(b)) return { error: { message: "The resource already exists" } };
          files.set(b, files.get(a) ?? "");
          return { error: null };
        },
        download: async (p: string) => ({
          data: files.has(p)
            ? { text: async () => files.get(p)!, size: files.get(p)!.length }
            : null,
        }),
        upload: async (p: string, d: { text: () => Promise<string> }) => {
          files.set(p, await d.text());
          return { error: null };
        },
        remove: async (paths: string[]) => {
          removed.push(...paths);
          return { error: null };
        },
        createSignedUrls: async (paths: string[]) => ({
          data: paths.map((path) => ({ path, signedUrl: `https://signed/${path}` })),
        }),
      }),
    },
  },
}));

const m = await import("./offline.server");

const OWNER = "aaaaaaaa-0000-4000-8000-000000000000";
const OTHER = "ffffffff-0000-4000-8000-000000000000";
const CLASS = "eeeeeeee-0000-4000-8000-000000000000";
const CLASS2 = "dddddddd-0000-4000-8000-000000000000";
const S1 = { id: "c1c1c1c1-0000-4000-8000-000000000000", class_id: CLASS };
const S2 = { id: "c2c2c2c2-0000-4000-8000-000000000000", class_id: CLASS };
const S3 = { id: "c3c3c3c3-0000-4000-8000-000000000000", class_id: CLASS };
const OUT = { id: "c9c9c9c9-0000-4000-8000-000000000000", class_id: CLASS2 };

beforeEach(() => {
  db = new FakeDb();
  removed.length = 0;
  files.clear();
  db.rows("exam_classes").push(
    { id: CLASS, owner_id: OWNER, name: "11C1" },
    { id: CLASS2, owner_id: OWNER, name: "11A1" },
  );
  db.rows("exam_students").push(
    { ...S1, full_name: "Trần Thị Bình" },
    { ...S2, full_name: "Nguyễn Văn An" },
    { ...S3, full_name: "Lê Gia Hạo" },
    { ...OUT, full_name: "Học Sinh Khác" },
  );
});

const input = (over: Partial<NewOfflineTest> = {}): NewOfflineTest => ({
  classId: CLASS,
  title: "Kiểm tra 15 phút lần 2",
  subject: "Toán",
  testDate: "2026-12-09",
  releaseAt: null,
  papers: [
    { studentId: S1, pages: 2, score: 8.5 },
    { studentId: S2, pages: 1, score: null },
  ].map((p) => ({ ...p, studentId: p.studentId.id })),
  ...over,
});

describe("Chấm điểm & trả bài (server)", () => {
  it("labels: every student of the class with their QR text, ABC by given name", async () => {
    const r = await m.classQrRoster(OWNER, CLASS);
    expect(r.className).toBe("11C1");
    expect(r.students.map((s) => s.fullName)).toEqual([
      "Nguyễn Văn An",
      "Trần Thị Bình",
      "Lê Gia Hạo",
    ]);
    expect(r.students[0]!.qr).toBe("LHS1.C2C2C2C2000040008000000000000000");
    await expect(m.classQrRoster(OTHER, CLASS)).rejects.toThrow("Không tìm thấy lớp");
  });

  it("saves a test, hands out one upload link per student, and shows the papers once sent", async () => {
    const { testId, uploads } = await m.createOfflineTest(OWNER, input());
    expect(uploads).toEqual([
      {
        studentId: S1.id,
        path: `${OWNER}/${testId}/${S1.id}.pdf`,
        token: `tok-${OWNER}/${testId}/${S1.id}.pdf`,
      },
      {
        studentId: S2.id,
        path: `${OWNER}/${testId}/${S2.id}.pdf`,
        token: `tok-${OWNER}/${testId}/${S2.id}.pdf`,
      },
    ]);
    await m.markUploaded(OWNER, testId, [{ studentId: S1.id, bytes: 1200 }]);
    const d = await m.offlineTestDetail(OWNER, testId);
    expect(d.list.map((p) => [p.fullName, p.pages, p.score, p.uploaded, !!p.url])).toEqual([
      ["Nguyễn Văn An", 1, null, false, false],
      ["Trần Thị Bình", 2, 8.5, true, true],
    ]);
    expect(d.missing.map((s) => s.fullName)).toEqual(["Lê Gia Hạo"]);
    expect((await m.listOfflineTests(OWNER))[0]).toMatchObject({
      id: testId,
      className: "11C1",
      papers: 2,
      releasedAt: null,
    });
  });

  it("refuses a student of another class, two papers for one student, another teacher", async () => {
    await expect(
      m.createOfflineTest(OWNER, input({ papers: [{ studentId: OUT.id, pages: 1, score: 5 }] })),
    ).rejects.toThrow("không thuộc lớp");
    await expect(
      m.createOfflineTest(
        OWNER,
        input({
          papers: [
            { studentId: S1.id, pages: 1, score: 5 },
            { studentId: S1.id, pages: 1, score: 6 },
          ],
        }),
      ),
    ).rejects.toThrow("hai bài");
    await expect(m.createOfflineTest(OTHER, input())).rejects.toThrow("Không tìm thấy lớp");
    const { testId } = await m.createOfflineTest(OWNER, input());
    await expect(m.offlineTestDetail(OTHER, testId)).rejects.toThrow("Không tìm thấy bài kiểm tra");
  });

  it("a student sees only their own paper, only once it is handed back", async () => {
    const { testId } = await m.createOfflineTest(OWNER, input());
    await m.markUploaded(OWNER, testId, [
      { studentId: S1.id, bytes: 1200 },
      { studentId: S2.id, bytes: 900 },
    ]);
    expect(await m.myOfflineTests(S1)).toEqual([]);
    await m.setRelease(OWNER, testId, new Date(Date.now() + 3600_000).toISOString());
    expect(await m.myOfflineTests(S1)).toEqual([]);
    await m.setRelease(OWNER, testId, new Date(Date.now() - 1000).toISOString());
    const mine = await m.myOfflineTests(S1);
    expect(mine).toEqual([
      {
        id: testId,
        title: "Kiểm tra 15 phút lần 2",
        subject: "Toán",
        testDate: "2026-12-09",
        score: 8.5,
        pages: 2,
        url: `https://signed/${OWNER}/${testId}/${S1.id}.pdf`,
      },
    ]);
    expect(await m.myOfflineTests(S3)).toEqual([]);
    // the teacher corrects a mark; taking the test back hides it again
    await m.setPaperScore(OWNER, testId, S1.id, 9);
    expect((await m.myOfflineTests(S1))[0]!.score).toBe(9);
    await m.setRelease(OWNER, testId, null);
    expect(await m.myOfflineTests(S1)).toEqual([]);
  });

  it("deleting a test removes its files too", async () => {
    const { testId } = await m.createOfflineTest(OWNER, input());
    await m.deleteOfflineTest(OWNER, testId);
    expect(removed.filter((x) => !x.endsWith("-goc.pdf"))).toEqual([
      `${OWNER}/${testId}/${S1.id}.pdf`,
      `${OWNER}/${testId}/${S2.id}.pdf`,
    ]);
    expect(await m.listOfflineTests(OWNER)).toEqual([]);
  });
});

describe("correcting on the papers", () => {
  const make = async () => {
    const { testId, uploads } = await m.createOfflineTest(
      OWNER,
      input({
        releaseAt: "2026-12-09T00:00:00Z",
        papers: [{ studentId: S1.id, pages: 1, score: 9 }],
      }),
    );
    files.set(uploads[0]!.path, "goc");
    await m.markUploaded(OWNER, testId, [{ studentId: S1.id, bytes: 3 }]);
    return { testId, path: uploads[0]!.path };
  };
  it("puts the first copy aside once, renews the mark, and can go back", async () => {
    const { testId, path } = await make();
    await m.replacePaper(OWNER, testId, S1.id);
    files.set(path, "sua lan 1");
    await m.paperReplaced(OWNER, testId, S1.id, { score: 9.25, bytes: 9 });
    await m.replacePaper(OWNER, testId, S1.id);
    files.set(path, "sua lan 2");
    expect(files.get(path.replace(".pdf", "-goc.pdf"))).toBe("goc");
    expect((await m.myOfflineTests(S1))[0]!.score).toBe(9.25);
    await m.restorePaper(OWNER, testId, S1.id, 9);
    expect(files.get(path)).toBe("goc");
    expect((await m.myOfflineTests(S1))[0]!.score).toBe(9);
    await expect(m.replacePaper(OTHER, testId, S1.id)).rejects.toThrow();
  });
  it("takes the files off the web and keeps every mark", async () => {
    const { testId, path } = await make();
    await expect(m.removeFiles(OTHER, testId)).rejects.toThrow();
    await m.removeFiles(OWNER, testId);
    expect(removed).toEqual([path, path.replace(".pdf", "-goc.pdf")]);
    expect((await m.offlineTestDetail(OWNER, testId)).list[0]).toMatchObject({
      score: 9,
      gone: true,
      url: null,
    });
    expect((await m.myOfflineTests(S1))[0]).toMatchObject({ score: 9, url: null });
    await expect(m.replacePaper(OWNER, testId, S1.id)).rejects.toThrow("không còn file");
  });
});
