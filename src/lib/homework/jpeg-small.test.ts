import { describe, expect, it } from "vitest";
import { smallJpeg, squareOf } from "./jpeg-small";

// 32 × 16, dark on the left, light on the right, written by another program
const FILE =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAQACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDwqiiigD7VooooA//Z";

describe("a small grey picture of a JPEG", () => {
  it("has the light of each block", () => {
    const s = smallJpeg(Uint8Array.from(atob(FILE), (c) => c.charCodeAt(0)))!;
    expect([s.width, s.height]).toEqual([4, 2]);
    expect([...s.gray].map((v) => Math.round(v / 10))).toEqual([4, 4, 20, 20, 4, 4, 20, 20]);
    const q = squareOf(s, 4);
    expect(q[0]).toBeLessThan(60);
    expect(q[4 * 3]).toBeGreaterThan(180);
  });
  it("tells what is not one, and survives one cut short", () => {
    expect(smallJpeg(new Uint8Array([1, 2, 3]))).toBeNull();
    const whole = Uint8Array.from(atob(FILE), (c) => c.charCodeAt(0));
    expect(() => smallJpeg(whole.subarray(0, whole.length - 6))).not.toThrow();
  });
});
