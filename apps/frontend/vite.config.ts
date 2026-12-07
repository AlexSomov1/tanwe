import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    // Telegram opens Mini Apps over HTTPS; when testing on-device via a
    // tunnel (ngrok/cloudflared) this just needs to be reachable, host
    // checking is relaxed for that case.
    host: true,
    allowedHosts: true,
  },
});
