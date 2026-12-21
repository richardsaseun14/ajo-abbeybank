import { useId, type ReactNode } from "react";
import { Card } from "./ui/card";
import { Money } from "./ui/money";
import { cn } from "@/lib/utils";

/** A labelled figure: a balance, what is due, a total. */
export function StatCard({
  label,
  kobo,
  footnote,
  action,
  corner,
  tone = "default",
}: {
  label: string;
  kobo: number;
  footnote?: ReactNode;
  /** A button beside the amount, e.g. "Pay my share". */
  action?: ReactNode;
  /** A small link in the top-right corner, e.g. "Top up". */
  corner?: ReactNode;
  tone?: "default" | "warning";
}) {
  const id = useId();
  return (
    <Card
      aria-labelledby={id}
      className={cn(
        "flex min-w-0 flex-[1_1_300px] flex-col gap-1.5 px-[22px] py-5",
        tone === "warning" && "border-warning-border",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id={id}
          className={cn(
            "text-[13px] font-semibold",
            tone === "warning" ? "text-warning" : "text-muted-foreground",
          )}
        >
          {label}
        </h2>
        {corner}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Money
          kobo={kobo}
          className="grow font-display text-[28px] leading-[38px] font-bold tracking-[-0.02em] sm:text-[32px]"
        />
        {action}
      </div>
      {footnote && <p className="text-xs text-muted-foreground">{footnote}</p>}
    </Card>
  );
}
