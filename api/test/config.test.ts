import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";

const base = {
  NODE_ENV: "development",
  DATABASE_URL: "postgres://u:p@localhost:5433/ajo",
  SESSION_SECRET: "a-secret-that-is-long-enough-0123456789",
  WEB_ORIGIN: "http://localhost:5173",
};

describe("loadConfig", () => {
  it("reads values and defaults the port to 4000", () => {
    const config = loadConfig(base);

    expect(config).toEqual({
      nodeEnv: "development",
      port: 4000,
      databaseUrl: base.DATABASE_URL,
      sessionSecret: base.SESSION_SECRET,
      webOrigin: base.WEB_ORIGIN,
    });
  });

  it("uses TEST_DATABASE_URL when NODE_ENV is test", () => {
    const config = loadConfig({
      ...base,
      NODE_ENV: "test",
      TEST_DATABASE_URL: "postgres://u:p@localhost:5433/ajo_test",
    });

    expect(config.databaseUrl).toBe("postgres://u:p@localhost:5433/ajo_test");
  });

  it("throws a readable error naming the missing variable", () => {
    const { SESSION_SECRET: _omit, ...rest } = base;

    expect(() => loadConfig(rest)).toThrow(/SESSION_SECRET/);
  });
});
