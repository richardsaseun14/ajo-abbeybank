import { CircleAlert } from "lucide-react";
import { useId, type ReactElement, cloneElement } from "react";

type FieldProps = {
  label: string;
  /** Shown under the field while there is no error, e.g. "3 to 60 characters". */
  hint?: string;
  error?: string;
  /** The one input this field labels. It receives id and aria attributes. */
  children: ReactElement<Record<string, unknown>>;
};

/**
 * A label, its input, and a hint or error underneath. The error is tied to
 * the input for screen readers and carries an icon, so it is not colour alone.
 */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;

  return (
    <div className="flex flex-col gap-[7px]">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {cloneElement(children, {
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": message ? messageId : undefined,
      })}
      {error ? (
        <p id={messageId} className="flex items-center gap-1.5 text-xs font-medium text-danger">
          <CircleAlert className="size-[13px]" aria-hidden="true" />
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
