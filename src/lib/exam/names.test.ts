import { describe, expect, it } from "vitest";
import { compareByGivenName, personKey } from "./accounts";
import { parseRoster } from "./roster";

describe("personKey", () => {
  it("keeps tone marks, so Hào and Hạo are different students", () => {
    expect(personKey("Nguyễn Nhật Hào")).not.toBe(personKey("Nguyễn Nhật Hạo"));
  });
  it("ignores case, spacing, Unicode form and tone placement", () => {
    expect(personKey("  nguyễn  nhật HÀO ")).toBe(personKey("Nguyễn Nhật Hào"));
    expect(personKey("Nguyễn Nhật Hào".normalize("NFD"))).toBe(personKey("Nguyễn Nhật Hào"));
    expect(personKey("Lê Thị Hoà")).toBe(personKey("Lê Thị Hòa"));
  });
  it("keeps vowel shapes and đ", () => {
    expect(personKey("Trần Đức")).not.toBe(personKey("Trần Dức"));
    expect(personKey("Lê Thị Ân")).not.toBe(personKey("Lê Thị Ăn"));
  });
});

describe("parseRoster duplicates", () => {
  it("accepts Hào and Hạo without birth dates", () => {
    const r = parseRoster([["Họ và tên"], ["Nguyễn Nhật Hào"], ["Nguyễn Nhật Hạo"]]);
    expect(r.problems).toEqual([]);
    expect(r.students.map((s) => s.fullName)).toEqual(["Nguyễn Nhật Hào", "Nguyễn Nhật Hạo"]);
  });
  it("accepts Hạo added later when Hào is already in the class", () => {
    const r = parseRoster(
      [["Họ và tên"], ["Nguyễn Nhật Hạo"]],
      [{ fullName: "Nguyễn Nhật Hào", birthDate: null, studentCode: null }],
    );
    expect(r.problems).toEqual([]);
    expect(r.students).toHaveLength(1);
  });
  it("still refuses the same name twice", () => {
    const r = parseRoster([["Họ và tên"], ["Nguyễn Nhật Hào"], ["nguyễn nhật hào"]]);
    expect(r.students).toHaveLength(1);
    expect(r.problems).toHaveLength(1);
  });
});

describe("compareByGivenName", () => {
  const sorted = (names: string[]) => names.slice().sort(compareByGivenName);
  it("orders by given name, not family name", () => {
    expect(sorted(["Nguyễn Văn Bình", "Trần Thị An", "Lê Minh Cường"])).toEqual([
      "Trần Thị An",
      "Nguyễn Văn Bình",
      "Lê Minh Cường",
    ]);
  });
  it("uses the Vietnamese alphabet (a ă â, d đ, o ô ơ, u ư)", () => {
    expect(sorted(["Lê Đạt", "Lê Dũng", "Lê Ân", "Lê Ánh", "Lê Ơn", "Lê Ông", "Lê Oanh"])).toEqual([
      "Lê Ánh",
      "Lê Ân",
      "Lê Dũng",
      "Lê Đạt",
      "Lê Oanh",
      "Lê Ông",
      "Lê Ơn",
    ]);
  });
  it("puts tones in order ngang, huyền, sắc, hỏi, ngã, nặng; then family names", () => {
    expect(sorted(["A Hạo", "A Hảo", "A Hào", "A Hao", "A Háo", "A Hão"])).toEqual([
      "A Hao",
      "A Hào",
      "A Háo",
      "A Hảo",
      "A Hão",
      "A Hạo",
    ]);
    expect(sorted(["Trần Văn An", "Lê Thị An", "Lê Minh An"])).toEqual([
      "Lê Minh An",
      "Lê Thị An",
      "Trần Văn An",
    ]);
  });
});

describe("parseRoster names typed without marks", () => {
  it("still counts a name typed without marks as the same student", () => {
    const r = parseRoster([["Họ và tên"], ["Nguyễn Nhật Hào"], ["nguyen nhat hao"]]);
    expect(r.students).toHaveLength(1);
    expect(r.problems[0]?.message).toMatch(/dòng 2/);
  });
});
