import type { RequestHandler } from "express";
import { unauthorized } from "../lib/errors";

declare module "express-serve-static-core" {
  interface Request {
    /** Set by requireAuth. Only read it on routes that use requireAuth. */
    userId: string;
  }
}

/** Put this in front of any route that needs a logged-in user. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.session.userId) throw unauthorized();
  req.userId = req.session.userId;
  next();
};
