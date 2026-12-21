import connectPgSimple from "connect-pg-simple";
import session from "express-session";
import type { RequestHandler } from "express";
import type pg from "pg";
import type { Config } from "../config";

export const SESSION_COOKIE = "ajo.sid";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// Tells TypeScript what we keep in a session: only who is logged in.
declare module "express-session" {
  interface SessionData {
    userId: string;
  }
}

/**
 * Loads the session named by the request's cookie into req.session. The cookie
 * holds only a signed random id; the session itself lives in Postgres.
 */
export function sessionMiddleware(pool: pg.Pool, config: Config): RequestHandler {
  const PgStore = connectPgSimple(session);
  return session({
    name: SESSION_COOKIE,
    secret: config.sessionSecret,
    store: new PgStore({
      pool,
      // Periodically deletes expired rows. Off in tests: a timer gets in the way.
      pruneSessionInterval: config.nodeEnv === "test" ? false : 15 * 60,
    }),
    resave: false,
    saveUninitialized: false, // no session row or cookie until someone logs in
    cookie: {
      httpOnly: true, // JavaScript in the page cannot read it
      sameSite: "lax", // other sites cannot send it along with their POSTs
      secure: config.cookieSecure, // HTTPS only (on in production)
      maxAge: SEVEN_DAYS_MS,
    },
  });
}
