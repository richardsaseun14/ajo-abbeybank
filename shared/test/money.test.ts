import { describe, expect, it } from "vitest";
import { formatNaira, parseNairaToKobo } from "../src/money";

describe("parseNairaToKobo", () => {
  it.each([
    ["1,500.50", 150_050],
    ["₦ 20000", 2_000_000],
    ["₦20,000.00", 2_000_000],
    ["0.1", 10],
    ["0.10", 10],
    ["  7  ", 700],
    ["1,000,000", 100_000_000],
    // Where a float would go wrong: 0.29 * 100 is 28.999999999999996.
    ["0.29", 29],
    ["1.15", 115],
  ])("reads %s as %i kobo", (input, kobo) => {
    expect(parseNairaToKobo(input)).toBe(kobo);
  });

  it.each([
    ["more than 2 decimals", "1.234"],
    ["letters", "abc"],
    ["a negative amount", "-5"],
    ["nothing", ""],
    ["only a naira sign", "₦"],
    ["a trailing dot", "1."],
    ["a leading dot", ".5"],
    ["commas in the wrong place", "1,50"],
    ["a comma used as a decimal point", "1500,50"],
    ["two dots", "1.2.3"],
    ["scientific notation", "1e5"],
    ["a number too large to be exact", "99999999999999999"],
  ])("rejects %s", (_name, input) => {
    expect(parseNairaToKobo(input)).toBeNull();
  });
});

describe("formatNaira", () => {
  it.each([
    [150_050, "₦1,500.50"],
    [0, "₦0.00"],
    [5, "₦0.05"],
    [100_000_000, "₦1,000,000.00"],
    [-2_000_000, "−₦20,000.00"],
  ])("formats %i kobo as %s", (kobo, text) => {
    expect(formatNaira(kobo)).toBe(text);
  });

  it("can show a plus sign for money coming in", () => {
    expect(formatNaira(6_000_000, { signed: true })).toBe("+₦60,000.00");
    expect(formatNaira(-2_000_000, { signed: true })).toBe("−₦20,000.00");
  });
});
