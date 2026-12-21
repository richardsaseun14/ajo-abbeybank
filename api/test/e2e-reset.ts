import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { resetDb } from "./db";

// Prepares the test database for the browser journey: latest schema, no rows.
// Refuses to run outside NODE_ENV=test, so it can never wipe the dev database.
if (process.env.NODE_ENV !== "test") throw new Error("e2e-reset only runs with NODE_ENV=test");

const { databaseUrl } = loadConfig();
await runMigrations(databaseUrl);
const { db, pool } = createDb(databaseUrl);
await resetDb(db);
await pool.end();
console.log("Test database ready for the e2e journey");
