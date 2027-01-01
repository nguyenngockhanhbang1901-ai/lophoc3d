import { expect, it } from "vitest";
import { LINK_SECONDS, sameLinks, smallOf, withSmall } from "./photo-links";

it("keeps the link a photo was first shown with, until it gets old", () => {
  const t = 1_000_000;
  const first = sameLinks(
    [
      { id: "a", url: "u1", small: "s1" },
      { id: "b", url: "v1" },
    ],
    t,
  );
  expect(first[0]).toMatchObject({ url: "u1", small: "s1" });
  const again = sameLinks(
    [
      { id: "a", url: "u2", small: "s2", old: true },
      { id: "c", url: "w" },
    ],
    t + 40 * 60_000,
  );
  expect(again).toEqual([
    { id: "a", url: "u1", small: "s1", old: true },
    { id: "c", url: "w" },
  ]);
  const later = t + 51 * 60_000;
  expect(sameLinks([{ id: "a", url: "u3", small: "s3" }], later)[0]!.url).toBe("u3");
  // a kept link still works for more than an hour after it is shown again
  expect(LINK_SECONDS * 1000 - 50 * 60_000).toBeGreaterThan(3600_000);
});

it("tells the small copy from the name", () => {
  expect(smallOf("o/h/s/q/1.jpg")).toBeNull();
  expect(smallOf("o/h/s/q/1-co-nho.png")).toBe("o/h/s/q/1-nho.jpg");
  expect(withSmall(["a.jpg", "b-co-nho.jpg"])).toEqual(["a.jpg", "b-co-nho.jpg", "b-nho.jpg"]);
});
