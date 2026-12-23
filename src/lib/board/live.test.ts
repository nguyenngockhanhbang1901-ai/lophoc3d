import { expect, it } from "vitest";
import { newReader, newSigner } from "./live";

it("takes the teacher's messages once and nobody else's", async () => {
  const teacher = await newSigner();
  const stranger = await newSigner();
  const read = await newReader(teacher.pub);
  const m = { k: "at", q: "2", page: 1, pages: 1 } as const;
  const e = await teacher.seal(m);
  expect(await read(await stranger.seal(m))).toBeNull();
  expect(await read({ ...e, t: '{"k":"end"}' })).toBeNull();
  expect(await read(e)).toEqual(m);
  expect(await read(e)).toBeNull();
  expect(await read("x")).toBeNull();
});
