/// <reference types="vitest" />
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/network_routing_scientific/", // GitHub Pages project path
  build: {
    chunkSizeWarningLimit: 600, // recharts alone is ~510 kB minified
    rollupOptions: {
      output: { manualChunks: { recharts: ["recharts"], react: ["react", "react-dom"] } },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 60_000,
  },
});
