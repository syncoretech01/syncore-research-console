import { defineConfig } from "vitest/config";
import path from "node:path";

// Unit tests for the pure lib layer. Node environment (these functions touch no
// DOM). The `@` alias mirrors tsconfig so tests import modules the same way the
// app does.
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
