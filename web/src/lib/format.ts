const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "2026-02-28T09:00:00Z" -> "28 Feb 2026" */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

export const frequencyLabel = { weekly: "Weekly", monthly: "Monthly" } as const;
