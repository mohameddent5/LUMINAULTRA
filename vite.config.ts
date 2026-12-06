import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";
import { metaImagesPlugin } from "./vite-plugin-meta-images";

export default defineConfig({
  plugins: [
    react(),
    runtimeErrorOverlay(),
    tailwindcss(),
    metaImagesPlugin(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer(),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  // ort loads its wasm loader through a dynamic import. Vite's dependency optimiser rewrites that request, the worker
  // then fails to fetch /ort/ort-wasm-simd-threaded.mjs, and the tooth engine cannot start in the dev server (three
  // fallbacks, all "no available backend found"). Leaving ort out of the optimiser serves the file untouched. Dev only;
  // the build output is unchanged.
  optimizeDeps: { exclude: ["onnxruntime-web"] },
  css: {
    postcss: {
      plugins: [],
    },
  },
  // static test build (GitHub Pages): VITE_BASE=/LUMINAULTRA/ VITE_STATIC=1
  base: process.env.VITE_BASE || "/",
  define: { __BUILD_ID__: JSON.stringify(process.env.BUILD_ID || "dev") },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    rollupOptions: {
      // two entries: the clinic app, and the design page standalone so it opens with no shell, no sign-in and no API
      input: {
        main: path.resolve(import.meta.dirname, "client/index.html"),
        design: path.resolve(import.meta.dirname, "client/design.html"),
      },
    },
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
