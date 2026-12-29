/**
 * Flexible Purity & Quality System for Indian Jewellery Shops.
 *
 * IMPORTANT DOMAIN RULES:
 * 1. Always preserve the exact raw user-entered value (e.g., "906" stays "906").
 * 2. Never silently convert ambiguous values (e.g., never assume "906" means "90.6%").
 * 3. Keep hallmark / HUID information completely separate from internal purity records.
 */

export type PurityFormat = 'carat' | 'fineness' | 'percent' | 'touch' | 'custom';

export interface PurityPreset {
  label: string;
  rawValue: string;
  format: PurityFormat;
  metal: 'gold' | 'silver' | 'platinum';
  /** Informative nominal percentage only — never overwrites rawValue. */
  nominalPercent?: number;
}

export const GOLD_PURITY_PRESETS: PurityPreset[] = [
  { label: '9K / 375', rawValue: '9K / 375', format: 'carat', metal: 'gold', nominalPercent: 37.5 },
  { label: '14K / 585', rawValue: '14K / 585', format: 'carat', metal: 'gold', nominalPercent: 58.5 },
  { label: '18K / 750', rawValue: '18K / 750', format: 'carat', metal: 'gold', nominalPercent: 75.0 },
  { label: '20K / 833', rawValue: '20K / 833', format: 'carat', metal: 'gold', nominalPercent: 83.3 },
  { label: '22K / 916', rawValue: '22K / 916', format: 'carat', metal: 'gold', nominalPercent: 91.6 },
  { label: '23K / 958', rawValue: '23K / 958', format: 'carat', metal: 'gold', nominalPercent: 95.8 },
  { label: '24KS / 995', rawValue: '24KS / 995', format: 'fineness', metal: 'gold', nominalPercent: 99.5 },
  { label: 'Fine Gold / 999', rawValue: '999', format: 'fineness', metal: 'gold', nominalPercent: 99.9 },
  { label: '999.9', rawValue: '999.9', format: 'fineness', metal: 'gold', nominalPercent: 99.99 },
];

export const SILVER_PURITY_PRESETS: PurityPreset[] = [
  { label: '800', rawValue: '800', format: 'fineness', metal: 'silver', nominalPercent: 80.0 },
  { label: '835', rawValue: '835', format: 'fineness', metal: 'silver', nominalPercent: 83.5 },
  { label: '900', rawValue: '900', format: 'fineness', metal: 'silver', nominalPercent: 90.0 },
  { label: '925', rawValue: '925', format: 'fineness', metal: 'silver', nominalPercent: 92.5 },
  { label: '958', rawValue: '958', format: 'fineness', metal: 'silver', nominalPercent: 95.8 },
  { label: '970', rawValue: '970', format: 'fineness', metal: 'silver', nominalPercent: 97.0 },
  { label: '990', rawValue: '990', format: 'fineness', metal: 'silver', nominalPercent: 99.0 },
  { label: '999', rawValue: '999', format: 'fineness', metal: 'silver', nominalPercent: 99.9 },
];

export const ALL_PURITY_PRESETS: PurityPreset[] = [
  ...GOLD_PURITY_PRESETS,
  ...SILVER_PURITY_PRESETS,
  { label: 'Platinum 950', rawValue: '950', format: 'fineness', metal: 'platinum', nominalPercent: 95.0 },
];

/** Common gold/silver investment coin & bar weight presets (in grams). */
export const COIN_WEIGHT_PRESETS: number[] = [
  0.5, 1, 2, 2.5, 4, 5, 8, 10, 20, 50, 100,
];

/**
 * Classifies a user-entered purity string without mutating or converting it.
 * Ambiguous bare integers like "906" are preserved verbatim as "custom".
 */
export function preservePurityInput(
  raw: string,
  explicitFormat?: PurityFormat
): { rawValue: string; format: PurityFormat; ambiguous: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { rawValue: '', format: explicitFormat ?? 'custom', ambiguous: false };
  }
  if (explicitFormat) {
    return { rawValue: trimmed, format: explicitFormat, ambiguous: false };
  }
  if (trimmed.includes('%')) {
    return { rawValue: trimmed, format: 'percent', ambiguous: false };
  }
  if (/^\d{1,2}K/i.test(trimmed)) {
    return { rawValue: trimmed, format: 'carat', ambiguous: false };
  }
  const knownPreset = ALL_PURITY_PRESETS.find(
    (p) => p.rawValue.toLowerCase() === trimmed.toLowerCase() || p.label.toLowerCase() === trimmed.toLowerCase()
  );
  if (knownPreset) {
    return { rawValue: trimmed, format: knownPreset.format, ambiguous: false };
  }
  // Bare 3-digit numbers not in standard hallmark presets (e.g., 906, 875) are kept verbatim & flagged informative
  const isAmbiguous = /^\d{3}(\.\d+)?$/.test(trimmed);
  return { rawValue: trimmed, format: isAmbiguous ? 'custom' : 'custom', ambiguous: isAmbiguous };
}
