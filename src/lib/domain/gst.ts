export interface IndianState {
  code: string;
  name: string;
}

export const INDIAN_STATES: IndianState[] = [
  { code: '33', name: 'Tamil Nadu' },
  { code: '29', name: 'Karnataka' },
  { code: '32', name: 'Kerala' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '36', name: 'Telangana' },
  { code: '34', name: 'Puducherry' },
  { code: '27', name: 'Maharashtra' },
  { code: '24', name: 'Gujarat' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '19', name: 'West Bengal' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '21', name: 'Odisha' },
  { code: '10', name: 'Bihar' },
  { code: '06', name: 'Haryana' },
  { code: '03', name: 'Punjab' },
  { code: '18', name: 'Assam' },
  { code: '30', name: 'Goa' },
  { code: '20', name: 'Jharkhand' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '01', name: 'Jammu & Kashmir' },
];

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

export function isValidGSTIN(gstin: string): boolean {
  const normalized = gstin.trim().toUpperCase();
  if (!normalized) return false;
  return GSTIN_REGEX.test(normalized);
}

export function isValidPAN(pan: string): boolean {
  const normalized = pan.trim().toUpperCase();
  if (!normalized) return false;
  return PAN_REGEX.test(normalized);
}

export function getStateNameByCode(code: string): string {
  return INDIAN_STATES.find((s) => s.code === code)?.name ?? 'Tamil Nadu';
}

export function isIntraStateSupply(supplierStateCode: string, placeOfSupplyCode: string): boolean {
  return supplierStateCode.trim() === placeOfSupplyCode.trim();
}

export interface PanComplianceCheck {
  requiredWarning: boolean;
  message: string | null;
}

export function checkPanThreshold(
  grandTotalRupees: number,
  customerPan: string | undefined | null,
  thresholdRupees = 200000,
  enabled = true
): PanComplianceCheck {
  if (!enabled) {
    return { requiredWarning: false, message: null };
  }
  const hasPan = Boolean(customerPan && customerPan.trim().length > 0);
  if (grandTotalRupees > thresholdRupees && !hasPan) {
    return {
      requiredWarning: true,
      message: `Transaction exceeds ₹${thresholdRupees.toLocaleString('en-IN')}. Please review whether customer PAN is required under applicable rules.`,
    };
  }
  return { requiredWarning: false, message: null };
}
