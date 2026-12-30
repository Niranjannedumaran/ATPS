/**
 * Contextual suggestion helpers used by autocomplete inputs across the CRM.
 * Pure functions so they are easy to unit-test and reuse.
 */

export interface SuggestionOption {
  /** Primary text inserted into the input when selected. */
  value: string;
  /** Optional primary label (defaults to value). */
  label?: string;
  /** Secondary descriptive text shown under/beside the label. */
  hint?: string;
  /** Optional caller payload (e.g., product id, saved-rate id). */
  id?: string;
  /** Optional kind marker so callers can branch on what was selected. */
  kind?: string;
}

/** Common Indian jewellery HSN codes used as quick suggestions. */
export const STANDARD_HSN_SUGGESTIONS: SuggestionOption[] = [
  { value: '7113', label: '7113', hint: 'Articles of jewellery & parts' },
  { value: '711319', label: '711319', hint: 'Gold jewellery' },
  { value: '711311', label: '711311', hint: 'Silver jewellery' },
  { value: '71131910', label: '71131910', hint: 'Gold jewellery (8-digit HSN)' },
  { value: '71131110', label: '71131110', hint: 'Silver jewellery (8-digit HSN)' },
];

/**
 * Filters and ranks suggestion options for the current input value.
 * - Case-insensitive
 * - Every whitespace-separated term must match value/label/hint
 * - Exact & prefix matches rank ahead of substring matches
 * - Deduplicates by value (case-insensitive)
 */
export function filterSuggestions(
  options: SuggestionOption[],
  query: string,
  limit = 8
): SuggestionOption[] {
  const seen = new Set<string>();
  const unique: SuggestionOption[] = [];
  for (const option of options) {
    const value = (option.value ?? '').trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ ...option, value });
  }

  const q = query.trim().toLowerCase();
  if (!q) return unique.slice(0, limit);

  const terms = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ option: SuggestionOption; score: number }> = [];

  for (const option of unique) {
    const primary = option.value.toLowerCase();
    const label = (option.label ?? '').toLowerCase();
    const hint = (option.hint ?? '').toLowerCase();
    const haystack = `${primary} ${label} ${hint}`;
    if (!terms.every((term) => haystack.includes(term))) continue;

    let score = 30;
    if (primary === q || label === q) score = 100;
    else if (primary.startsWith(q) || label.startsWith(q)) score = 80;
    else if (terms.every((term) => primary.includes(term))) score = 60;
    else if (primary.includes(q) || label.includes(q)) score = 50;

    scored.push({ option, score });
  }

  scored.sort((a, b) => b.score - a.score || a.option.value.localeCompare(b.option.value));
  return scored.slice(0, limit).map((s) => s.option);
}

/** Distinct, non-empty values from a list of strings. */
export function uniqueOptionValues(values: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = (raw ?? '').trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}
