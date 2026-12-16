import { loadConfig } from "../src/config";

// Dependencies for createApp in tests. The database arrives in Task 2.
export function testDeps() {
  return { db: null as unknown, config: loadConfig() };
}
