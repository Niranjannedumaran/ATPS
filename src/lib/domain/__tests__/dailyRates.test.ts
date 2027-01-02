import { describe, it, expect } from 'vitest';
import {
  buildDailyRateHistoryEntries,
  getEffectiveDailyRates,
  isDailyRateExpired,
  normalizeDailyRateSettings,
  rateForMetal,
  toSafeRate,
  validateRateInput,
} from '../dailyRates';
import { createDefaultSettings } from '@/lib/db/defaults';

describe('Daily gold & silver rate lifecycle', () => {
  it('treats rates saved for today as active', () => {
    const eff = getEffectiveDailyRates(
      { dailyGoldRate: 7500, dailySilverRate: 95, dailyRateDate: '2026-12-30' },
      '2026-12-30'
    );
    expect(eff.activeToday).toBe(true);
    expect(eff.expired).toBe(false);
    expect(eff.hasRates).toBe(true);
    expect(eff.goldRate).toBe(7500);
    expect(eff.silverRate).toBe(95);
    expect(rateForMetal('gold', eff)).toBe(7500);
    expect(rateForMetal('silver', eff)).toBe(95);
    expect(rateForMetal('platinum', eff)).toBe(0);
  });

  it('expires previous-day rates automatically (effective rates become 0 / default)', () => {
    const settings = { dailyGoldRate: 7500, dailySilverRate: 95, dailyRateDate: '2026-12-29' };
    const eff = getEffectiveDailyRates(settings, '2026-12-30');
    expect(eff.activeToday).toBe(false);
    expect(eff.expired).toBe(true);
    expect(eff.hasRates).toBe(false);
    expect(eff.goldRate).toBe(0);
    expect(eff.silverRate).toBe(0);
    expect(rateForMetal('gold', eff)).toBe(0);
    expect(rateForMetal('silver', eff)).toBe(0);
    expect(isDailyRateExpired(settings, '2026-12-30')).toBe(true);
    expect(isDailyRateExpired(settings, '2026-12-29')).toBe(false);
  });

  it('handles missing/legacy settings without NaN and without trusting undated rates', () => {
    const empty = getEffectiveDailyRates(undefined, '2026-12-30');
    expect(empty.goldRate).toBe(0);
    expect(empty.expired).toBe(false);
    expect(empty.hasRates).toBe(false);

    const undated = getEffectiveDailyRates({ dailyGoldRate: 7500 }, '2026-12-30');
    expect(undated.activeToday).toBe(false);
    expect(undated.expired).toBe(true);
    expect(undated.goldRate).toBe(0);

    expect(toSafeRate(undefined)).toBe(0);
    expect(toSafeRate(NaN)).toBe(0);
    expect(toSafeRate(-5)).toBe(0);
    expect(toSafeRate(7523.456)).toBe(7523.46);
  });

  it('validates user-entered rates', () => {
    expect(validateRateInput(7500, 'Gold rate')).toBeNull();
    expect(validateRateInput(0, 'Gold rate')).toBeNull();
    expect(validateRateInput(-1, 'Gold rate')).toMatch(/non-negative/);
    expect(validateRateInput(NaN, 'Gold rate')).toMatch(/non-negative/);
    expect(validateRateInput(2_000_000, 'Gold rate')).toMatch(/unrealistically high/);
  });

  it("archives yesterday's daily rates into history before reset/delete", () => {
    const entries = buildDailyRateHistoryEntries(
      { dailyGoldRate: 7500, dailySilverRate: 95, dailyRateDate: '2026-12-29' },
      { fallbackDate: '2026-12-30', remarks: 'Archived' }
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      metalType: 'gold',
      qualityLabel: 'Daily Gold Rate',
      ratePerGram: 7500,
      effectiveDate: '2026-12-29',
      remarks: 'Archived',
    });
    expect(entries[1]).toMatchObject({
      metalType: 'silver',
      qualityLabel: 'Daily Silver Rate',
      ratePerGram: 95,
      effectiveDate: '2026-12-29',
    });

    const zero = buildDailyRateHistoryEntries(
      { dailyGoldRate: 0, dailySilverRate: 0, dailyRateDate: '2026-12-29' },
      { fallbackDate: '2026-12-30', remarks: 'Archived' }
    );
    expect(zero).toHaveLength(0);
  });

  it('normalizes settings for storage migration', () => {
    const base = createDefaultSettings();
    const normalized = normalizeDailyRateSettings(
      { ...base, dailyGoldRate: -10, dailySilverRate: NaN, dailyRateDate: '' },
      '2026-12-30'
    );
    expect(normalized.dailyGoldRate).toBe(0);
    expect(normalized.dailySilverRate).toBe(0);
    expect(normalized.dailyRateDate).toBe('2026-12-30');

    // Undated legacy rates must stay expired rather than silently becoming active today.
    const undated = normalizeDailyRateSettings(
      { ...base, dailyGoldRate: 7500, dailySilverRate: 95, dailyRateDate: '' },
      '2026-12-30'
    );
    expect(undated.dailyGoldRate).toBe(7500);
    expect(undated.dailyRateDate).toBe('');
    expect(getEffectiveDailyRates(undated, '2026-12-30').expired).toBe(true);
  });
});
