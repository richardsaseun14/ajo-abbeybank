import type { ErrorRequestHandler } from "express";
import { AppError } from "../lib/errors";

type ErrorBody = {
  error: { code: string; message: string; details?: Record<string, unknown> };
};

/** True when express.json() failed to parse the request body. */
function isJsonSyntaxError(err: unknown): boolean {
  return err instanceof SyntaxError && (err as { type?: string }).type === "entity.parse.failed";
}

/**
 * The single place that turns errors into HTTP responses, so every error
 * the API returns has the same shape: { error: { code, message, details? } }.
 */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    const body: ErrorBody = { error: { code: err.code, message: err.message } };
    if (err.details) body.error.details = err.details;
    res.status(err.status).json(body);
    return;
  }

  if (isJsonSyntaxError(err)) {
    res.status(400).json({ error: { code: "INVALID_JSON", message: "Request body is not valid JSON" } });
    return;
  }

  // Unexpected: log the real error for us, show a generic message to the client.
  console.error(err);
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
};
