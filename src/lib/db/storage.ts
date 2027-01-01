import type { DatabaseState } from '@/types/models';
import { todayISO } from '@/lib/utils';
import { reconcileCustomerSequences } from '@/lib/domain/numbering';
import { normalizeStars } from '@/lib/domain/customerRatings';
import {
  ALL_PERMISSIONS,
  createInitialEmptyDatabase,
  DEFAULT_ADMIN_PASSWORD_HASHES,
  DEFAULT_PAYMENT_HANDLERS,
} from './defaults';

const DB_NAME = 'apts_jewellers_crm_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'primary_state';

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

/**
 * Bring a loaded state (IndexedDB cache, Supabase snapshot, or restored backup)
 * up to the current schema without mutating the source object.
 */
export function normalizeDatabaseState(result: DatabaseState): DatabaseState {
  if (!result || !result.settings || !Array.isArray(result.admins)) {
    return createInitialEmptyDatabase();
  }
  // One-time seamless upgrade of default placeholder admin names
  const nameMap: Record<string, { displayName: string; username: string }> = {
    'Admin 01 (Owner)': { displayName: 'Father', username: 'father' },
    'Admin 02': { displayName: 'Rishi', username: 'rishi' },
    'Admin 03': { displayName: 'Wife', username: 'wife' },
    'Admin 04': { displayName: 'Jeeva', username: 'jeeva' },
  };
  const migratedAdmins = result.admins.map((a) => {
    const match = nameMap[a.displayName];
    const base = match ? { ...a, displayName: match.displayName, username: match.username } : a;
    const username = (base.username || '').toLowerCase();
    const defaultHash = DEFAULT_ADMIN_PASSWORD_HASHES[username];
    const storedPassword = base.password;
    // Upgrade legacy plaintext first-run passwords to their salted hash on load.
    const isLegacyPlainDefault =
      Boolean(defaultHash) && storedPassword === `${username}@123`;
    // Father (Admin 01) and Rishi (Admin 02) are the two full owner accounts
    // for this shop. Guarantee complete access even on pre-existing cloud/local
    // records created before Rishi was granted owner rights. Match by immutable
    // account id only — display names and usernames are user-editable, so
    // inferring ownership from them would let any admin self-promote on reload.
    const isFullAccessPrincipal = base.id === 'admin-01' || base.id === 'admin-02';
    return {
      ...base,
      ...(isFullAccessPrincipal
        ? { role: 'owner' as const, isOwner: true, permissions: [...ALL_PERMISSIONS] }
        : {}),
      // Only the four known first-run accounts get their hashed initial password
      // backfilled; unknown accounts without a password stay locked until reset.
      password: isLegacyPlainDefault
        ? defaultHash
        : storedPassword || defaultHash || '',
    };
  });
  const rawGold =
    Number.isFinite(result.settings.dailyGoldRate) && (result.settings.dailyGoldRate ?? 0) > 0
      ? (result.settings.dailyGoldRate as number)
      : 0;
  const rawSilver =
    Number.isFinite(result.settings.dailySilverRate) && (result.settings.dailySilverRate ?? 0) > 0
      ? (result.settings.dailySilverRate as number)
      : 0;
  // If rates exist without a date they cannot be trusted as "today's" rate:
  // leave the date blank so the auto-expiry effect resets them instead of applying stale prices.
  const dailyRateDate =
    result.settings.dailyRateDate || (rawGold > 0 || rawSilver > 0 ? '' : todayISO());
  const migratedSettings = {
    ...result.settings,
    paymentHandlers:
      Array.isArray(result.settings.paymentHandlers) && result.settings.paymentHandlers.length > 0
        ? result.settings.paymentHandlers
        : DEFAULT_PAYMENT_HANDLERS.map((h) => ({ ...h })),
    customerPrefix: result.settings.customerPrefix ?? 'APTS',
    customerSeparator: result.settings.customerSeparator ?? '-',
    customerPadding: result.settings.customerPadding ?? 2,
    customerItemPrefix: result.settings.customerItemPrefix ?? 'APTS',
    customerItemPadding: result.settings.customerItemPadding ?? 3,
    orderPrefix: result.settings.orderPrefix ?? 'ORD',
    digitalPortalEnabled: result.settings.digitalPortalEnabled ?? true,
    customerQrEnabled: result.settings.customerQrEnabled ?? true,
    upiQrEnabled: result.settings.upiQrEnabled ?? true,
    contactQrEnabled: result.settings.contactQrEnabled ?? false,
    qrExpiryDays: result.settings.qrExpiryDays ?? 365,
    dailyGoldRate: rawGold,
    dailySilverRate: rawSilver,
    dailyRateDate,
  };
  const fallback = createInitialEmptyDatabase();
  const arrayOr = <T,>(value: T[] | undefined | null): T[] => (Array.isArray(value) ? value : []);
  const withNormalizedBase: DatabaseState = {
    ...result,
    settings: migratedSettings,
    admins: migratedAdmins,
    customers: arrayOr(result.customers),
    customerNotes: arrayOr(result.customerNotes),
    customerActivities: arrayOr(result.customerActivities),
    products: arrayOr(result.products),
    inventoryMovements: arrayOr(result.inventoryMovements),
    metalRates: arrayOr(result.metalRates),
    rateHistory: arrayOr(result.rateHistory),
    estimates: arrayOr(result.estimates),
    invoices: arrayOr(result.invoices),
    receipts: arrayOr(result.receipts),
    paymentReversals: arrayOr(result.paymentReversals),
    expenses: arrayOr(result.expenses),
    auditLogs: arrayOr(result.auditLogs),
    sequences: result.sequences ?? fallback.sequences,
    qrTokens: arrayOr(result.qrTokens),
    qrAccessLogs: arrayOr(result.qrAccessLogs),
  };
  const customersWithStars = withNormalizedBase.customers.map((c) => ({
    ...c,
    loyaltyStars: normalizeStars(c.loyaltyStars) || undefined,
    behaviourStars: normalizeStars(c.behaviourStars) || undefined,
  }));
  return {
    ...withNormalizedBase,
    customers: reconcileCustomerSequences({ ...withNormalizedBase, customers: customersWithStars }),
  };
}

