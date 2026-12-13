import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./", // so the build works from any folder on a static host
  publicDir: false,
  plugins: [react()],
  server: { port: 4190, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true },
});
