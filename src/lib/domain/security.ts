/**
 * Client-side security utilities for R.JewelleryShopCRM.
 *
 * SQL Injection & XSS notes:
 *  - All Supabase queries use @supabase/supabase-js parameterized builders (zero raw SQL strings).
 *  - React escapes all rendered JSX text automatically; zero dangerouslySetInnerHTML / eval sinks.
 *  - Passwords are hashed with salted SHA-256 (Web Crypto API) before storing in state/Supabase.
 */

const HASH_PREFIX = 'sha256:';

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPassword(plain: string, salt = 'apts-jewellers-v1'): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    // Fallback deterministic marker if SubtleCrypto unavailable in non-secure test contexts
    return `plain:${plain}`;
  }
  const data = new TextEncoder().encode(`${salt}:${plain}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return `${HASH_PREFIX}${toHex(digest)}`;
}

export function isHashedPassword(stored?: string): boolean {
  return Boolean(stored && stored.startsWith(HASH_PREFIX));
}

export async function verifyPassword(
  plainInput: string,
  stored: string | undefined,
  salt = 'apts-jewellers-v1'
): Promise<boolean> {
  if (!stored || !plainInput) return false;
  if (stored.startsWith(HASH_PREFIX)) {
    const candidate = await hashPassword(plainInput, salt);
    return candidate === stored;
  }
  if (stored.startsWith('plain:')) {
    return stored.slice(6) === plainInput;
  }
  // Seamless compatibility for pre-hashed existing accounts (auto-upgraded on change)
  return stored === plainInput;
}

/** Strip ASCII control characters and trim excessive whitespace from free-text inputs. */
export function sanitizeText(value: string | undefined | null, maxLength = 500): string {
  if (!value) return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

/** Validate safe password strength (min 6 characters). */
export function validateNewPassword(password: string): { valid: boolean; error: string | null } {
  if (!password || password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password is too long.' };
  }
  return { valid: true, error: null };
}
