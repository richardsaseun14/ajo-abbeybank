// All amounts are whole kobo: 100 kobo = 1 naira.

export const MIN_TOPUP_KOBO = 10_000; // NGN 100
export const MAX_TOPUP_KOBO = 100_000_000; // NGN 1,000,000
export const MIN_CONTRIBUTION_KOBO = 100_000; // NGN 1,000
export const MAX_CONTRIBUTION_KOBO = 100_000_000; // NGN 1,000,000

export const MIN_MEMBERS = 2;
export const MAX_MEMBERS = 12;

// Plain digits with an optional 1-2 digit decimal part, or the same with
// commas grouping every 3 digits. Anything else is rejected, not guessed at:
// "1,50" might mean NGN 1.50 or NGN 150, so it is neither.
const PLAIN = /^\d+(\.\d{1,2})?$/;
const GROUPED = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;

/**
 * Turns what a person typed ("₦1,500.50") into whole kobo (150050), or null if
 * it is not a valid amount. Uses only string and integer maths: with floats,
 * 0.29 * 100 is 28.999999999999996 and money would quietly go missing.
 */
export function parseNairaToKobo(input: string): number | null {
  const text = input.trim().replace(/^₦\s*/, "");
  if (!PLAIN.test(text) && !GROUPED.test(text)) return null;

  const [naira = "", decimals = ""] = text.replaceAll(",", "").split(".");
  const kobo = Number(naira) * 100 + Number(decimals.padEnd(2, "0"));
  return Number.isSafeInteger(kobo) ? kobo : null;
}

/**
 * Formats kobo as naira, always with 2 decimals: 150050 -> "₦1,500.50".
 * Money going out gets a minus sign; with `signed`, money coming in gets a
 * plus, so the direction never depends on colour alone.
 */
export function formatNaira(kobo: number, options: { signed?: boolean } = {}): string {
  const naira = Math.floor(Math.abs(kobo) / 100).toString();
  const decimals = (Math.abs(kobo) % 100).toString().padStart(2, "0");
  const grouped = naira.replace(/\B(?=(\d{3})+$)/g, ",");
  const sign = kobo < 0 ? "−" : options.signed && kobo > 0 ? "+" : "";
  return `${sign}₦${grouped}.${decimals}`;
}
