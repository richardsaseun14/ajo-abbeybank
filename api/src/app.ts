import cors from "cors";
import express, { Router, type Express } from "express";
import helmet from "helmet";
import type pg from "pg";
import type { Config } from "./config";
import type { Db } from "./db/client";
import { notFound } from "./lib/errors";
import { errorHandler } from "./middleware/error-handler";
import { sessionMiddleware } from "./middleware/session";
import { authRoutes } from "./modules/auth/auth.routes";
import { circlesRoutes } from "./modules/circles/circles.routes";
import { usersRoutes } from "./modules/users/users.routes";
import { walletRoutes } from "./modules/wallet/wallet.routes";

export type AppDeps = {
  db: Db;
  pool: pg.Pool; // the session store talks to Postgres directly, not via Drizzle
  config: Config;
};

/**
 * Builds the Express app without starting a server. Tests call this directly
 * and talk to it through Supertest; server.ts calls it and listens on a port.
 */
export function createApp({ db, pool, config }: AppDeps): Express {
  const app = express();

  // In production a proxy handles HTTPS. Trusting it lets Express see that the
  // original request was secure, which the Secure session cookie depends on.
  if (config.nodeEnv === "production") app.set("trust proxy", 1);

  app.use(helmet());
  app.use(cors({ origin: config.webOrigin, credentials: true }));
  app.use(express.json({ limit: "100kb" }));

  const api = Router();
  api.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  // After /health, so health checks never touch the session store.
  api.use(sessionMiddleware(pool, config));
  api.use(authRoutes(db, config));
  api.use("/users", usersRoutes(db));
  api.use("/wallet", walletRoutes(db));
  api.use("/circles", circlesRoutes(db));
  app.use("/api", api);

  // Anything that reached here matched no route.
  app.use(() => {
    throw notFound("Route");
  });
  app.use(errorHandler);

  return app;
}
