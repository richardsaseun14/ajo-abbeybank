import { formatNaira } from "@ajo/shared";
import { cn } from "@/lib/utils";

/** An amount in kobo, shown as naira with digits that line up in columns. */
export function Money({
  kobo,
  signed = false,
  className,
}: {
  kobo: number;
  signed?: boolean;
  className?: string;
}) {
  return <span className={cn("money", className)}>{formatNaira(kobo, { signed })}</span>;
}
