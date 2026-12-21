import { X } from "lucide-react";
import { Dialog as Base } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Radix traps focus inside the dialog, closes it on Escape, and hides the page
// behind it from screen readers. These wrappers only add the design's look.

export const Dialog = Base.Root;

export function DialogContent({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Base.Portal>
      <Base.Overlay className="fixed inset-0 z-40 bg-[rgba(18,19,22,0.45)]" />
      <Base.Content
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[calc(100vw-32px)] max-w-[490px] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 overflow-y-auto rounded-xl bg-card p-6 shadow-[0_16px_48px_rgba(18,19,22,0.2)]",
          className,
        )}
        // Without a description, tell Radix so it does not warn.
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <div className="flex items-start gap-4">
          <div className="flex grow flex-col gap-1">
            <Base.Title className="text-lg font-semibold">{title}</Base.Title>
            {description && (
              <Base.Description className="text-sm text-muted-foreground">
                {description}
              </Base.Description>
            )}
          </div>
          <Base.Close
            className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border hover:bg-muted"
            aria-label="Close"
          >
            <X className="size-4" aria-hidden="true" />
          </Base.Close>
        </div>
        {children}
      </Base.Content>
    </Base.Portal>
  );
}
