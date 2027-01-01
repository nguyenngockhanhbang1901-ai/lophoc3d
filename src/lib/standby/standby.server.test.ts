import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const admin = {
  listUsers: vi.fn(),
  deleteUser: vi.fn(),
  createUser: vi.fn(),
};
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { auth: { admin }, storage: {} },
}));
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => ({ rpc }), passwordKey: () => "k" }));
const m = await import("./standby.server");

const EMAIL = "nguyenngockhanhbang1901@gmail.com";
const ask = { code: "mot-ma-that-dai", email: EMAIL, password: "12345678", ids: ["id-cu"] };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("VITE_WEB_DU_PHONG", "1");
  vi.stubEnv("SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("MA_THIET_LAP", "mot-ma-that-dai");
  admin.listUsers.mockResolvedValue({ data: { users: [] }, error: null });
  admin.createUser.mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("only on the standby site", () => {
  it("does nothing on the live site, nor on a database of Lovable's", async () => {
    vi.stubEnv("VITE_WEB_DU_PHONG", "");
    await expect(m.wipe()).rejects.toThrow(/web dự phòng/);
    await expect(m.makeTeacher(ask)).rejects.toThrow(/web dự phòng/);
    await expect(m.putRows("lessons", [{}])).rejects.toThrow(/web dự phòng/);
    vi.stubEnv("VITE_WEB_DU_PHONG", "1");
    vi.stubEnv("SUPABASE_URL", "https://x-prod.lovable.cloud");
    await expect(m.wipe()).rejects.toThrow(/web dự phòng/);
    expect(rpc).not.toHaveBeenCalled();
    expect(admin.createUser).not.toHaveBeenCalled();
  });
});

describe("the teacher's account", () => {
  it("is made with the id of the live site", async () => {
    await m.makeTeacher(ask);
    expect(admin.createUser).toHaveBeenCalledWith({
      id: "id-cu",
      email: EMAIL,
      password: "12345678",
      email_confirm: true,
    });
  });
  it("makes the site's other account too when the copy holds rows of it", async () => {
    await m.makeTeacher({ ...ask, ids: ["id-cu", "id-hai"] });
    expect(admin.createUser).toHaveBeenCalledTimes(2);
    const second = admin.createUser.mock.calls[1]![0] as { id: string; email: string };
    expect(second.id).toBe("id-hai");
    expect(second.email).not.toBe(EMAIL);
  });
  it("needs the code, and a code that is long enough", async () => {
    await expect(m.makeTeacher({ ...ask, code: "sai" })).rejects.toThrow(/không đúng/);
    vi.stubEnv("MA_THIET_LAP", "ngan");
    await expect(m.makeTeacher({ ...ask, code: "ngan" })).rejects.toThrow(/MA_THIET_LAP/);
    vi.stubEnv("MA_THIET_LAP", "");
    await expect(m.makeTeacher({ ...ask, code: "" })).rejects.toThrow(/MA_THIET_LAP/);
    expect(admin.createUser).not.toHaveBeenCalled();
  });
  it("is for the owner only, and never changes one that is there", async () => {
    await expect(m.makeTeacher({ ...ask, email: "ai-do@gmail.com" })).rejects.toThrow();
    admin.listUsers.mockResolvedValue({
      data: { users: [{ id: "x", email: EMAIL, email_confirmed_at: "2027" }] },
      error: null,
    });
    await expect(m.makeTeacher(ask)).rejects.toThrow(/đã có/);
    expect(admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.createUser).not.toHaveBeenCalled();
  });
  it("takes the place of a sign-up nobody confirmed", async () => {
    admin.listUsers.mockResolvedValue({
      data: { users: [{ id: "x", email: EMAIL }] },
      error: null,
    });
    await m.makeTeacher(ask);
    expect(admin.deleteUser).toHaveBeenCalledWith("x");
    expect(admin.createUser).toHaveBeenCalledTimes(1);
  });
});

it("never puts back phones and sign-ins of the live site", async () => {
  await expect(m.putRows("exam_devices", [{}])).rejects.toThrow(/không nạp/);
  rpc.mockResolvedValue({ data: 2, error: null });
  expect(await m.putRows("lessons", [{}, {}])).toBe(2);
});
