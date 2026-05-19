import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 70,
        statements: 80,
      },
      exclude: [
        "src/vite-env.d.ts",
        "src/main.tsx",
        "src/test/**",
        "**/*.worker.ts",
        "**/workers/**",
      ],
    },
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
});
