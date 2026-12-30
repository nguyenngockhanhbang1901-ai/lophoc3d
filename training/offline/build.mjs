// node training/offline/build.mjs → public/doc-chu-du-phong.html (one file, opened without the site)
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
const here = new URL(".", import.meta.url);
const r = await build({
  entryPoints: [new URL("main.ts", here).pathname],
  bundle: true,
  format: "esm",
  minify: true,
  write: false,
  target: "es2022",
  alias: { "@": new URL("../../src", here).pathname },
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const page = readFileSync(new URL("page.html", here), "utf8").replace("/*SCRIPT*/", () => js);
writeFileSync(new URL("../../public/doc-chu-du-phong.html", here), page);
console.log("public/doc-chu-du-phong.html", page.length, "bytes");
