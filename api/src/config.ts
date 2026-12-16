import { z } from "zod";

export type Config = {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl: string;
  sessionSecret: string;
  webOrigin: string;
};

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1).optional(),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  SESSION_SECRET: z.string().min(16),
  WEB_ORIGIN: z.string().url(),
});

/**
 * Reads and validates environment variables once, at startup.
 * Failing fast here beats a confusing error deep inside a request later.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration - ${problems}`);
  }

  const e = parsed.data;
  // Tests get their own database so they can wipe it freely.
  const databaseUrl = e.NODE_ENV === "test" ? e.TEST_DATABASE_URL : e.DATABASE_URL;
  if (!databaseUrl) {
    const name = e.NODE_ENV === "test" ? "TEST_DATABASE_URL" : "DATABASE_URL";
    throw new Error(`Invalid environment configuration - ${name}: Required`);
  }

  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    databaseUrl,
    sessionSecret: e.SESSION_SECRET,
    webOrigin: e.WEB_ORIGIN,
  };
}
