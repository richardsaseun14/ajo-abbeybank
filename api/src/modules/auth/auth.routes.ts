import {
  loginSchema,
  registerSchema,
  updateProfileSchema,
  type LoginInput,
  type RegisterInput,
  type UpdateProfileInput,
} from "@ajo/shared";
import { Router, type Request, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import type { Config } from "../../config";
import type { Db } from "../../db/client";
import { AppError, unauthorized } from "../../lib/errors";
import { requireAuth } from "../../middleware/require-auth";
import { SESSION_COOKIE } from "../../middleware/session";
import { validateBody } from "../../middleware/validate";
import { register, verifyCredentials } from "./auth.service";
import { findUserById, updateDisplayName } from "./users.repository";

export function authRoutes(db: Db, config: Config): Router {
  const router = Router();
  const limit = credentialsLimiter(config);

  router.post("/auth/register", limit, validateBody(registerSchema), async (req, res) => {
    const user = await register(db, req.body as RegisterInput);
    await startSession(req, user.id);
    res.status(201).json(user);
  });

  router.post("/auth/login", limit, validateBody(loginSchema), async (req, res) => {
    const { email, password } = req.body as LoginInput;
    const user = await verifyCredentials(db, email, password);
    await startSession(req, user.id);
    res.json(user);
  });

  router.post("/auth/logout", async (req, res) => {
    await endSession(req);
    res.clearCookie(SESSION_COOKIE).status(204).end();
  });

  router.get("/auth/me", requireAuth, async (req, res) => {
    const user = await findUserById(db, req.userId);
    if (!user) throw unauthorized();
    res.json(user);
  });

  router.patch("/me", requireAuth, validateBody(updateProfileSchema), async (req, res) => {
    const { displayName } = req.body as UpdateProfileInput;
    const user = await updateDisplayName(db, req.userId, displayName);
    if (!user) throw unauthorized();
    res.json(user);
  });

  return router;
}

/**
 * Logs the user in under a brand new session id. Reusing the id from before
 * login would allow "session fixation": an attacker plants an id they know in
 * the victim's browser, then shares the session once the victim logs in.
 */
function startSession(req: Request, userId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = userId;
      resolve(); // express-session saves it when the response is sent
    });
  });
}

/** Deletes the session row, so even a stolen copy of the cookie stops working. */
function endSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => (err ? reject(err) : resolve()));
  });
}

/** Slows down password guessing: 20 attempts per IP address every 15 minutes. */
function credentialsLimiter(config: Config): RequestHandler {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => config.nodeEnv === "test",
    handler: (_req, _res, next) =>
      next(new AppError(429, "RATE_LIMITED", "Too many attempts. Please try again later")),
  });
}
