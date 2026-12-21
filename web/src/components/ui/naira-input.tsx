import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A text box for naira amounts, with the ₦ sign in front. */
export function NairaInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <div className="relative">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-muted-foreground"
      >
        ₦
      </span>
      <input
        inputMode="decimal"
        autoComplete="off"
        className={cn(
          "money h-11 w-full rounded-lg border border-input bg-card pr-3.5 pl-8 text-[15px] font-medium aria-invalid:border-input-error",
          className,
        )}
        {...props}
      />
    </div>
  );
}
