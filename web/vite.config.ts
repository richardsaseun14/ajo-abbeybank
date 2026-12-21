import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    // The browser only ever talks to this server. Requests to /api are passed
    // on to the API, so the session cookie belongs to this origin: same-site,
    // never a third-party cookie that browsers block.
    // API_URL lets the e2e journey point at its own API on another port.
    proxy: { "/api": process.env.API_URL ?? "http://localhost:4000" },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    // Playwright runs the browser journeys in e2e/, not Vitest.
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
});
