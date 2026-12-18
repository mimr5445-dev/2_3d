import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * The Android bundle deliberately reuses the existing React studio components.
 * Only Next's two client navigation imports are replaced with tiny hash-router
 * shims; the engine, scenes, styling and studio behavior remain shared with web.
 */
export default defineConfig({
  root: "mobile",
  base: "./",
  publicDir: fromRoot("./public"),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: "@", replacement: fromRoot("./src") },
      { find: /^next\/link$/, replacement: fromRoot("./mobile/src/nextLink.tsx") },
      {
        find: /^next\/navigation$/,
        replacement: fromRoot("./mobile/src/nextNavigation.ts"),
      },
    ],
  },
  build: {
    outDir: fromRoot("./mobile-dist"),
    emptyOutDir: true,
    target: "es2020",
    chunkSizeWarningLimit: 1800,
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
  },
});
