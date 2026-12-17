import { runMigrations } from "../src/db/migrate";

// Vitest "globalSetup": runs once before any test file.
// Brings the test database up to the latest schema.
export async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://ajo:ajo@localhost:5433/ajo_test";
  await runMigrations(url);
}
