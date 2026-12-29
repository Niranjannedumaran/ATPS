/**
 * Decimal-safe monetary arithmetic using integer paise (1 INR = 100 paise).
 * Eliminates IEEE 754 floating-point errors in billing, tax, and ledger math.
 */

export type Paise = number; // integer representing 1/100th of an INR

export function toPaise(rupees: number | string | null | undefined): Paise {
  if (rupees === null || rupees === undefined || rupees === '') return 0;
  const num = typeof rupees === 'string' ? Number(rupees.replace(/,/g, '').trim()) : rupees;
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100);
}

export function fromPaise(paise: Paise): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function addPaise(...values: Paise[]): Paise {
  return values.reduce((acc, v) => acc + Math.round(v), 0);
}

export function subPaise(a: Paise, b: Paise): Paise {
  return Math.round(a) - Math.round(b);
}

/** Multiply paise by a floating factor (e.g., weight or percentage ratio) safely. */
export function mulPaise(paise: Paise, factor: number): Paise {
  if (!Number.isFinite(factor) || !Number.isFinite(paise)) return 0;
  return Math.round(paise * factor + Math.sign(paise * factor) * Number.EPSILON);
}

/** Convert a percentage of a paise amount (e.g., 1.5% of 100000 paise = 1500 paise). */
export function percentOfPaise(paise: Paise, percent: number): Paise {
  if (!Number.isFinite(percent) || !Number.isFinite(paise)) return 0;
  return Math.round((paise * percent) / 100);
}

/** Round grams to 3 decimal places (milligram precision). */
export function roundGrams(grams: number): number {
  if (!Number.isFinite(grams)) return 0;
  return Math.round(grams * 1000) / 1000;
}

/** Calculate round-off paise to nearest rupee (₹1 = 100 paise). */
export function roundToNearestRupeePaise(paise: Paise): { rounded: Paise; roundOff: Paise } {
  const rounded = Math.round(paise / 100) * 100;
  return { rounded, roundOff: rounded - paise };
}

/** Format rupees in Indian numbering format (e.g. ₹1,33,000.00 or ₹1,33,000). */
export function formatINR(
  rupees: number | string | null | undefined,
  options?: { decimals?: number; symbol?: boolean }
): string {
  const decimals = options?.decimals ?? 2;
  const symbol = options?.symbol ?? true;
  const paise = toPaise(rupees);
  const value = fromPaise(paise);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(value));
  const prefix = value < 0 ? '-' : '';
  return symbol ? `${prefix}₹${formatted}` : `${prefix}${formatted}`;
}

export function formatPaiseINR(
  paise: Paise,
  options?: { decimals?: number; symbol?: boolean }
): string {
  return formatINR(fromPaise(paise), options);
}
