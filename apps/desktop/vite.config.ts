import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // The app CSP refuses data: URLs, so nothing may be inlined.
  build: {
    assetsInlineLimit: 0,
    rollupOptions: { input: ["index.html", "splash.html"] },
  },
  server: { host: "127.0.0.1", port: 1420, strictPort: true },
});
