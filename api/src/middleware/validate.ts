import type { Request, RequestHandler } from "express";
import type { ZodType } from "zod";
import { badRequest } from "../lib/errors";

/**
 * Validates req.body against a zod schema. On success the body is replaced by
 * the parsed value (trimmed, unknown keys stripped), so handlers only ever see
 * clean, typed data.
 */
export function validateBody(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    req.body = parseOrThrow(schema, req.body, "Invalid request body");
    next();
  };
}

/** The same check for the ?query=string. Returns the clean, typed values. */
export function parseQuery<T>(schema: ZodType<T>, req: Request): T {
  return parseOrThrow(schema, req.query, "Invalid query parameters");
}

function parseOrThrow<T>(schema: ZodType<T>, value: unknown, message: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path,
      message: issue.message,
    }));
    throw badRequest("VALIDATION_FAILED", message, { issues });
  }
  return result.data;
}
