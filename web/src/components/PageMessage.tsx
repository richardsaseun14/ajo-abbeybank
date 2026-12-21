import type { ReactNode } from "react";
import { Button } from "./ui/button";

/** A whole-page message: loading, or an error with a way to try again. */
export function PageMessage({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <p role={onRetry ? "alert" : "status"} className="text-sm text-muted-foreground">
        {children}
      </p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
