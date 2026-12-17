import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./test/setup.ts"],
    // Tests share one database, so run files one at a time.
    fileParallelism: false,
    env: {
      NODE_ENV: "test",
      TEST_DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? "postgres://ajo:ajo@localhost:5433/ajo_test",
      SESSION_SECRET: "test-secret-test-secret-test-secret",
      WEB_ORIGIN: "http://localhost:5173",
    },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/server.ts", "src/db/migrations/**"],
    },
  },
});
