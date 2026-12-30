import { describe, it, expect } from 'vitest';
import {
  normalizeStars,
  isRated,
  customerQualityScore,
  customerQualityRank,
  customerQualityTier,
  validateStarPatch,
  QUALITY_TIER_LABEL,
} from '../customerRatings';
import { validateCustomerProfile } from '../customerValidation';

describe('Star normalization', () => {
  it('clamps and rounds stored values into 0–5 integers', () => {
    expect(normalizeStars(undefined)).toBe(0);
    expect(normalizeStars(null)).toBe(0);
    expect(normalizeStars('')).toBe(0);
    expect(normalizeStars('4')).toBe(4);
    expect(normalizeStars(3.4)).toBe(3);
    expect(normalizeStars(3.6)).toBe(4);
    expect(normalizeStars(-2)).toBe(0);
    expect(normalizeStars(9)).toBe(5);
    expect(normalizeStars(Number.NaN)).toBe(0);
  });

  it('isRated only accepts explicit 1–5 values', () => {
    expect(isRated(0)).toBe(false);
    expect(isRated(undefined)).toBe(false);
    expect(isRated(1)).toBe(true);
    expect(isRated(5)).toBe(true);
  });
});

describe('Quality score, rank and tier', () => {
  it('averages only rated dimensions and ranks unrated last', () => {
    expect(customerQualityScore({})).toBeNull();
    expect(customerQualityScore({ loyaltyStars: 5 })).toBe(5);
    expect(customerQualityScore({ loyaltyStars: 4, behaviourStars: 2 })).toBe(3);
    expect(customerQualityRank({})).toBe(-1);
    expect(customerQualityRank({ loyaltyStars: 5 })).toBe(5);
  });

  it('maps scores to tiers', () => {
    expect(customerQualityTier({})).toBe('unrated');
    expect(customerQualityTier({ loyaltyStars: 5, behaviourStars: 4 })).toBe('excellent');
    expect(customerQualityTier({ loyaltyStars: 4 })).toBe('good');
    expect(customerQualityTier({ loyaltyStars: 3 })).toBe('fair');
    expect(customerQualityTier({ loyaltyStars: 1 })).toBe('poor');
    expect(QUALITY_TIER_LABEL.excellent).toContain('VIP');
  });

  it('validates star patches', () => {
    expect(validateStarPatch({ loyaltyStars: 5 })).toBeNull();
    expect(validateStarPatch({ behaviourStars: 0 })).toBeNull();
    expect(validateStarPatch({ loyaltyStars: 6 })).toContain('between 0');
    expect(validateStarPatch({ behaviourStars: 2.5 })).toContain('whole number');
    expect(validateStarPatch({ loyaltyStars: -1 })).toContain('between 0');
  });
});

describe('Customer profile validation', () => {
  it('accepts a complete valid profile and normalizes codes', () => {
    const res = validateCustomerProfile({
      fullName: '  Rishi S  ',
      phone: ' 9876543210 ',
      email: 'Rishi@Example.com',
      gstin: '33abcde1234f1z5',
      pan: 'abcde1234f',
      pincode: '635601',
      loyaltyStars: 5,
      behaviourStars: 4,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.fullName).toBe('Rishi S');
    expect(res.value.phone).toBe('9876543210');
    expect(res.value.email).toBe('Rishi@Example.com');
    expect(res.value.gstin).toBe('33ABCDE1234F1Z5');
    expect(res.value.pan).toBe('ABCDE1234F');
  });

  it('rejects blank names and bad phones', () => {
    expect(validateCustomerProfile({ fullName: '  ', phone: '9876543210' }).ok).toBe(false);
    expect(validateCustomerProfile({ fullName: 'A', phone: '123' }).ok).toBe(false);
  });

  it('rejects malformed email, GSTIN, PAN and pincode', () => {
    expect(
      validateCustomerProfile({ fullName: 'A', phone: '9876543210', email: 'bad' }).ok
    ).toBe(false);
    expect(
      validateCustomerProfile({ fullName: 'A', phone: '9876543210', gstin: 'NOT-GST' }).ok
    ).toBe(false);
    expect(
      validateCustomerProfile({ fullName: 'A', phone: '9876543210', pan: '12345' }).ok
    ).toBe(false);
    expect(
      validateCustomerProfile({ fullName: 'A', phone: '9876543210', pincode: '63560' }).ok
    ).toBe(false);
  });

  it('supports partial updates without requiring untouched fields', () => {
    const res = validateCustomerProfile({ loyaltyStars: 3 }, { partial: true });
    expect(res.ok).toBe(true);
    const bad = validateCustomerProfile({ gstin: 'BAD' }, { partial: true });
    expect(bad.ok).toBe(false);
  });

  it('rejects invalid star values', () => {
    const res = validateCustomerProfile(
      { fullName: 'A', phone: '9876543210', loyaltyStars: 9 },
      { partial: true }
    );
    expect(res.ok).toBe(false);
  });
});
