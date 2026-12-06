/**
 * One file: client/design.html with its JavaScript, its CSS and its worker all inlined, so it opens from file:// on a
 * phone with no server, no assets directory and no second request. The clinic app is not in it and neither are the ONNX
 * models - the design page reads the clinician's strokes and fits a scale, and the detector is not on that path.
 *
 * The worker is bundled separately with esbuild and handed to the page as a blob URL, because a module worker loaded
 * from a file:// URL is blocked and the page would sit at "searching" forever with no error. Nothing in the page source
 * changes; the one expression that constructs the worker is rewritten for this build only.
 *
 * Usage: node script/build-design-single.mjs [outfile]   (default /downloads/design.html)
 */
import { build as esbuild } from "esbuild";
import { build as viteBuild } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import fs from "node:fs/promises";

const root = process.cwd();
const out = process.argv[2] || "/downloads/design.html";
const curatedOnly = process.argv.includes("--no-loader");
const tmp = "/tmp/design-single";

const workerSrc = await esbuild({
  entryPoints: [path.join(root, "client/src/lib/shapeWorker.ts")],
  bundle: true,
  write: false,
  format: "iife",
  target: "es2020",
  minify: true,
  logLevel: "silent",
});
const workerCode = workerSrc.outputFiles[0].text;

const inlineWorker = {
  name: "inline-shape-worker",
  enforce: "pre",
  transform(code, id) {
    if (!id.replace(/\\/g, "/").endsWith("client/src/pages/design-page.tsx")) return null;
    const from = 'new Worker(new URL("../lib/shapeWorker.ts", import.meta.url), { type: "module" })';
    const to = 'new Worker(URL.createObjectURL(new Blob([__SHAPE_WORKER_SRC__], { type: "text/javascript" })))';
    if (!code.includes(from)) throw new Error("worker construction line not found - the page changed, fix this build");
    return { code: code.replace(from, to), map: null };
  },
};

await viteBuild({
  configFile: false,
  root: path.join(root, "client"),
  base: "./",
  define: {
    __SHAPE_WORKER_SRC__: JSON.stringify(workerCode),
    __CURATED_ONLY__: JSON.stringify(curatedOnly),
    __BUILD_ID__: JSON.stringify("design-single"),
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  plugins: [inlineWorker, react(), tailwindcss()],
  // the repo's postcss.config.js loads tailwind as a PostCSS plugin, which Tailwind 4 does not support; the vite plugin
  // above is the supported path, so postcss gets no plugins here (the same override vite.config.ts uses)
  css: { postcss: { plugins: [] } },
  resolve: {
    alias: {
      "@": path.join(root, "client/src"),
      "@shared": path.join(root, "shared"),
      "@assets": path.join(root, "attached_assets"),
    },
  },
  build: {
    outDir: tmp,
    emptyOutDir: true,
    assetsInlineLimit: 100 * 1024 * 1024,
    cssCodeSplit: false,
    modulePreload: false,
    target: "es2020",
    rollupOptions: {
      input: path.join(root, "client/design.html"),
      output: { inlineDynamicImports: true },
    },
  },
  logLevel: "warn",
});

const html = await fs.readFile(path.join(tmp, "design.html"), "utf8");
const files = await fs.readdir(path.join(tmp, "assets")).catch(() => []);
let page = html;
for (const f of files) {
  const full = path.join(tmp, "assets", f);
  const body = await fs.readFile(full, "utf8");
  if (f.endsWith(".css")) {
    // a function replacement, never a string: a `$&` or `$1` inside minified JavaScript is a substitution pattern,
    // and one `$&` in the vendor bundle silently injected `</body>` into the page (found 6 Dec, page would not boot)
    page = page.replace(new RegExp(`<link[^>]*href="[^"]*${f}"[^>]*>`), () => `<style>${body}</style>`);
  } else if (f.endsWith(".js")) {
    page = page.replace(new RegExp(`<script[^>]*src="[^"]*${f}"[^>]*></script>`), "");
    page = page.replace("</body>", () => `<script type="module">${body}</script>\n</body>`);
    // the bundle must survive the splice byte for byte; a mangled build is a page that does not boot
    if (!page.includes(body)) throw new Error("the inlined bundle is not present verbatim in the page");
  }
}
page = page.replace(/<link[^>]*rel="modulepreload"[^>]*>/g, "");
page = page.replace(/ crossorigin/g, "");
await fs.mkdir(path.dirname(path.resolve(out)), { recursive: true });
await fs.writeFile(out, page);

const bytes = Buffer.byteLength(page);
console.log(`mode: ${curatedOnly ? "curated only, no loader" : "with the frame loader"}`);
console.log(`wrote ${out}  ${(bytes / 1024 / 1024).toFixed(2)} MB  (${bytes} bytes)`);
console.log("worker bundle", (Buffer.byteLength(workerCode) / 1024).toFixed(1), "kB");
const leftovers = [...page.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith("data:") && !u.startsWith("#"));
console.log("remaining external references:", leftovers.length ? leftovers : "none");
for (const pat of ["fetch(", "new Worker(", "import(", "assets/"]) {
  const n = page.split(pat).length - 1;
  console.log(`  ${pat} x${n}`);
}
