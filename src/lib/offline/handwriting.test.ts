import { describe, expect, it } from "vitest";
import {
  batches,
  handwrittenMark,
  markValue,
  parseHandwritingReply,
  requestHandwriting,
} from "./handwriting";

describe("Đọc điểm viết tay (pure)", () => {
  it("reads Vietnamese marks and refuses anything outside 0–10", () => {
    expect(markValue(7)).toBe(7);
    expect(markValue("8,5")).toBe(8.5);
    expect(markValue("6.25 điểm")).toBe(6.25);
    expect(markValue("10")).toBe(10);
    expect(markValue(11)).toBeNull();
    expect(markValue(-1)).toBeNull();
    expect(markValue("abc")).toBeNull();
    expect(markValue(null)).toBeNull();
  });

  it("maps the model's JSON (fenced or not) back to picture ids", () => {
    const ids = [4, 9, 12];
    const reply = '```json\n[{"anh":1,"diem":7},{"anh":2,"diem":null},{"anh":3,"diem":"9,5"}]\n```';
    expect(parseHandwritingReply(reply, ids)).toEqual({ 4: 7, 9: null, 12: 9.5 });
    expect(parseHandwritingReply('{"ket_qua":[{"anh":2,"diem":3}]}', ids)).toEqual({
      4: null,
      9: 3,
      12: null,
    });
  });

  it("gives null for everything when the reply is not JSON or has unknown pictures", () => {
    expect(parseHandwritingReply("xin lỗi", [1, 2])).toEqual({ 1: null, 2: null });
    expect(parseHandwritingReply('[{"anh":7,"diem":5}]', [1, 2])).toEqual({ 1: null, 2: null });
  });

  it("splits into batches and takes a paper's first handwritten mark", () => {
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(handwrittenMark([null, 6, 8], 0, 3)).toBe(6);
    expect(handwrittenMark([null, null, 8], 0, 2)).toBeNull();
  });

  it("sends the pictures in order and reports Google's refusal", async () => {
    const image = { id: 3, data: "A".repeat(200) };
    let sent: { contents: { parts: unknown[] }[] } | null = null;
    const ok = await requestHandwriting("k", [image], async (_u, init) => {
      sent = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '[{"anh":1,"diem":8.5}]' }] } }],
        }),
      );
    });
    expect(ok).toEqual({ marks: { 3: 8.5 }, error: "" });
    expect(sent!.contents[0]!.parts).toHaveLength(2);
    const bad = await requestHandwriting(
      "k",
      [image],
      async () =>
        new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 }),
    );
    expect(bad.marks).toEqual({ 3: null });
    expect(bad.error).toMatch(/hạn mức/);
  });
});
