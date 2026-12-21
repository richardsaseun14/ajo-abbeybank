import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Tone = "success" | "warning" | "info" | "danger" | "neutral";

const tones: Record<Tone, { badge: string; dot: string }> = {
  success: { badge: "border-success-border bg-success-fill text-success", dot: "bg-success-dot" },
  warning: { badge: "border-warning-border bg-warning-fill text-warning", dot: "bg-warning-dot" },
  info: { badge: "border-info-border bg-info-fill text-info", dot: "bg-info-dot" },
  danger: { badge: "border-danger-border bg-danger-fill text-danger", dot: "bg-destructive" },
  neutral: { badge: "border-neutral-border bg-neutral-fill text-neutral", dot: "bg-neutral-dot" },
};

/** A status pill: colour, a dot and a word, so colour is never the only signal. */
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[7px] border px-[9px] py-0.5 text-xs leading-[18px] font-semibold whitespace-nowrap",
        tones[tone].badge,
      )}
    >
      <span className={cn("size-1.5 rounded-full", tones[tone].dot)} aria-hidden="true" />
      {children}
    </span>
  );
}
