import { parseNairaToKobo } from "@ajo/shared";
import { z, type ZodNumber } from "zod";
import { ApiError } from "./api";

/**
 * A text box where people type naira ("50,000.00"), checked by the shared
 * kobo rule `rule`. So the browser enforces exactly the API's limits, with
 * the API's own messages.
 */
export function nairaField(rule: ZodNumber) {
  return z
    .string()
    .transform((text, ctx) => {
      const kobo = parseNairaToKobo(text);
      if (kobo === null) {
        ctx.addIssue({ code: "custom", message: "Enter an amount like 50,000.00" });
        return z.NEVER;
      }
      return kobo;
    })
    .pipe(rule);
}

/** A whole number typed into a text box, checked by `rule`. */
export function wholeNumberField(rule: ZodNumber, message: string) {
  return z
    .string()
    .transform((text, ctx) => {
      if (!/^\d+$/.test(text.trim())) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return Number(text);
    })
    .pipe(rule);
}

/** True when the API rejected specific fields; those errors show under the fields instead. */
export function isFieldError(error: unknown): boolean {
  return error instanceof ApiError && Boolean(error.details?.issues?.length);
}
