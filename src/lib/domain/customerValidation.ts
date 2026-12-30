import { isValidGSTIN, isValidPAN } from './gst';
import { validateStarPatch, type CustomerStarRatings } from './customerRatings';

export interface CustomerProfileInput extends CustomerStarRatings {
  fullName?: string;
  phone?: string;
  altPhone?: string;
  email?: string;
  gstin?: string;
  pan?: string;
  pincode?: string;
}

export interface NormalizedCustomerProfile extends CustomerStarRatings {
  fullName: string;
  phone: string;
  altPhone?: string;
  email?: string;
  gstin?: string;
  pan?: string;
  pincode?: string;
}

/**
 * Central customer profile validation used by addCustomer/updateCustomer so
 * blank names, malformed phones/GSTIN/PAN/email and invalid star values can
 * never silently enter the database.
 */
export function validateCustomerProfile(
  input: CustomerProfileInput,
  options: { partial?: boolean } = {}
): { ok: true; value: NormalizedCustomerProfile } | { ok: false; error: string } {
  const partial = options.partial ?? false;

  const fullName = (input.fullName ?? '').trim();
  if (!partial || input.fullName !== undefined) {
    if (!fullName) return { ok: false, error: 'Customer name is required.' };
  }

  const phoneRaw = (input.phone ?? '').trim();
  const phoneDigits = phoneRaw.replace(/\D/g, '');
  if (!partial || input.phone !== undefined) {
    if (!phoneRaw || phoneDigits.length < 7 || phoneDigits.length > 15) {
      return { ok: false, error: 'Please enter a valid phone number (7–15 digits).' };
    }
  }

  const altPhone = (input.altPhone ?? '').trim();
  if (altPhone) {
    const altDigits = altPhone.replace(/\D/g, '');
    if (altDigits.length < 7 || altDigits.length > 15) {
      return { ok: false, error: 'Alternative phone number must contain 7–15 digits.' };
    }
  }

  const email = (input.email ?? '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }

  const gstin = (input.gstin ?? '').trim().toUpperCase();
  if (gstin && !isValidGSTIN(gstin)) {
    return { ok: false, error: 'Invalid GSTIN format (expected e.g., 33ABCDE1234F1Z5).' };
  }

  const pan = (input.pan ?? '').trim().toUpperCase();
  if (pan && !isValidPAN(pan)) {
    return { ok: false, error: 'Invalid PAN format (expected e.g., ABCDE1234F).' };
  }

  const pincode = (input.pincode ?? '').trim();
  if (pincode && !/^\d{6}$/.test(pincode)) {
    return { ok: false, error: 'PIN code must be 6 digits.' };
  }

  const starError = validateStarPatch({
    loyaltyStars: input.loyaltyStars,
    behaviourStars: input.behaviourStars,
  });
  if (starError) return { ok: false, error: starError };

  return {
    ok: true,
    value: {
      fullName,
      phone: phoneRaw,
      altPhone: altPhone || undefined,
      email: email || undefined,
      gstin: gstin || undefined,
      pan: pan || undefined,
      pincode: pincode || undefined,
      loyaltyStars: input.loyaltyStars,
      behaviourStars: input.behaviourStars,
    },
  };
}
