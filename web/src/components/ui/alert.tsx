import { CircleAlert, Info } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  danger: "border-danger-border bg-danger-fill text-danger",
  warning: "border-warning-border bg-warning-fill text-warning",
  info: "border-accent-border bg-accent text-accent-foreground",
};

export function Alert({
  tone = "danger",
  children,
  className,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === "info" ? Info : CircleAlert;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex gap-2 rounded-lg border px-3 py-[11px] text-[13px] font-medium",
        tones[tone],
        className,
      )}
    >
      <Icon className="mt-px size-4 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
