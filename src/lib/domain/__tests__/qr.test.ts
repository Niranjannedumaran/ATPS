import { describe, it, expect } from 'vitest';
import {
  buildDigitalInvoiceQrUrl,
  buildShopVCard,
  buildUpiPaymentUri,
  generateOpaqueQrToken,
  isTokenValid,
  maskPhoneNumber,
} from '../qr';

describe('Secure Digital Customer QR System', () => {
  it('generates unique, unpredictable opaque tokens', () => {
    const t1 = generateOpaqueQrToken();
    const t2 = generateOpaqueQrToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(30);
    expect(/^[A-Za-z0-9_-]+$/.test(t1)).toBe(true);
  });

  it('never embeds PII in Digital Invoice QR URL', () => {
    const token = generateOpaqueQrToken();
    const url = buildDigitalInvoiceQrUrl(token, 'https://apts.example');
    expect(url).toBe(`https://apts.example/bill/${token}.pdf`);
    expect(url).not.toContain('9894211474');
    expect(url).not.toContain('Rishi');
  });

  it('enforces active, revoked, and expired token states', () => {
    const future = new Date(Date.now() + 86400000).toISOString();
    const past = new Date(Date.now() - 86400000).toISOString();
    expect(isTokenValid({ status: 'active', expiresAt: future })).toEqual({ valid: true });
    expect(isTokenValid({ status: 'revoked', expiresAt: future })).toEqual({
      valid: false,
      reason: 'revoked',
    });
    expect(isTokenValid({ status: 'active', expiresAt: past })).toEqual({
      valid: false,
      reason: 'expired',
    });
    // Malformed expiry must fail closed instead of never expiring.
    expect(isTokenValid({ status: 'active', expiresAt: 'not-a-date' })).toEqual({
      valid: false,
      reason: 'expired',
    });
    expect(isTokenValid({ status: 'active', expiresAt: '' })).toEqual({ valid: true });
  });

  it('masks registered phone numbers cleanly before OTP verification', () => {
    expect(maskPhoneNumber('9894211474')).toBe('******1474');
  });

  it('builds distinct UPI Payment URI and Shop vCard QR payloads', () => {
    const upi = buildUpiPaymentUri({
      upiId: 'aptsjewellers@upi',
      payeeName: 'APTS JEWELLERS',
      amount: 50000,
      transactionNote: 'INV/26-27/0001',
    });
    expect(upi).toContain('upi://pay?');
    expect(upi).toContain('pa=aptsjewellers%40upi');
    expect(upi).toContain('am=50000.00');

    const vcard = buildShopVCard({
      shopName: 'APTS JEWELLERS',
      phone: '9486246536',
      address: '3/19, Makery Complex, Tirupattur',
    });
    expect(vcard).toContain('BEGIN:VCARD');
    expect(vcard).toContain('FN:APTS JEWELLERS');
    expect(vcard).toContain('TEL;TYPE=CELL,VOICE:9486246536');
  });
});
