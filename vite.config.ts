import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  base: process.env.PUBLIC_BASE || "/",
  build: { target: "es2022", sourcemap: false, copyPublicDir: mode !== "test" },
  worker: { format: "es" },
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    allowedHosts: ["966c-38-25-30-99.ngrok-free.app"],
  },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
}));