import { describe, it, expect } from 'vitest';
import {
  COIN_WEIGHT_PRESETS,
  GOLD_PURITY_PRESETS,
  SILVER_PURITY_PRESETS,
  preservePurityInput,
} from '../purity';
import { formatCustomerCode, formatCustomerItemRef } from '../../db/storage';

describe('Flexible Purity & Quality System', () => {
  it('includes required gold (9K–999.9) and silver (800–999) presets', () => {
    expect(GOLD_PURITY_PRESETS.length).toBeGreaterThanOrEqual(9);
    expect(SILVER_PURITY_PRESETS.map((p) => p.label)).toEqual(
      expect.arrayContaining(['800', '835', '900', '925', '958', '970', '990', '999'])
    );
  });

  it('includes all standard coin/bar weight presets', () => {
    expect(COIN_WEIGHT_PRESETS).toEqual([0.5, 1, 2, 2.5, 4, 5, 8, 10, 20, 50, 100]);
  });

  it('preserves ambiguous custom value "906" verbatim without converting to 90.6%', () => {
    const res = preservePurityInput('906');
    expect(res.rawValue).toBe('906');
    expect(res.format).toBe('custom');
    expect(res.ambiguous).toBe(true);
  });

  it('classifies carat, percentage, and standard fineness correctly', () => {
    expect(preservePurityInput('22K / 916').format).toBe('carat');
    expect(preservePurityInput('91.6%').format).toBe('percent');
    expect(preservePurityInput('925').format).toBe('fineness');
  });
});

describe('Customer-Specific Item Numbering', () => {
  it('formats customer code and per-customer item reference independently', () => {
    expect(formatCustomerCode('APTS', '-', 2, 1)).toBe('APTS-01');
    expect(formatCustomerCode('APTS', '-', 2, 12)).toBe('APTS-12');
    expect(formatCustomerItemRef('APTS', '-', 3, 5)).toBe('APTS-005');
    expect(formatCustomerItemRef('APTS', '-', 3, 6)).toBe('APTS-006');
  });
});
