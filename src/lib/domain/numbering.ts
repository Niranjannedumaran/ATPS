import type {
  Customer,
  CustomerDocumentKind,
  CustomerDocumentSequences,
  DatabaseState,
  ShopSettings,
} from '@/types/models';

/** GST invoices must stay within 16 characters. */
export const MAX_DOCUMENT_NUMBER_LENGTH = 16;
const DEFAULT_SEQUENCE_PADDING = 3;

export type CustomerDocumentKindWithoutItem = Exclude<CustomerDocumentKind, 'item'>;

export const EMPTY_CUSTOMER_SEQUENCES: CustomerDocumentSequences = {
  order: 0,
  estimate: 0,
  invoice: 0,
  receipt: 0,
  item: 0,
};

function asCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function sanitizePrefix(prefix: string | undefined, fallback: string): string {
  const clean = (prefix ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean || fallback;
}

function sanitizeCode(code: string | undefined, fallback = 'CUSTOMER'): string {
  const clean = (code ?? '').trim().toUpperCase().replace(/\s+/g, '-');
  return clean || fallback;
}

function trailingDigits(value: string | undefined): number {
  const match = /(\d+)\s*$/.exec(value ?? '');
  return match ? asCount(match[1]) : 0;
}

function documentPrefixFor(settings: ShopSettings, kind: CustomerDocumentKindWithoutItem): string {
  switch (kind) {
    case 'order':
      return sanitizePrefix(settings.orderPrefix, 'ORD');
    case 'estimate':
      return sanitizePrefix(settings.estimatePrefix, 'EST');
    case 'invoice':
      return sanitizePrefix(settings.invoicePrefix, 'INV');
    case 'receipt':
      return sanitizePrefix(settings.receiptPrefix, 'RCP');
  }
}

/**
 * Extract the per-customer sequence from a number that follows
 * `PREFIX/CUSTOMERCODE/SEQ`. Legacy global numbers (`PREFIX/FY/SEQ`) are ignored.
 */
export function parseCustomerDocumentSequence(
  documentNumber: string | undefined,
  prefix: string,
  customerCode: string
): number {
  if (!documentNumber) return 0;
  const expectedStart = `${sanitizePrefix(prefix, 'DOC')}/${sanitizeCode(customerCode)}/`;
  const normalized = documentNumber.trim().toUpperCase();
  if (!normalized.startsWith(expectedStart)) return 0;
  return trailingDigits(normalized.slice(expectedStart.length));
}

export function getStoredCustomerSequence(
  customer: Pick<Customer, 'documentSequences' | 'itemSequence'> | undefined,
  kind: CustomerDocumentKind
): number {
  if (!customer) return 0;
  const fromMap = asCount(customer.documentSequences?.[kind]);
  if (kind === 'item') {
    return Math.max(fromMap, asCount(customer.itemSequence));
  }
  return fromMap;
}

function findCustomer(state: DatabaseState, customerIdOrCode: string | Customer): Customer | undefined {
  if (typeof customerIdOrCode !== 'string') return customerIdOrCode;
  return state.customers.find((c) => c.id === customerIdOrCode || c.customerCode === customerIdOrCode);
}

/** Highest sequence already visible in saved documents for this customer. */
export function maxExistingCustomerSequence(
  state: DatabaseState,
  customerRef: string | Customer,
  kind: CustomerDocumentKind
): number {
  const customer = findCustomer(state, customerRef);
  if (!customer) return 0;
  const { settings } = state;
  let max = 0;

  if (kind === 'order') {
    const prefix = documentPrefixFor(settings, 'order');
    for (const inv of state.invoices) {
      if (inv.customerId !== customer.id && inv.customerSnapshot?.customerCode !== customer.customerCode) {
        continue;
      }
      max = Math.max(max, parseCustomerDocumentSequence(inv.orderRef, prefix, customer.customerCode));
    }
    return max;
  }

  if (kind === 'invoice') {
    const prefix = documentPrefixFor(settings, 'invoice');
    for (const inv of state.invoices) {
      if (inv.customerId !== customer.id && inv.customerSnapshot?.customerCode !== customer.customerCode) {
        continue;
      }
      max = Math.max(max, parseCustomerDocumentSequence(inv.invoiceNumber, prefix, customer.customerCode));
    }
    return max;
  }

  if (kind === 'estimate') {
    const prefix = documentPrefixFor(settings, 'estimate');
    for (const est of state.estimates) {
      if (est.customerId !== customer.id && est.customerSnapshot?.customerCode !== customer.customerCode) {
        continue;
      }
      max = Math.max(max, parseCustomerDocumentSequence(est.estimateNumber, prefix, customer.customerCode));
    }
    return max;
  }

  if (kind === 'receipt') {
    const prefix = documentPrefixFor(settings, 'receipt');
    for (const rec of state.receipts) {
      if (rec.customerId !== customer.id && rec.customerCode !== customer.customerCode) continue;
      max = Math.max(max, parseCustomerDocumentSequence(rec.receiptNumber, prefix, customer.customerCode));
    }
    return max;
  }

  // Item references are stored on document line items (e.g., APTS-01-001).
  for (const est of state.estimates) {
    if (est.customerId !== customer.id && est.customerSnapshot?.customerCode !== customer.customerCode) {
      continue;
    }
    for (const it of est.items ?? []) {
      max = Math.max(max, trailingDigits(it.customerItemRef));
    }
  }
  for (const inv of state.invoices) {
    if (inv.customerId !== customer.id && inv.customerSnapshot?.customerCode !== customer.customerCode) {
      continue;
    }
    for (const it of inv.items ?? []) {
      max = Math.max(max, trailingDigits(it.customerItemRef));
    }
  }
  return max;
}

/** Last issued/allocated sequence for a customer (stored counter vs. existing documents). */
export function resolveCustomerSequence(
  state: DatabaseState,
  customerRef: string | Customer,
  kind: CustomerDocumentKind
): number {
  const customer = findCustomer(state, customerRef);
  if (!customer) return 0;
  return Math.max(
    getStoredCustomerSequence(customer, kind),
    maxExistingCustomerSequence(state, customer, kind)
  );
}

/**
 * Format a per-customer document number: `PREFIX/CUSTOMERCODE/SEQ`
 * (e.g., `INV/APTS-01/001`). Sequence padding shrinks first, then the customer
 * code is compacted, so GST invoices always fit within 16 characters.
 */
export function formatCustomerDocumentNumber(
  prefix: string,
  customerCode: string,
  sequence: number,
  maxLength = MAX_DOCUMENT_NUMBER_LENGTH
): string {
  const safePrefix = sanitizePrefix(prefix, 'DOC');
  const code = sanitizeCode(customerCode);
  const seq = asCount(sequence) || 1;
  const seqStr = String(seq);
  const seqPadded = seqStr.padStart(DEFAULT_SEQUENCE_PADDING, '0');

  // Try progressively more compact forms. The full sequence segment is NEVER
  // truncated: slicing through it would make different sequences collapse to
  // the same GST number and defeat the collision-retry loop.
  const candidates: string[] = [
    `${safePrefix}/${code}/${seqPadded}`,
    `${safePrefix}/${code}/${seqStr}`,
  ];

  // Keep uniqueness by reducing the customer code to its numeric tail first.
  const digits = /(\d+)$/.exec(code)?.[1];
  if (digits) candidates.push(`${safePrefix}/${digits}/${seqStr}`);

  const codeBudget = maxLength - safePrefix.length - seqStr.length - 2; // two '/'
  if (codeBudget >= 1) {
    candidates.push(`${safePrefix}/${code.slice(-codeBudget)}/${seqStr}`);
  }

  for (const candidate of candidates) {
    if (candidate.length <= maxLength) return candidate;
  }

  // Last resort: shorten the prefix and code tail while preserving the full
  // sequence so numbers stay unique.
  const codeTail = digits ?? code;
  const prefixBudget = Math.max(1, maxLength - codeTail.length - seqStr.length - 2);
  const shortPrefix = safePrefix.slice(0, prefixBudget);
  const finalCodeBudget = Math.max(1, maxLength - shortPrefix.length - seqStr.length - 2);
  const shortCode = codeTail.slice(-finalCodeBudget);
  return `${shortPrefix}/${shortCode}/${seqStr}`;
}

export function formatCustomerItemRef(
  settings: Pick<ShopSettings, 'customerPrefix' | 'customerSeparator' | 'customerItemPrefix' | 'customerItemPadding'>,
  customer: Pick<Customer, 'customerCode'>,
  sequence: number
): string {
  const base =
    sanitizeCode(customer.customerCode) ||
    sanitizePrefix(settings.customerItemPrefix, 'APTS') ||
    sanitizePrefix(settings.customerPrefix, 'APTS');
  const separator = settings.customerSeparator ?? '-';
  const padding = Math.min(8, Math.max(1, Math.round(asCount(settings.customerItemPadding) || 3)));
  return `${base}${separator}${String(asCount(sequence) || 1).padStart(padding, '0')}`;
}

function existingNumbersForKind(state: DatabaseState, kind: CustomerDocumentKindWithoutItem): Set<string> {
  const set = new Set<string>();
  if (kind === 'invoice') {
    state.invoices.forEach((i) => set.add(i.invoiceNumber.trim().toUpperCase()));
  } else if (kind === 'estimate') {
    state.estimates.forEach((e) => set.add(e.estimateNumber.trim().toUpperCase()));
  } else if (kind === 'receipt') {
    state.receipts.forEach((r) => set.add(r.receiptNumber.trim().toUpperCase()));
  } else {
    state.invoices.forEach((i) => {
      if (i.orderRef?.trim()) set.add(i.orderRef.trim().toUpperCase());
    });
  }
  return set;
}

export function buildCustomerDocumentNumber(
  state: DatabaseState,
  customer: Customer,
  kind: CustomerDocumentKindWithoutItem,
  sequence: number
): { sequence: number; number: string } {
  const prefix = documentPrefixFor(state.settings, kind);
  const existing = existingNumbersForKind(state, kind);
  let seq = Math.max(1, asCount(sequence));
  let number = formatCustomerDocumentNumber(prefix, customer.customerCode, seq);
  // Collision safety net in case a legacy/custom number shares the formatted text.
  let guard = 0;
  while (existing.has(number.toUpperCase()) && guard < 100000) {
    seq += 1;
    number = formatCustomerDocumentNumber(prefix, customer.customerCode, seq);
    guard += 1;
  }
  return { sequence: seq, number };
}

/** Preview the next number for a customer without mutating state. */
export function nextCustomerDocumentNumber(
  state: DatabaseState,
  customerId: string,
  kind: CustomerDocumentKindWithoutItem
): { sequence: number; number: string } | null {
  const customer = state.customers.find((c) => c.id === customerId);
  if (!customer) return null;
  const nextSeq = resolveCustomerSequence(state, customer, kind) + 1;
  return buildCustomerDocumentNumber(state, customer, kind, nextSeq);
}

export function nextCustomerItemRef(
  state: DatabaseState,
  customerId: string,
  usedRefs: Set<string> = new Set()
): { sequence: number; ref: string } | null {
  const customer = state.customers.find((c) => c.id === customerId);
  if (!customer) return null;
  let seq = resolveCustomerSequence(state, customer, 'item') + 1;
  let ref = formatCustomerItemRef(state.settings, customer, seq);
  let guard = 0;
  while (usedRefs.has(ref.toUpperCase()) && guard < 100000) {
    seq += 1;
    ref = formatCustomerItemRef(state.settings, customer, seq);
    guard += 1;
  }
  return { sequence: seq, ref };
}

export function collectCustomerItemRefs(state: DatabaseState, customer: Customer): Set<string> {
  const refs = new Set<string>();
  for (const est of state.estimates) {
    if (est.customerId !== customer.id && est.customerSnapshot?.customerCode !== customer.customerCode) {
      continue;
    }
    for (const it of est.items ?? []) {
      if (it.customerItemRef?.trim()) refs.add(it.customerItemRef.trim().toUpperCase());
    }
  }
  for (const inv of state.invoices) {
    if (inv.customerId !== customer.id && inv.customerSnapshot?.customerCode !== customer.customerCode) {
      continue;
    }
    for (const it of inv.items ?? []) {
      if (it.customerItemRef?.trim()) refs.add(it.customerItemRef.trim().toUpperCase());
    }
  }
  return refs;
}

/**
 * Assign a customer-unique item reference (e.g. `APTS-01-001`) to every line
 * item that does not already have one. Existing references are preserved.
 */
export function assignMissingItemRefs<T extends { customerItemRef?: string }>(
  state: DatabaseState,
  customer: Customer,
  items: T[]
): { items: T[]; customer: Customer; assigned: number } {
  const existingRefs = collectCustomerItemRefs(state, customer);
  const usedRefs = new Set<string>(existingRefs);
  for (const it of items) {
    if (it.customerItemRef?.trim()) usedRefs.add(it.customerItemRef.trim().toUpperCase());
  }
  let seq = resolveCustomerSequence(state, customer, 'item');
  for (const it of items) {
    seq = Math.max(seq, trailingDigits(it.customerItemRef));
  }
  let assigned = 0;
  const nextItems = items.map((it) => {
    if (it.customerItemRef?.trim()) return it;
    let ref = '';
    let guard = 0;
    do {
      seq += 1;
      ref = formatCustomerItemRef(state.settings, customer, seq);
      guard += 1;
    } while (usedRefs.has(ref.toUpperCase()) && guard < 100000);
    usedRefs.add(ref.toUpperCase());
    assigned += 1;
    return { ...it, customerItemRef: ref };
  });
  return {
    items: nextItems,
    customer: assigned > 0 ? withCustomerSequence(customer, 'item', seq) : customer,
    assigned,
  };
}

export function withCustomerSequence(
  customer: Customer,
  kind: CustomerDocumentKind,
  sequence: number
): Customer {
  const existing: Partial<CustomerDocumentSequences> = { ...(customer.documentSequences ?? {}) };
  existing[kind] = Math.max(asCount(existing[kind]), asCount(sequence));
  if (kind === 'item') {
    existing.item = Math.max(asCount(customer.itemSequence), existing.item ?? 0);
  }
  return {
    ...customer,
    documentSequences: existing,
    ...(kind === 'item' ? { itemSequence: existing.item } : {}),
  };
}

/**
 * Ensure every customer's stored counters are at least as high as the highest
 * numbers already present in their historical documents. Prevents duplicates
 * after legacy imports, backup merges, or restores.
 */
export function reconcileCustomerSequences(state: DatabaseState): Customer[] {
  let stateForScan = state;
  return state.customers.map((customer) => {
    const kinds: CustomerDocumentKind[] = ['order', 'estimate', 'invoice', 'receipt', 'item'];
    let next = customer;
    for (const kind of kinds) {
      const seq = resolveCustomerSequence(stateForScan, customer, kind);
      next = withCustomerSequence(next, kind, seq);
    }
    return next;
  });
}
