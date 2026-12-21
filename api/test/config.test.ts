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
      cookieSecure: false,
    });
  });

  it("makes the session cookie HTTPS-only in production unless told otherwise", () => {
    expect(loadConfig({ ...base, NODE_ENV: "production" }).cookieSecure).toBe(true);
    // The docker compose demo runs production code over plain http://localhost.
    expect(
      loadConfig({ ...base, NODE_ENV: "production", COOKIE_SECURE: "false" }).cookieSecure,
    ).toBe(false);
  });

  it("rejects a COOKIE_SECURE that is not true or false", () => {
    expect(() => loadConfig({ ...base, COOKIE_SECURE: "yes" })).toThrow(/COOKIE_SECURE/);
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
