import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The API runs in Docker on port 3000. Proxying /api keeps the browser on one
// origin, so the session cookie needs no CORS and no cross-site exception.
// 127.0.0.1 and not "localhost": on Windows that name resolves to ::1 first,
// where Docker's published port may not answer.
const apiTarget = process.env.API_URL ?? "http://127.0.0.1:3000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": { target: apiTarget, changeOrigin: false } },
    // Inside the Compose `web` service the source is a folder mounted from the
    // host. On Windows and macOS an edit made on the host raises no file event
    // in the container, and Vite would keep serving the module it compiled
    // before: the browser check then passes against old code. Polling costs
    // CPU, so it is on only where it is needed.
    watch: process.env.VITE_WATCH_POLLING ? { usePolling: true, interval: 500 } : undefined,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
