import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { badRequest } from "../lib/errors";

/**
 * Validates req.body against a zod schema. On success the body is replaced by
 * the parsed value (trimmed, unknown keys stripped), so handlers only ever see
 * clean, typed data.
 */
export function validateBody(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path,
        message: issue.message,
      }));
      throw badRequest("VALIDATION_FAILED", "Invalid request body", { issues });
    }
    req.body = result.data;
    next();
  };
}
