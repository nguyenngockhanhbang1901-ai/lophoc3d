import { describe, expect, it } from "vitest";
import {
  displayAvatar,
  displayName,
  displayNameProblem,
  initialOf,
  NO_AVATAR,
} from "./teacher-profile";

const google = { full_name: "Bang Nguyen", avatar_url: "https://lh3.googleusercontent.com/a/x" };

describe("teacher profile", () => {
  it("prefers the teacher's own name over the Google name", () => {
    expect(displayName(google, "a@b.c")).toBe("Bang Nguyen");
    expect(displayName({ ...google, display_name: "Cô Khánh Băng" }, "a@b.c")).toBe(
      "Cô Khánh Băng",
    );
    expect(displayName({ ...google, display_name: null }, "a@b.c")).toBe("Bang Nguyen");
    expect(displayName({}, "thay.a@gmail.com")).toBe("thay.a");
  });
  it("uses the uploaded avatar, the Google photo, or none", () => {
    expect(displayAvatar(google)).toBe(google.avatar_url);
    expect(displayAvatar({ ...google, avatar_custom: "https://x.supabase.co/a.jpg" })).toBe(
      "https://x.supabase.co/a.jpg",
    );
    expect(displayAvatar({ ...google, avatar_custom: NO_AVATAR })).toBeNull();
    expect(displayAvatar({ ...google, avatar_custom: "javascript:alert(1)" })).toBe(
      google.avatar_url,
    );
  });
  it("takes the initial from the given name and checks the length", () => {
    expect(initialOf("Nguyễn Ngọc Khánh Băng")).toBe("B");
    expect(displayNameProblem("   ")).toBeTruthy();
    expect(displayNameProblem("x".repeat(61))).toBeTruthy();
    expect(displayNameProblem("Cô Băng")).toBeNull();
  });
});
