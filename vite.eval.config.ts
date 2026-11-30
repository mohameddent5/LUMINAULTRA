import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

/**
 * Eval-only build: client/eval.html exposes the tooth finder as window.__sam
 * for the frozen dev-set regression (tools/eval/regress_browser.mjs).
 * Build: npx vite build --config vite.eval.config.ts  (output: dist-eval/)
 * Serve dist-eval/ on :5058 and run the regression against it.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  base: "/",
  define: { __BUILD_ID__: JSON.stringify(process.env.BUILD_ID || "eval") },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist-eval"),
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(import.meta.dirname, "client", "eval.html"),
    },
  },
});
