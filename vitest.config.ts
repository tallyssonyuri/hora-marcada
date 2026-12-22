import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], globalSetup: "tests/global-setup.ts", maxWorkers: 4, hookTimeout: 60_000, testTimeout: 20_000 },
});
