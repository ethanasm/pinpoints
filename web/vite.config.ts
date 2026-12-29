import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  publicDir: "public",
  server: { port: 5173, fs: { allow: [".."] } },
  preview: { port: 4173 },
  build: { outDir: "dist", emptyOutDir: true },
});
