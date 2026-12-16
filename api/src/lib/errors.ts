/**
 * An error we expect and know how to describe to the client.
 * Anything thrown that is NOT an AppError is treated as a bug (500).
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code: string, message: string, details?: Record<string, unknown>) =>
  new AppError(400, code, message, details);

export const unauthorized = () =>
  new AppError(401, "UNAUTHORIZED", "You need to log in to do that");

export const forbidden = (message = "You are not allowed to do that") =>
  new AppError(403, "FORBIDDEN", message);

export const notFound = (what: string) => new AppError(404, "NOT_FOUND", `${what} not found`);

export const conflict = (code: string, message: string) => new AppError(409, code, message);

export const unprocessable = (code: string, message: string, details?: Record<string, unknown>) =>
  new AppError(422, code, message, details);
