const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When a round is expected to be paid, counted from the day the circle started.
 * For display only: nothing is enforced on this date.
 *
 * Monthly circles move by calendar months. A circle started on 31 January is
 * due on the last day of February, not on 3 March.
 */
export function expectedDueDate(
  startedAt: Date,
  frequency: "weekly" | "monthly",
  roundNumber: number,
): Date {
  const steps = roundNumber - 1;
  if (frequency === "weekly") return new Date(startedAt.getTime() + steps * 7 * DAY_MS);

  const target = new Date(startedAt);
  target.setUTCDate(1); // avoid overflow while the month changes
  target.setUTCMonth(target.getUTCMonth() + steps);
  const lastDay = daysInMonth(target.getUTCFullYear(), target.getUTCMonth());
  target.setUTCDate(Math.min(startedAt.getUTCDate(), lastDay));
  return target;
}

function daysInMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this one.
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}
