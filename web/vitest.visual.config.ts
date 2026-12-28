import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

// Browsers live inside the repo (nothing installed outside it).
process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(__dirname, "../.local/ms-playwright");

export default defineConfig({
  test: {
    include: ["tests/visual/**/*.test.ts"],
    globalSetup: ["tests/visual/global-setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    reporters: ["verbose"],
  },
});
