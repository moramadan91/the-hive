// Builds the window with sample data into the website, where a script uses it.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  base: "/app/",
  publicDir: false,
  build: {
    // The site CSP refuses data: URLs.
    assetsInlineLimit: 0,
    outDir: "../website/public/app",
    emptyOutDir: true,
    rollupOptions: { input: "tour.html" },
  },
});
