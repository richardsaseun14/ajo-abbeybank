import cors from "cors";
import express, { Router, type Express } from "express";
import helmet from "helmet";
import type { Config } from "./config";
import { notFound } from "./lib/errors";
import { errorHandler } from "./middleware/error-handler";

export type AppDeps = {
  db: unknown; // typed properly once the database layer exists (Task 2)
  config: Config;
};

/**
 * Builds the Express app without starting a server. Tests call this directly
 * and talk to it through Supertest; server.ts calls it and listens on a port.
 */
export function createApp({ config }: AppDeps): Express {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.webOrigin, credentials: true }));
  app.use(express.json({ limit: "100kb" }));

  const api = Router();
  api.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use("/api", api);

  // Anything that reached here matched no route.
  app.use(() => {
    throw notFound("Route");
  });
  app.use(errorHandler);

  return app;
}
