import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { forgetAll, useRemembered } from "./remembered";

it("shows last time's answer at once and then the fresh one", async () => {
  let n = 0;
  const load = async () => ++n;
  const a = renderHook(() => useRemembered("k", load));
  expect(a.result.current).toMatchObject({ data: null, busy: true });
  await waitFor(() => expect(a.result.current.data).toBe(1));
  a.unmount();
  const b = renderHook(() => useRemembered("k", load));
  expect(b.result.current).toMatchObject({ data: 1, busy: true });
  await waitFor(() => expect(b.result.current).toMatchObject({ data: 2, busy: false }));
  b.unmount();
  forgetAll();
  const c = renderHook(() => useRemembered("k", load));
  expect(c.result.current.data).toBeNull();
  await waitFor(() => expect(c.result.current.data).toBe(3));
});
it("keeps only the answer to the newest question, and says what went wrong", async () => {
  const waits: Record<string, (v: string) => void> = {};
  const h = renderHook(
    ({ k }) => useRemembered(k, () => new Promise<string>((ok) => (waits[k] = ok))),
    { initialProps: { k: "a" } },
  );
  h.rerender({ k: "b" });
  await act(async () => waits["b"]!("B"));
  await act(async () => waits["a"]!("A"));
  expect(h.result.current.data).toBe("B");
  const bad = renderHook(() => useRemembered("x", () => Promise.reject(new Error("Mất mạng"))));
  await waitFor(() => expect(bad.result.current.error).toBe("Mất mạng"));
});
