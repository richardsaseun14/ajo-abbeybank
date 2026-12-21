import { useState, type ChangeEvent, type FormEvent } from "react";
import type { ZodType } from "zod";
import { ApiError } from "@/lib/api";

type Errors<T> = Partial<Record<keyof T, string>>;

/** The first message for each field, from a failed parse. */
function errorsFrom<T>(issues: { path: PropertyKey[]; message: string }[]): Errors<T> {
  const found: Errors<T> = {};
  for (const issue of issues) {
    const name = issue.path[0] as keyof T;
    found[name] ??= issue.message;
  }
  return found;
}

/**
 * Form state checked against a shared zod schema: the same rules the API
 * enforces. A field is checked when the person leaves it, and every field is
 * checked on submit. Nothing reaches the API until the whole form is valid.
 */
export function useZodForm<T extends Record<string, string>, Parsed>(
  schema: ZodType<Parsed>,
  initial: T,
) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Errors<T>>({});

  const check = (next: T): Errors<T> => {
    const result = schema.safeParse(next);
    return result.success ? {} : errorsFrom<T>(result.error.issues);
  };

  /** Props for one input: its value, and checking it on blur. */
  const field = (name: keyof T) => ({
    name: String(name),
    value: values[name],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const next = { ...values, [name]: event.target.value };
      setValues(next);
      // Once a field shows an error, clear it as soon as the input is fixed.
      if (errors[name]) setErrors((current) => ({ ...current, [name]: check(next)[name] }));
    },
    onBlur: () => setErrors((current) => ({ ...current, [name]: check(values)[name] })),
  });

  const handleSubmit = (onValid: (data: Parsed) => void) => (event: FormEvent) => {
    event.preventDefault();
    const result = schema.safeParse(values);
    if (!result.success) {
      setErrors(errorsFrom<T>(result.error.issues));
      return;
    }
    setErrors({});
    onValid(result.data);
  };

  /** Shows the API's own field errors (400 VALIDATION_FAILED) under the fields. */
  const showApiFieldErrors = (error: unknown): boolean => {
    const issues = error instanceof ApiError ? error.details?.issues : undefined;
    if (!issues?.length) return false;
    setErrors(errorsFrom<T>(issues));
    return true;
  };

  const setFieldError = (name: keyof T, message: string) =>
    setErrors((current) => ({ ...current, [name]: message }));

  /** Sets a value directly, e.g. from a quick-pick button. */
  const setValue = (name: keyof T, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };

  return { values, errors, field, handleSubmit, showApiFieldErrors, setFieldError, setValue };
}
