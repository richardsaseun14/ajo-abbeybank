import type { ReactNode } from "react";

/** The page title (h1), a line under it, and the page's main action on the right. */
export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex min-w-0 grow flex-col gap-1">
        <h1 className="font-display text-[28px] leading-[34px] font-bold tracking-[-0.02em]">
          {title}
        </h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
