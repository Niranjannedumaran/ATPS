/**
 * Secure QR Code Helpers for APTS JEWELLERS.
 *
 * Strictly separates the distinct QR code purposes:
 *   A. Digital Invoice QR  -> Opaque revocable token URL (NO PII in QR payload)
 *   B. UPI Payment QR      -> Standard upi://pay URI using configured merchant UPI ID
 *   C. Shop Contact QR     -> Standard vCard 3.0 payload for saving shop contact
 *   D. GST E-Invoice QR    -> Never generated locally / never faked (only authentic IRP signed QR)
 */

export function generateOpaqueQrToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  // Base64URL without padding — safe, unpredictable, unguessable
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Build the Digital Invoice QR URL pointing DIRECTLY to a real binary PDF endpoint.
 * Scanning opens `application/pdf` directly on the phone — NEVER the CRM website or dashboard.
 */
const PUBLIC_FALLBACK_ORIGIN = 'https://atps-kappa.vercel.app';

export function buildDigitalInvoiceQrUrl(token: string, origin?: string): string {
  const configured = origin?.trim();
  let base = configured;
  if (!base) {
    if (typeof window === 'undefined') {
      base = PUBLIC_FALLBACK_ORIGIN;
    } else {
      const host = window.location.hostname;
      const isLocal =
        host === 'localhost' ||
        host === '0.0.0.0' ||
        host === '::1' ||
        host === '[::1]' ||
        /^127\./.test(host);
      base = isLocal ? PUBLIC_FALLBACK_ORIGIN : window.location.origin;
    }
  }
  base = base.replace(/\/+$/, '');
  return `${base}/bill/${encodeURIComponent(token)}.pdf`;
}

/** Build a compliant UPI payment URI (only when merchant UPI ID is configured). */
export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amount?: number;
  transactionNote?: string;
}): string {
  const pa = params.upiId.trim();
  if (!pa) return '';
  const query = new URLSearchParams({
    pa,
    pn: params.payeeName.trim() || 'APTS JEWELLERS',
    cu: 'INR',
  });
  if (params.amount && params.amount > 0) {
    query.set('am', params.amount.toFixed(2));
  }
  if (params.transactionNote) {
    query.set('tn', params.transactionNote.slice(0, 50));
  }
  return `upi://pay?${query.toString()}`;
}

/** Build a standard vCard 3.0 string so customers can save the shop's contact details. */
export function buildShopVCard(params: {
  shopName: string;
  phone: string;
  secondaryPhone?: string;
  email?: string;
  address?: string;
}): string {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${params.shopName}`,
    `ORG:${params.shopName}`,
  ];
  if (params.phone) lines.push(`TEL;TYPE=CELL,VOICE:${params.phone}`);
  if (params.secondaryPhone) lines.push(`TEL;TYPE=WORK,VOICE:${params.secondaryPhone}`);
  if (params.email) lines.push(`EMAIL:${params.email}`);
  if (params.address) lines.push(`ADR;TYPE=WORK:;;${params.address};;;;`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

export function isTokenValid(params: {
  status: 'active' | 'revoked';
  expiresAt?: string;
  now?: Date;
}): { valid: boolean; reason?: 'revoked' | 'expired' } {
  if (params.status === 'revoked') {
    return { valid: false, reason: 'revoked' };
  }
  if (params.expiresAt) {
    const nowMs = (params.now ?? new Date()).getTime();
    const expMs = new Date(params.expiresAt).getTime();
    // A malformed/unparseable expiry must never silently make a token valid forever.
    if (Number.isNaN(expMs) || nowMs > expMs) {
      return { valid: false, reason: 'expired' };
    }
  }
  return { valid: true };
}