export async function loadDatabaseState(): Promise<DatabaseState> {
  try {
    const db = await openIndexedDb();
    return await new Promise<DatabaseState>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => {
        const result = req.result as DatabaseState | undefined;
        if (result && result.settings && Array.isArray(result.admins)) {
          resolve(normalizeDatabaseState(result));
        } else {
          resolve(createInitialEmptyDatabase());
        }
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to read database state.'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    return createInitialEmptyDatabase();
  }
}

export async function saveDatabaseState(state: DatabaseState): Promise<void> {
  const db = await openIndexedDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(state, STATE_KEY);
    req.onerror = () => reject(req.error ?? new Error('Failed to persist database state.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
  });
}

export function formatDocNumber(prefix: string, fy: string, seq: number): string {
  const padded = String(seq).padStart(4, '0');
  const full = `${prefix}/${fy}/${padded}`;
  // Enforce GST maximum 16-character invoice number rule
  return full.length > 16 ? full.slice(0, 16) : full;
}

export function formatCode(prefix: string, seq: number): string {
  return `#${prefix}${String(seq).padStart(4, '0')}`;
}

export function formatCustomerCode(
  prefix = 'APTS',
  separator = '-',
  padding = 2,
  seq: number
): string {
  return `${prefix}${separator}${String(seq).padStart(Math.max(1, padding), '0')}`;
}

export function formatCustomerItemRef(
  prefix = 'APTS',
  separator = '-',
  padding = 3,
  seq: number
): string {
  return `${prefix}${separator}${String(seq).padStart(Math.max(1, padding), '0')}`;
}
