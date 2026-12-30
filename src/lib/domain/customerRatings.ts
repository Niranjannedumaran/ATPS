/**
 * Admin-assigned customer quality ratings.
 *
 * Two independent 1–5 star dimensions:
 *  - loyaltyStars: repeat business, trust, long-term relationship
 *  - behaviourStars: conduct, communication, payment discipline
 *
 * 0 / undefined means "not rated yet". Legacy free-text `ratingStatus`
 * (Excellent / Good / Normal) is preserved separately and never overwritten.
 */

export const STAR_MIN = 1;
export const STAR_MAX = 5;

export type StarValue = 0 | 1 | 2 | 3 | 4 | 5;

export interface CustomerStarRatings {
  loyaltyStars?: number;
  behaviourStars?: number;
}

/** Coerce any stored value into a valid 0–5 integer star value. */
export function normalizeStars(value: unknown): StarValue {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n);
  if (rounded < 0) return 0;
  if (rounded > STAR_MAX) return STAR_MAX;
  return rounded as StarValue;
}

/** True only for an explicitly assigned 1–5 rating. */
export function isRated(value: unknown): value is number {
  const n = normalizeStars(value);
  return n >= STAR_MIN && n <= STAR_MAX;
}

/** Average of the dimensions that have actually been rated; null when none. */
export function customerQualityScore(c: CustomerStarRatings): number | null {
  const dims = [c.loyaltyStars, c.behaviourStars].filter((v): v is number => isRated(v));
  if (dims.length === 0) return null;
  return dims.reduce((s, v) => s + normalizeStars(v), 0) / dims.length;
}

/**
 * Combined quality tier used for ranking/filtering.
 * Unrated customers sort below every rated customer.
 */
export function customerQualityRank(c: CustomerStarRatings): number {
  const score = customerQualityScore(c);
  return score === null ? -1 : score;
}

export type QualityTier = 'unrated' | 'poor' | 'fair' | 'good' | 'excellent';

export function customerQualityTier(c: CustomerStarRatings): QualityTier {
  const score = customerQualityScore(c);
  if (score === null) return 'unrated';
  if (score >= 4.5) return 'excellent';
  if (score >= 3.5) return 'good';
  if (score >= 2.5) return 'fair';
  return 'poor';
}

export const QUALITY_TIER_LABEL: Record<QualityTier, string> = {
  unrated: 'Not Rated',
  poor: 'Needs Attention',
  fair: 'Average',
  good: 'Good Customer',
  excellent: 'VIP / Excellent',
};

/** Validate a star patch coming from forms/actions. Returns an error message or null. */
export function validateStarPatch(patch: CustomerStarRatings): string | null {
  for (const [key, value] of [
    ['Loyalty', patch.loyaltyStars],
    ['Behaviour', patch.behaviourStars],
  ] as const) {
    if (value === undefined || value === null) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
      return `${key} rating must be a whole number of stars.`;
    }
    if (value < 0 || value > STAR_MAX) {
      return `${key} rating must be between 0 (unrated) and ${STAR_MAX} stars.`;
    }
  }
  return null;
}
