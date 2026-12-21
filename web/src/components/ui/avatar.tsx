import { cn, initials } from "@/lib/utils";

/** Initials in a circle. The design has no photos, so this is every avatar. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full bg-avatar text-[11px] font-bold text-primary",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
