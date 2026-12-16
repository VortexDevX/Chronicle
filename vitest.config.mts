import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", ".next", "dist", "out", "e2e", "android-app"],
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "json-summary"],
      reportsDirectory: "./coverage",
      exclude: [
        "node_modules/**",
        ".next/**",
        "dist/**",
        "out/**",
        "coverage/**",
        "e2e/**",
        "scripts/**",
        "android-app/**",
        "types/**",
        "**/*.css",
        "**/*.{test,spec}.{ts,tsx}",
        "**/*.config.*",
        "**/*.mjs",
        "next-env.d.ts",
      ],
      thresholds: {
        statements: 60,
        branches: 55,
        functions: 60,
        lines: 65,
      },
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
});
