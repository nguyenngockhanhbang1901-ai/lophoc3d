import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  canWrite,
  cleanValues,
  formSchema,
  missing,
  newForm,
  noteOf,
  reminder,
  stateOf,
} from "./info";

const kept = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async (p: string) => structuredClone(kept.get(p) ?? null),
  writeKept: async (p: string, v: unknown) => void kept.set(p, structuredClone(v)),
  namesKept: async (f: string) =>
    [...kept.keys()].filter((k) => k.startsWith(`${f}/`)).map((k) => k.slice(f.length + 1)),
}));
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => ({}) }));
const { infoLeft, myInfo, saveForm, saveMyInfo } = await import("./info.server");

const form = {
  ...newForm(),
  fields: newForm().fields.filter((x) =>
    ["photo", "gender", "hometown", "father_phone"].includes(x.id),
  ),
};
const s = { id: "s1", class_id: "c", owner_id: "o" };
const PIC = "data:image/jpeg;base64,AAAA";

describe("thu thập thông tin", () => {
  beforeEach(() => kept.clear());
  it("biết em nào chưa nhập, thiếu mục gì", () => {
    expect(noteOf(form, null)).toBe("Chưa nhập thông tin");
    const a = {
      values: { gender: "Nam", hometown: "Cà Mau" },
      photo: null,
      at: "",
      byTeacher: false,
    };
    expect(stateOf(form, a)).toBe("part");
    expect(noteOf(form, a)).toBe("Thiếu: Ảnh chân dung, Số điện thoại cha");
    expect(
      missing(form, { ...a, photo: PIC, values: { ...a.values, father_phone: "123" } }),
    ).toEqual(["Số điện thoại cha"]);
    expect(reminder([{ name: "An", note: "Thiếu: Quê quán" }])).toContain("1. An: thiếu: Quê quán");
  });
  it("giá trị sai bị từ chối, số điện thoại được sửa gọn", () => {
    expect(cleanValues(form, { father_phone: "0912 345 678", gender: "Nữ", la: "x" })).toEqual({
      values: { father_phone: "0912345678", gender: "Nữ" },
      wrong: [],
    });
    expect(cleanValues(form, { gender: "khác" }).wrong).toHaveLength(1);
    expect(
      formSchema.safeParse({ ...form, fields: [form.fields[0], form.fields[0]] }).success,
    ).toBe(false);
  });
  it("học sinh lưu từng phần, giáo viên thấy phần còn thiếu", async () => {
    expect(await myInfo(s)).toBeNull();
    await saveForm("o", "c", form);
    await saveMyInfo(s, { values: { gender: "Nam", hometown: "Cà Mau" } });
    expect((await infoLeft("o", "c", ["s1", "s2"]))!.map((x) => x.state)).toEqual(["part", "none"]);
    const r = await saveMyInfo(s, {
      values: { gender: "Nam", hometown: "Cà Mau", father_phone: "0912345678" },
      photo: { small: PIC, large: PIC },
    });
    expect(r.missing).toEqual([]);
    // the picture stays when only words are saved again
    expect(
      (
        await saveMyInfo(s, {
          values: { gender: "Nam", hometown: "Bạc Liêu", father_phone: "0912345678" },
        })
      ).answer.photo,
    ).toBe(PIC);
    expect((await infoLeft("o", "c", ["s1", "s2"]))!.map((x) => x.id)).toEqual(["s2"]);
  });
  it("hết hạn hoặc đóng phiếu thì không sửa được", async () => {
    expect(canWrite({ ...form, until: "2026-12-26" }, "2026-12-26")).toBe(true);
    expect(canWrite({ ...form, until: "2026-12-25" }, "2026-12-26")).toBe(false);
    await saveForm("o", "c", { ...form, open: false });
    await expect(saveMyInfo(s, { values: { gender: "Nam" } })).rejects.toThrow("hết hạn");
  });
});
