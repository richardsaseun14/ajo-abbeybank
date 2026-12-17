import type { AppDeps } from "../src/app";
import { loadConfig, type Config } from "../src/config";
import { createTestDb } from "./db";

/** Everything createApp needs, wired to the test database. */
export function testDeps(config: Partial<Config> = {}): AppDeps {
  return { ...createTestDb(), config: { ...loadConfig(), ...config } };
}
