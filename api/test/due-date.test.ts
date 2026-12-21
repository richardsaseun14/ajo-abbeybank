import { describe, expect, it } from "vitest";
import { expectedDueDate } from "../src/modules/circles/due-date";

const due = (start: string, frequency: "weekly" | "monthly", round: number) =>
  expectedDueDate(new Date(start), frequency, round).toISOString();

describe("expectedDueDate", () => {
  it("is the start date for round 1", () => {
    expect(due("2027-01-31T09:00:00.000Z", "monthly", 1)).toBe("2027-01-31T09:00:00.000Z");
  });

  it("adds a week per round", () => {
    expect(due("2027-12-29T09:00:00.000Z", "weekly", 3)).toBe("2028-01-12T09:00:00.000Z");
  });

  it("adds calendar months, keeping the day where it can", () => {
    expect(due("2027-01-15T09:00:00.000Z", "monthly", 13)).toBe("2028-01-15T09:00:00.000Z");
  });

  it("uses the last day of a shorter month instead of spilling into the next", () => {
    expect(due("2027-01-31T09:00:00.000Z", "monthly", 2)).toBe("2027-02-28T09:00:00.000Z");
    expect(due("2028-01-31T09:00:00.000Z", "monthly", 2)).toBe("2028-02-29T09:00:00.000Z");
    expect(due("2027-01-31T09:00:00.000Z", "monthly", 3)).toBe("2027-03-31T09:00:00.000Z");
  });
});
