import type { DatabaseState } from '@/types/models';
import { recomputeInvoiceBalances } from './payments';

export const BACKUP_SCHEMA_VERSION = '1.0.0';
export const APP_VERSION = '1.0.0';

export interface BackupPayload {
  schemaVersion: string;
  appVersion: string;
  exportedAt: string;
  shopName: string;
  integrity: {
    checksum: string;
    counts: Record<string, number>;
  };
  data: DatabaseState;
}

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  payload?: BackupPayload;
  summary?: {
    customers: number;
    products: number;
    metalRates: number;
    rateHistory: number;
    estimates: number;
    invoices: number;
    receipts: number;
    expenses: number;
    inventoryMovements: number;
    admins: number;
  };
}

/** Deterministic lightweight FNV-1a checksum string for integrity verification. */
export function computeChecksum(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createBackupPayload(state: DatabaseState): BackupPayload {
  const serialized = JSON.stringify(state);
  const checksum = computeChecksum(serialized);
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    shopName: state.settings.shopName,
    integrity: {
      checksum,
      counts: {
        admins: state.admins.length,
        customers: state.customers.length,
        products: state.products.length,
        inventoryMovements: state.inventoryMovements.length,
        metalRates: state.metalRates.length,
        rateHistory: state.rateHistory.length,
        estimates: state.estimates.length,
        invoices: state.invoices.length,
        receipts: state.receipts.length,
        expenses: state.expenses.length,
      },
    },
    data: state,
  };
}

export function validateBackupJson(rawJson: string): BackupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { valid: false, errors: ['Invalid JSON file format.'], warnings };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, errors: ['Backup root must be a JSON object.'], warnings };
  }

  const candidate = parsed as Partial<BackupPayload>;
  if (!candidate.schemaVersion) {
    errors.push('Missing schemaVersion metadata.');
  }
  if (!candidate.data || typeof candidate.data !== 'object') {
    errors.push('Missing data payload section.');
    return { valid: false, errors, warnings };
  }

  const data = candidate.data as Partial<DatabaseState>;
  const requiredArrays: Array<keyof DatabaseState> = [
    'admins',
    'customers',
    'products',
    'invoices',
    'receipts',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(data[key])) {
      errors.push(`Missing or invalid array section: "${String(key)}".`);
    }
  }
  if (!data.settings) {
    errors.push('Missing shop settings section.');
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  const computed = computeChecksum(JSON.stringify(candidate.data));
  if (candidate.integrity?.checksum && candidate.integrity.checksum !== computed) {
    warnings.push(
      'Checksum mismatch detected. The backup file may have been edited externally after export.'
    );
  }

  const full = candidate.data as DatabaseState;
  return {
    valid: true,
    errors,
    warnings,
    payload: candidate as BackupPayload,
    summary: {
      customers: full.customers?.length ?? 0,
      products: full.products?.length ?? 0,
      metalRates: full.metalRates?.length ?? 0,
      rateHistory: full.rateHistory?.length ?? 0,
      estimates: full.estimates?.length ?? 0,
      invoices: full.invoices?.length ?? 0,
      receipts: full.receipts?.length ?? 0,
      expenses: full.expenses?.length ?? 0,
      inventoryMovements: full.inventoryMovements?.length ?? 0,
      admins: full.admins?.length ?? 0,
    },
  };
}

function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): { merged: T[]; added: number; skipped: number } {
  const seen = new Set(existing.map((e) => e.id));
  const merged = [...existing];
  let added = 0;
  let skipped = 0;
  for (const item of incoming ?? []) {
    if (!item?.id || seen.has(item.id)) {
      skipped++;
      continue;
    }
    seen.add(item.id);
    merged.push(item);
    added++;
  }
  return { merged, added, skipped };
}

export function mergeDatabaseStates(
  current: DatabaseState,
  incoming: DatabaseState
): { next: DatabaseState; addedTotal: number; skippedTotal: number } {
  const admins = mergeById(current.admins, incoming.admins);
  const customers = mergeById(current.customers, incoming.customers);
  const customerNotes = mergeById(current.customerNotes, incoming.customerNotes);
  const customerActivities = mergeById(current.customerActivities, incoming.customerActivities);
  const products = mergeById(current.products, incoming.products);
  const inventoryMovements = mergeById(current.inventoryMovements, incoming.inventoryMovements);
  const metalRates = mergeById(current.metalRates, incoming.metalRates);
  const rateHistory = mergeById(current.rateHistory, incoming.rateHistory);
  const estimates = mergeById(current.estimates, incoming.estimates);
  const invoices = mergeById(current.invoices, incoming.invoices);
  const receipts = mergeById(current.receipts, incoming.receipts);
  const paymentReversals = mergeById(current.paymentReversals, incoming.paymentReversals);
  const expenses = mergeById(current.expenses, incoming.expenses);
  const auditLogs = mergeById(current.auditLogs, incoming.auditLogs);
  const qrTokens = mergeById(current.qrTokens ?? [], incoming.qrTokens ?? []);
  const qrAccessLogs = mergeById(current.qrAccessLogs ?? [], incoming.qrAccessLogs ?? []);

  const addedTotal =
    admins.added +
    customers.added +
    products.added +
    estimates.added +
    invoices.added +
    receipts.added +
    expenses.added;
  const skippedTotal =
    admins.skipped +
    customers.skipped +
    products.skipped +
    estimates.skipped +
    invoices.skipped +
    receipts.skipped +
    expenses.skipped;

  // Reconcile invoice paid/balance/status from the merged receipts so an older
  // local invoice snapshot can't keep a stale balance after newer receipts merge.
  const reconciledInvoices = recomputeInvoiceBalances(invoices.merged, receipts.merged);

  return {
    addedTotal,
    skippedTotal,
    next: {
      settings: current.settings,
      admins: admins.merged,
      customers: customers.merged,
      customerNotes: customerNotes.merged,
      customerActivities: customerActivities.merged,
      products: products.merged,
      inventoryMovements: inventoryMovements.merged,
      metalRates: metalRates.merged,
      rateHistory: rateHistory.merged,
      estimates: estimates.merged,
      invoices: reconciledInvoices,
      receipts: receipts.merged,
      paymentReversals: paymentReversals.merged,
      expenses: expenses.merged,
      auditLogs: auditLogs.merged,
      qrTokens: qrTokens.merged,
      qrAccessLogs: qrAccessLogs.merged,
      sequences: {
        financialYear: current.sequences.financialYear,
        customerSeq: Math.max(current.sequences.customerSeq, incoming.sequences?.customerSeq ?? 0),
        productSeq: Math.max(current.sequences.productSeq, incoming.sequences?.productSeq ?? 0),
        estimateSeq: Math.max(current.sequences.estimateSeq, incoming.sequences?.estimateSeq ?? 0),
        invoiceSeq: Math.max(current.sequences.invoiceSeq, incoming.sequences?.invoiceSeq ?? 0),
        receiptSeq: Math.max(current.sequences.receiptSeq, incoming.sequences?.receiptSeq ?? 0),
        expenseSeq: Math.max(current.sequences.expenseSeq, incoming.sequences?.expenseSeq ?? 0),
      },
    },
  };
}
