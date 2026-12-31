/**
 * Display helpers for printed invoices and receipts.
 *
 * Business rule: anything the operator did not mention is printed as "Nil"
 * rather than left blank or shown as a dash, so the document is self-contained.
 */

export const NIL = 'Nil';

/** Returns trimmed text, or "Nil" when empty/null/undefined. */
export function nilIfBlank(value: unknown): string {
  if (value === null || value === undefined) return NIL;
  const text = String(value).trim();
  return text.length > 0 ? text : NIL;
}

/** Quantity is optional: 0 / blank / invalid means "not mentioned" -> Nil. */
export function qtyDisplay(qty: number | null | undefined): string {
  if (typeof qty !== 'number' || !Number.isFinite(qty) || qty <= 0) return NIL;
  return String(qty);
}

/** Joins non-empty address parts; returns "Nil" if nothing was provided. */
export function joinOrNil(parts: Array<string | undefined | null>, separator = ', '): string {
  const cleaned = parts.map((p) => (p ?? '').trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned.join(separator) : NIL;
}

/** Human label for a metal type code (gold / silver / platinum / diamond / other). */
export function metalTypeLabel(metal: string | undefined | null): string {
  switch ((metal ?? '').toLowerCase()) {
    case 'gold':
      return 'Gold';
    case 'silver':
      return 'Silver';
    case 'platinum':
      return 'Platinum';
    case 'diamond':
      return 'Diamond';
    case 'other':
      return 'Other';
    default:
      return metal ? metal.charAt(0).toUpperCase() + metal.slice(1) : 'Metal';
  }
}

/** Sort order so Gold rates appear before Silver, then other metals. */
export function metalSortRank(metal: string | undefined | null): number {
  switch ((metal ?? '').toLowerCase()) {
    case 'gold':
      return 0;
    case 'silver':
      return 1;
    case 'platinum':
      return 2;
    case 'diamond':
      return 3;
    default:
      return 4;
  }
}
