/**
 * numericUtils.ts — Global numeric formatting utilities
 * UI ONLY — No business logic, no stored value changes.
 */

/**
 * Format a numeric value to exactly 2 decimal places.
 * Returns empty string for null/undefined/NaN.
 */
export function formatMoney2(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const n = typeof value === "string" ? parseNumeric(value) : value;
  if (isNaN(n)) return "";
  return n.toFixed(2);
}

/**
 * Parse user-typed numeric text to a float.
 * Accepts:
 *   - "." or "," as decimal separator
 *   - Thousands separators (ignored)
 *   - Leading/trailing spaces (trimmed)
 * Returns NaN if unparseable.
 */
export function parseNumeric(text: string): number {
  if (!text || text.trim() === "") return NaN;
  // Normalize: trim, replace Arabic-Indic digits with Western digits
  let normalized = text.trim();
  // Convert Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) to Western (0-9)
  normalized = normalized.replace(/[٠-٩]/g, (d) =>
    String(d.charCodeAt(0) - 0x0660)
  );
  // Remove thousands separators (commas used as thousands, NOT decimal)
  // Strategy: if there's both "." and "," treat last one as decimal
  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");
  if (hasComma && hasDot) {
    // e.g. "1,234.56" or "1.234,56" — last separator is decimal
    const lastComma = normalized.lastIndexOf(",");
    const lastDot = normalized.lastIndexOf(".");
    if (lastComma > lastDot) {
      // "1.234,56" — comma is decimal
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      // "1,234.56" — dot is decimal
      normalized = normalized.replace(/,/g, "");
    }
  } else if (hasComma) {
    // Only comma — treat as decimal separator
    normalized = normalized.replace(",", ".");
  }
  // Remove any remaining non-numeric chars except leading minus and dot
  normalized = normalized.replace(/[^\d.\-]/g, "");
  return parseFloat(normalized);
}

/**
 * Check if a string looks like a valid partial number being typed.
 * Used to avoid reformatting mid-typing.
 */
export function isPartialNumber(text: string): boolean {
  // Allow: digits, one decimal separator, optional leading minus
  return /^-?\d*[.,]?\d*$/.test(text.trim());
}
