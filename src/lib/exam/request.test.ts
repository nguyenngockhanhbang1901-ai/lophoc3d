import { describe, expect, it } from "vitest";
import { SlowNetworkError, isNetworkError, withTimeout } from "./request";

describe("withTimeout", () => {
  it("gives up on a request that never answers, passes answers and refusals through", async () => {
    await expect(withTimeout(new Promise(() => undefined), 10)).rejects.toBeInstanceOf(
      SlowNetworkError,
    );
    await expect(withTimeout(Promise.resolve(5), 1000)).resolves.toBe(5);
    await expect(withTimeout(Promise.reject(new Error("Bài đã kết thúc")), 1000)).rejects.toThrow(
      "kết thúc",
    );
  });
  it("tells a lost request from a refused one", () => {
    expect(isNetworkError(new SlowNetworkError())).toBe(true);
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError(new Error("Bài làm đã kết thúc"))).toBe(false);
  });
});
