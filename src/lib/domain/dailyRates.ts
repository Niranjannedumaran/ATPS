import type { MetalType } from './valuation';
import type { RateHistoryEntry, ShopSettings } from '@/types/models';

/**
 * Daily gold & silver rate helpers.
 *
 * Rules:
 * - Daily rates are valid ONLY for the date they were saved (`dailyRateDate`).
 * - Next day they automatically expire and calculations fall back to the default (0 / not set),
 *   requiring the admin to enter today's rates or type a manual rate on the line item.
 * - Rates can be edited or deleted at any time on the same day.
 */

export interface DailyRateSettingsSlice {
  dailyGoldRate?: number;
  dailySilverRate?: number;
  dailyRateDate?: string;
}

export interface EffectiveDailyRates {
  /** Effective gold rate per gram for today (0 when expired/not set). */
  goldRate: number;
  /** Effective silver rate per gram for today (0 when expired/not set). */
  silverRate: number;
  /** Date on which the stored rates were saved (YYYY-MM-DD). */
  date: string;
  /** True when stored rates were saved for today. */
  activeToday: boolean;
  /** True when stored rates exist but belong to a previous day (auto-expire applies). */
  expired: boolean;
  /** True when at least one effective rate is > 0. */
  hasRates: boolean;
}

/** Clamp/normalize a rate to a safe non-negative number with paise precision. */
export function toSafeRate(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

/** Validate a user-entered rate value. Returns an error message or null. */
export function validateRateInput(value: number, label: string): string | null {
  if (!Number.isFinite(value) || value < 0) {
    return `${label} must be a valid non-negative number.`;
  }
  if (value > 1_000_000) {
    return `${label} looks unrealistically high. Please verify the value.`;
  }
  return null;
}

/**
 * Resolve the effective daily rates for a given date.
 * If `dailyRateDate` is missing or not equal to `today`, stored values are treated as expired (0).
 */
export function getEffectiveDailyRates(
  settings: DailyRateSettingsSlice | null | undefined,
  today: string
): EffectiveDailyRates {
  const storedGold = toSafeRate(settings?.dailyGoldRate);
  const storedSilver = toSafeRate(settings?.dailySilverRate);
  const date = typeof settings?.dailyRateDate === 'string' ? settings.dailyRateDate : '';
  const hasStoredRates = storedGold > 0 || storedSilver > 0;
  const activeToday = Boolean(date) && date === today;
  const goldRate = activeToday ? storedGold : 0;
  const silverRate = activeToday ? storedSilver : 0;
  return {
    goldRate,
    silverRate,
    date,
    activeToday,
    expired: !activeToday && hasStoredRates,
    hasRates: goldRate > 0 || silverRate > 0,
  };
}

/** Returns true when stored daily rates exist but are from a previous day. */
export function isDailyRateExpired(
  settings: DailyRateSettingsSlice | null | undefined,
  today: string
): boolean {
  return getEffectiveDailyRates(settings, today).expired;
}

/** Pick today's rate for the selected metal (0 for metals without a daily rate). */
export function rateForMetal(
  metalType: MetalType,
  rates: Pick<EffectiveDailyRates, 'goldRate' | 'silverRate'>
): number {
  if (metalType === 'gold') return rates.goldRate;
  if (metalType === 'silver') return rates.silverRate;
  return 0;
}

export type DailyRateHistoryDraft = Pick<
  RateHistoryEntry,
  | 'metalType'
  | 'qualityLabel'
  | 'purityPercent'
  | 'ratePerGram'
  | 'effectiveDate'
  | 'effectiveTime'
  | 'remarks'
>;

/**
 * Build the history ledger entries to keep after daily rates are reset or deleted.
 * Yesterday's gold/silver prices are archived here before the active values are cleared.
 */
export function buildDailyRateHistoryEntries(
  settings: DailyRateSettingsSlice | null | undefined,
  options: { fallbackDate: string; remarks: string; effectiveTime?: string }
): DailyRateHistoryDraft[] {
  const gold = toSafeRate(settings?.dailyGoldRate);
  const silver = toSafeRate(settings?.dailySilverRate);
  const effectiveDate = settings?.dailyRateDate || options.fallbackDate;
  const effectiveTime = options.effectiveTime ?? 'Daily';
  const entries: DailyRateHistoryDraft[] = [];
  if (gold > 0) {
    entries.push({
      metalType: 'gold',
      qualityLabel: 'Daily Gold Rate',
      purityPercent: 0,
      ratePerGram: gold,
      effectiveDate,
      effectiveTime,
      remarks: options.remarks,
    });
  }
  if (silver > 0) {
    entries.push({
      metalType: 'silver',
      qualityLabel: 'Daily Silver Rate',
      purityPercent: 0,
      ratePerGram: silver,
      effectiveDate,
      effectiveTime,
      remarks: options.remarks,
    });
  }
  return entries;
}

/** Type guard used by settings migration/backup restore. */
export function normalizeDailyRateSettings(settings: ShopSettings, today: string): ShopSettings {
  const gold = toSafeRate(settings.dailyGoldRate);
  const silver = toSafeRate(settings.dailySilverRate);
  const hasRates = gold > 0 || silver > 0;
  return {
    ...settings,
    dailyGoldRate: gold,
    dailySilverRate: silver,
    // Undated legacy rates must not become "today's" active rate: keep the date blank so
    // getEffectiveDailyRates reports them as expired. Only default the date when no rates exist.
    dailyRateDate: settings.dailyRateDate || (hasRates ? '' : today),
  };
}
