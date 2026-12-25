// Some hosts send .gz files already unpacked (Content-Encoding: gzip); TeX expects them packed.
const load = self.fetch.bind(self);
self.fetch = async (input, init) => {
  const response = await load(input, init);
  const url = typeof input === "string" ? input : input.url || String(input);
  if (!response.ok || !/\.gz(\?|$)/.test(url)) return response;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return new Response(bytes);
  // a page instead of the file: there is no such file
  if (/text\/html/.test(response.headers.get("content-type") || ""))
    return new Response(null, { status: 404 });
  return new Response(new Response(bytes).body.pipeThrough(new CompressionStream("gzip")));
};
importScripts("run-tex.js");
