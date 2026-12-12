
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,

  server: {
    port: 1420,
    strictPort: true,

    // Prevent Vite from watching Rust build files.
    watch: {
      ignored: [
        "**/src-tauri/target/**",
          "**/node_modules/**",
          "**/.vs/**"
      ]
    }
  },

  envPrefix: ["VITE_", "TAURI_"],

  build: {
    target: ["es2021", "chrome100", "safari13"],
    minify: "esbuild"
  }
});
