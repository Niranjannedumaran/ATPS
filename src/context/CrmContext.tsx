import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AdminProfile,
  AuditLog,
  Customer,
  CustomerActivity,
  CustomerNote,
  DatabaseState,
  DocumentLineItem,
  Estimate,
  EstimateStatus,
  Expense,
  ExpenseCategory,
  InventoryMovement,
  InventoryMovementType,
  Invoice,
  InvoiceQrToken,
  MetalRate,
  NavPage,
  PermissionKey,
  Product,
  QrAccessLog,
  Receipt,
  ReceiptAllocation,
  ShopSettings,
} from '@/types/models';
import { createInitialEmptyDatabase } from '@/lib/db/defaults';
import {
  formatCode,
  formatCustomerCode,
  formatDocNumber,
  loadDatabaseState,
  normalizeDatabaseState,
  saveDatabaseState,
} from '@/lib/db/storage';
import { isSupabaseConfigured, getSupabaseConfigInfo } from '@/lib/db/supabaseClient';
import {
  appendQrAccessLogToCloud,
  fetchWorkspaceUpdatedAt,
  isNewerTimestamp,
  pullStateFromSupabase,
  pushStateToSupabase,
  subscribeToWorkspaceState,
  testSupabaseConnection,
  type RealtimeStatus,
} from '@/lib/db/supabaseSync';
import { createId, nowISO, todayISO } from '@/lib/utils';
import {
  calculateDocumentValuation,
  type MetalType,
  type OldGoldExchangeInput,
  type ValuationItemInput,
} from '@/lib/domain/valuation';
import { getStateNameByCode } from '@/lib/domain/gst';
import {
  computeAdvanceAllocationPlan,
  computeSettlementAllocations,
  recomputeInvoiceBalances,
  requireResponsibleAdmin,
  validateSplitPayments,
  type PaymentMethod,
  type SplitPaymentPart,
} from '@/lib/domain/payments';
import { mergeDatabaseStates } from '@/lib/domain/backup';
import { validateCustomerProfile } from '@/lib/domain/customerValidation';
import { normalizeStars, validateStarPatch } from '@/lib/domain/customerRatings';
import { addPaise, formatINR, fromPaise, roundGrams, subPaise, toPaise } from '@/lib/domain/money';
import { generateOpaqueQrToken, isTokenValid } from '@/lib/domain/qr';
import {
  assignMissingItemRefs,
  buildCustomerDocumentNumber,
  EMPTY_CUSTOMER_SEQUENCES,
  resolveCustomerSequence,
  withCustomerSequence,
} from '@/lib/domain/numbering';
import {
  hashPassword,
  isHashedPassword,
  validateNewPassword,
  verifyPassword,
} from '@/lib/domain/security';
import {
  buildDailyRateHistoryEntries,
  isDailyRateExpired,
  toSafeRate,
  validateRateInput,
} from '@/lib/domain/dailyRates';

interface BillingDraft {
  sourceEstimateId?: string;
  sourceEstimateNumber?: string;
  customerId?: string;
  items: ValuationItemInput[];
  invoiceDiscount?: number;
  exchange?: OldGoldExchangeInput;
  notes?: string;
}

interface CrmContextValue {
  db: DatabaseState;
  loading: boolean;
  isAuthenticated: boolean;
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  changeOwnPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  activeAdmin: AdminProfile;
  switchAdmin: (
    adminId: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  hasPermission: (perm: PermissionKey) => boolean;
  activePage: NavPage;
  setActivePage: (page: NavPage) => void;
  selectedCustomerId: string | null;
  openCustomerDetail: (customerId: string) => void;
  billingDraft: BillingDraft | null;
  setBillingDraft: (draft: BillingDraft | null) => void;
  openEstimateInBuilder: (estimateId: string) => void;
  moveProductToEstimate: (product: Product) => void;
  estimatePrefillProducts: Product[];
  clearEstimatePrefill: () => void;
  printInvoiceId: string | null;
  setPrintInvoiceId: (id: string | null) => void;
  printReceiptId: string | null;
  setPrintReceiptId: (id: string | null) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  // Actions
  updateSettings: (patch: Partial<ShopSettings>) => void;
  updateAdminProfile: (
    adminId: string,
    patch: Partial<AdminProfile>
  ) => Promise<{ ok: boolean; error?: string }>;
  addCustomer: (input: Omit<Customer, 'id' | 'customerCode' | 'createdAt' | 'updatedAt' | 'createdBy' | 'archived'>) => { ok: boolean; customer?: Customer; duplicateWarning?: string; error?: string };
  updateCustomer: (id: string, patch: Partial<Customer>) => { ok: boolean; error?: string };
  rateCustomer: (
    customerId: string,
    ratings: { loyaltyStars?: number; behaviourStars?: number }
  ) => { ok: boolean; error?: string };
  archiveCustomer: (id: string, archived: boolean) => void;
  addCustomerNote: (customerId: string, noteType: CustomerNote['noteType'], content: string, followUpDate?: string) => void;
  toggleNoteComplete: (noteId: string, completed: boolean) => void;

  addProduct: (input: Omit<Product, 'id' | 'productCode' | 'defaultNetWeight' | 'stockStatus' | 'createdAt' | 'updatedAt' | 'createdBy'>) => { ok: boolean; product?: Product; error?: string };
  updateProduct: (id: string, patch: Partial<Product>) => { ok: boolean; error?: string };
  recordInventoryMovement: (params: {
    productId: string;
    movementType: InventoryMovementType;
    quantityDelta: number;
    weightDelta: number;
    huid?: string;
    referenceType?: InventoryMovement['referenceType'];
    referenceId?: string;
    referenceNumber?: string;
    remarks?: string;
  }) => { ok: boolean; error?: string };

  saveDailyRates: (params: {
    goldRate: number;
    silverRate: number;
  }) => { ok: boolean; error?: string };
  clearDailyRates: () => { ok: boolean; error?: string };
  upsertMetalRate: (params: {
    id?: string;
    metalType: MetalType;
    qualityLabel: string;
    purityPercent: number;
    ratePerGram: number;
    effectiveDate?: string;
    effectiveTime?: string;
    remarks?: string;
  }) => { ok: boolean; rate?: MetalRate; error?: string };
  deleteMetalRate: (rateId: string) => { ok: boolean; error?: string };

  saveEstimate: (params: {
    id?: string;
    customerId: string;
    estimateDate: string;
    validUntil?: string;
    placeOfSupplyCode: string;
    items: ValuationItemInput[];
    invoiceDiscount: number;
    exchange?: OldGoldExchangeInput;
    notes?: string;
    status?: EstimateStatus;
    responsibleAdminId?: string;
  }) => { ok: boolean; estimate?: Estimate; error?: string };
  updateEstimateStatus: (estimateId: string, status: EstimateStatus) => void;
  convertEstimateToInvoice: (estimateId: string, responsibleAdminId?: string) => { ok: boolean; invoice?: Invoice; error?: string };

  createInvoice: (params: {
    customerId: string;
    invoiceDate: string;
    deliveryDate?: string;
    paymentTerms?: string;
    placeOfSupplyCode: string;
    items: ValuationItemInput[];
    invoiceDiscount: number;
    exchange?: OldGoldExchangeInput;
    notes?: string;
    sourceEstimateId?: string;
    sourceEstimateNumber?: string;
    sameAsBilling?: boolean;
    consigneeSnapshot?: Invoice['consigneeSnapshot'];
    orderRef?: string;
    salespersonName?: string;
    reverseCharge?: boolean;
    responsibleAdminId?: string;
    deductStock?: boolean;
  }) => { ok: boolean; invoice?: Invoice; error?: string };
  cancelInvoice: (invoiceId: string, reason: string) => { ok: boolean; error?: string };

  createReceipt: (params: {
    receiptDate: string;
    customerId: string;
    allocations: ReceiptAllocation[];
    amountReceived: number;
    paymentMethod: PaymentMethod;
    splitPayments: SplitPaymentPart[];
    transactionRef?: string;
    remarks?: string;
    manualGoldRate?: number;
    manualSilverRate?: number;
    manualRateNote?: string;
    responsibleAdminId: string;
    paymentHandlerId?: string;
    relatedEstimateId?: string;
  }) => { ok: boolean; receipt?: Receipt; error?: string };
  settleOutstanding: (params: {
    customerId: string;
    invoiceId?: string;
    /** Omit/undefined = full settlement; positive amount = partial oldest-first allocation. */
    amount?: number;
    receiptDate: string;
    paymentMethod: Exclude<PaymentMethod, 'split'>;
    transactionRef?: string;
    remarks?: string;
    responsibleAdminId: string;
    paymentHandlerId?: string;
  }) => {
    ok: boolean;
    receipt?: Receipt;
    settledAmount?: number;
    invoiceCount?: number;
    remainingOutstanding?: number;
    isFullSettlement?: boolean;
    error?: string;
  };
  cancelReceipt: (receiptId: string, reason: string) => { ok: boolean; error?: string };
  /** Adjust a customer's existing unallocated advance receipts against open invoices. */
  allocateAdvanceToOutstanding: (
    customerId: string,
    invoiceId?: string
  ) => {
    ok: boolean;
    allocatedAmount?: number;
    invoiceCount?: number;
    remainingOutstanding?: number;
    error?: string;
  };

  addExpense: (params: {
    category: ExpenseCategory;
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    expenseDate: string;
    vendor?: string;
    responsibleAdminId?: string;
    remarks?: string;
  }) => { ok: boolean; expense?: Expense; error?: string };

  restoreBackup: (incoming: DatabaseState) => void;
  mergeBackup: (incoming: DatabaseState) => { addedTotal: number; skippedTotal: number };

  // Supabase Cloud Sync
  supabaseConfigured: boolean;
  supabaseUrl: string;
  cloudStatus: 'idle' | 'syncing' | 'connected' | 'needs_migration' | 'error';
  cloudMessage: string;
  liveSyncMode: 'off' | 'connecting' | 'realtime' | 'polling';
  lastSyncedAt: string | null;
  checkCloudConnection: () => Promise<{ ok: boolean; message: string }>;
  pushToCloud: () => Promise<{ ok: boolean; message: string }>;
  pullFromCloud: () => Promise<{ ok: boolean; message: string }>;

  // Secure Digital Customer QR Tokens
  getActiveQrTokenForInvoice: (invoiceId: string) => InvoiceQrToken | undefined;
  regenerateInvoiceQrToken: (invoiceId: string) => InvoiceQrToken | undefined;
  revokeInvoiceQrToken: (invoiceId: string) => void;
  logQrAccess: (entry: Omit<QrAccessLog, 'id' | 'createdAt'>) => void;
}

const CrmContext = createContext<CrmContextValue | null>(null);

const THEME_KEY = 'apts_crm_theme';
const SESSION_AUTH_KEY = 'apts_crm_session_admin_id'; // legacy sessionStorage key
const AUTH_CACHE_KEY = 'apts_crm_auth_cache_v1';
/**
 * Browser session cache lifetime. After the last activity (or tab/browser exit,
 * whose timestamp is flushed on pagehide) the admin can re-enter without login
 * for 15 minutes; afterwards the cached session expires and login is required.
 */
const SESSION_CACHE_MS = 15 * 60 * 1000;

interface CachedAuthSession {
  adminId: string;
  lastActivityAt: number;
}

function readCachedAuthSession(): CachedAuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAuthSession>;
    if (
      typeof parsed.adminId !== 'string' ||
      !parsed.adminId ||
      typeof parsed.lastActivityAt !== 'number'
    ) {
      localStorage.removeItem(AUTH_CACHE_KEY);
      return null;
    }
    if (Date.now() - parsed.lastActivityAt > SESSION_CACHE_MS) {
      localStorage.removeItem(AUTH_CACHE_KEY);
      return null;
    }
    return { adminId: parsed.adminId, lastActivityAt: parsed.lastActivityAt };
  } catch {
    return null;
  }
}

function writeCachedAuthSession(adminId: string): void {
  try {
    const session: CachedAuthSession = { adminId, lastActivityAt: Date.now() };
    localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(session));
  } catch {
    // Private mode / storage unavailable — in-memory auth still works for the tab.
  }
}

function clearCachedAuthSession(): void {
  try {
    localStorage.removeItem(AUTH_CACHE_KEY);
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(SESSION_AUTH_KEY);
  } catch {
    // ignore
  }
}

/** One-time migration from the old sessionStorage-only login. */
function migrateLegacySession(): CachedAuthSession | null {
  try {
    const legacy = sessionStorage.getItem(SESSION_AUTH_KEY);
    if (legacy) {
      writeCachedAuthSession(legacy);
      sessionStorage.removeItem(SESSION_AUTH_KEY);
      return { adminId: legacy, lastActivityAt: Date.now() };
    }
  } catch {
    // ignore
  }
  return null;
}

function getInitialAuth(): { adminId: string; authenticated: boolean } {
  const cached = readCachedAuthSession() ?? migrateLegacySession();
  if (cached) return { adminId: cached.adminId, authenticated: true };
  return { adminId: 'admin-01', authenticated: false };
}

function recalculateInvoicesWithReceipts(
  invoices: Invoice[],
  receipts: Receipt[]
): Invoice[] {
  return recomputeInvoiceBalances(invoices, receipts) as Invoice[];
}

function stockStatusFromQty(qty: number): Product['stockStatus'] {
  if (qty <= 0) return 'out_of_stock';
  if (qty <= 2) return 'low_stock';
  return 'in_stock';
}

export const CrmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<DatabaseState>(() => createInitialEmptyDatabase());
  const [loading, setLoading] = useState(true);
  const [initialAuth] = useState(getInitialAuth);
  const [activeAdminId, setActiveAdminIdState] = useState<string>(initialAuth.adminId);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(initialAuth.authenticated);
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [billingDraft, setBillingDraft] = useState<BillingDraft | null>(null);
  const [estimatePrefillProducts, setEstimatePrefillProducts] = useState<Product[]>([]);
  const [printInvoiceId, setPrintInvoiceId] = useState<string | null>(null);
  const [printReceiptId, setPrintReceiptId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      return typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
    } catch {
      return 'light';
    }
  });
  const [today, setToday] = useState<string>(() => todayISO());
  const [cloudStatus, setCloudStatus] = useState<CrmContextValue['cloudStatus']>('idle');
  const [cloudMessage, setCloudMessage] = useState<string>(
    isSupabaseConfigured
      ? 'Supabase configured. Click Test Connection to verify cloud table.'
      : 'Running in local IndexedDB mode.'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [liveSyncMode, setLiveSyncMode] = useState<CrmContextValue['liveSyncMode']>(() =>
    isSupabaseConfigured ? 'connecting' : 'off'
  );
  const syncTimerRef = useRef<number | null>(null);
  const cloudReadyRef = useRef(false);
  const lastSyncedAtRef = useRef<string | null>(null);
  const pendingPushRef = useRef(false);
  const remoteCheckInFlightRef = useRef(false);
  const isPortalSessionRef = useRef(
    typeof window !== 'undefined' && /^#\/portal\//.test(window.location.hash)
  );

  const dbRef = useRef(db);
  dbRef.current = db;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage may be unavailable in private browsing; theme still applies in-memory.
    }
  }, [theme]);

  // Track whether this tab is viewing the public customer PDF portal. Portal
  // browsers must never write a full (possibly stale) CRM snapshot to cloud.
  useEffect(() => {
    const syncPortalFlag = () => {
      isPortalSessionRef.current =
        typeof window !== 'undefined' && /^#\/portal\//.test(window.location.hash);
    };
    window.addEventListener('hashchange', syncPortalFlag);
    return () => window.removeEventListener('hashchange', syncPortalFlag);
  }, []);

  const applyCloudState = useCallback(
    (raw: DatabaseState, updatedAt?: string, message?: string) => {
      const cloudState = normalizeDatabaseState(raw);
      dbRef.current = cloudState;
      setDb(cloudState);
      saveDatabaseState(cloudState).catch(() => {});
      cloudReadyRef.current = true;
      lastSyncedAtRef.current = updatedAt ?? null;
      if (updatedAt) setLastSyncedAt(updatedAt);
      if (message) setCloudMessage(message);
      setCloudStatus('connected');
    },
    []
  );

  // Pull the full snapshot only when another device has written a newer version.
  const refreshFromCloudIfNewer = useCallback(
    async (remoteUpdatedAt?: string) => {
      if (!isSupabaseConfigured || isPortalSessionRef.current) return false;
      if (pendingPushRef.current || syncTimerRef.current !== null) return false;

      let candidateUpdatedAt = remoteUpdatedAt;
      if (!candidateUpdatedAt) {
        if (remoteCheckInFlightRef.current) return false;
        remoteCheckInFlightRef.current = true;
        try {
          const meta = await fetchWorkspaceUpdatedAt();
          if (!meta.ok || !meta.updatedAt) return false;
          candidateUpdatedAt = meta.updatedAt;
        } finally {
          remoteCheckInFlightRef.current = false;
        }
      }

      if (!isNewerTimestamp(candidateUpdatedAt, lastSyncedAtRef.current)) return false;

      const pulled = await pullStateFromSupabase();
      if (pulled.ok && pulled.state) {
        applyCloudState(
          pulled.state,
          pulled.updatedAt ?? candidateUpdatedAt,
          'Live update received from another device.'
        );
        return true;
      }
      return false;
    },
    [applyCloudState]
  );

  // Supabase-First Startup: always load live data from Supabase when configured,
  // with IndexedDB acting as fast local cache if offline.
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      const localState = await loadDatabaseState();
      if (!active) return;

      if (!isSupabaseConfigured) {
        setDb(localState);
        setLoading(false);
        return;
      }

      setCloudStatus('syncing');
      const pulled = await pullStateFromSupabase();
      if (!active) return;

      if (pulled.ok && pulled.state) {
        // Cloud has authoritative live data — load it and cache locally
        applyCloudState(pulled.state, pulled.updatedAt, pulled.message);
      } else if (pulled.empty && !isPortalSessionRef.current) {
        // Connected & table exists, first run — push local state to Supabase immediately
        setDb(localState);
        const pushed = await pushStateToSupabase(
          localState,
          localState.admins[0]?.displayName || 'System'
        );
        if (!active) return;
        cloudReadyRef.current = pushed.ok;
        lastSyncedAtRef.current = pushed.updatedAt ?? null;
        setCloudStatus(pushed.ok ? 'connected' : 'error');
        if (pushed.updatedAt) setLastSyncedAt(pushed.updatedAt);
        setCloudMessage(
          pushed.ok
            ? 'Connected to Supabase! Initial workspace data saved to cloud.'
            : pushed.message
        );
      } else {
        // Offline or migration missing — fall back to local cache gracefully
        setDb(localState);
        cloudReadyRef.current = false;
        setCloudStatus(pulled.needsMigration ? 'needs_migration' : 'error');
        setCloudMessage(pulled.message);
      }
      setLoading(false);
    };
    bootstrap();
    return () => {
      active = false;
    };
  }, [applyCloudState]);

  const commit = useCallback((updater: (prev: DatabaseState) => DatabaseState) => {
    // Compute synchronously from the latest ref so sequential actions in one handler
    // (e.g. createInvoice -> createReceipt) see each other's results immediately.
    const next = updater(dbRef.current);
    dbRef.current = next;
    setDb(next);
    saveDatabaseState(next).catch((err) => {
      console.error('Failed to persist IndexedDB cache:', err);
    });
    if (!isSupabaseConfigured || !cloudReadyRef.current || isPortalSessionRef.current) return;
    pendingPushRef.current = true;
    if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      setCloudStatus('syncing');
      const operatorName =
        next.admins.find((a) => a.id === activeAdminId)?.displayName ||
        next.admins[0]?.displayName ||
        'System';
      pushStateToSupabase(next, operatorName).then((res) => {
        pendingPushRef.current = false;
        if (res.ok && res.updatedAt) {
          lastSyncedAtRef.current = res.updatedAt;
          setLastSyncedAt(res.updatedAt);
          setCloudStatus('connected');
          setCloudMessage('All changes saved live to Supabase.');
        } else {
          setCloudStatus('error');
          setCloudMessage(res.message);
        }
      });
    }, 300);
  }, [activeAdminId]);

  // Live Realtime subscription to cloud changes, with lightweight metadata
  // polling as automatic fallback when the Realtime socket is unavailable.
  useEffect(() => {
    if (!isSupabaseConfigured || loading) {
      if (!isSupabaseConfigured) setLiveSyncMode('off');
      return;
    }
    if (isPortalSessionRef.current) {
      setLiveSyncMode('off');
      return;
    }

    let disposed = false;
    setLiveSyncMode('connecting');

    const unsubscribe = subscribeToWorkspaceState(
      (event) => {
        if (disposed) return;
        void refreshFromCloudIfNewer(event.updatedAt);
      },
      (status: RealtimeStatus) => {
        if (disposed) return;
        if (status === 'SUBSCRIBED') setLiveSyncMode('realtime');
        else setLiveSyncMode('polling');
      }
    );

    const poll = () => {
      if (document.visibilityState === 'hidden') return;
      void refreshFromCloudIfNewer();
    };
    const interval = window.setInterval(poll, 8000);
    window.addEventListener('focus', poll);
    document.addEventListener('visibilitychange', poll);

    return () => {
      disposed = true;
      unsubscribe();
      window.clearInterval(interval);
      window.removeEventListener('focus', poll);
      document.removeEventListener('visibilitychange', poll);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [loading, refreshFromCloudIfNewer]);

  // Keep "today" fresh so daily rates expire automatically at midnight / on focus
  useEffect(() => {
    const refreshToday = () => setToday(todayISO());
    const interval = window.setInterval(refreshToday, 60_000);
    window.addEventListener('focus', refreshToday);
    document.addEventListener('visibilitychange', refreshToday);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshToday);
      document.removeEventListener('visibilitychange', refreshToday);
    };
  }, []);

  const checkCloudConnection = useCallback(async () => {
    setCloudStatus('syncing');
    const res = await testSupabaseConnection();
    if (res.ok) {
      cloudReadyRef.current = true;
      setCloudStatus('connected');
      if (res.updatedAt) {
        lastSyncedAtRef.current = res.updatedAt;
        setLastSyncedAt(res.updatedAt);
      }
    } else if (res.needsMigration) {
      cloudReadyRef.current = false;
      setCloudStatus('needs_migration');
    } else {
      cloudReadyRef.current = false;
      setCloudStatus('error');
    }
    setCloudMessage(res.message);
    return { ok: res.ok, message: res.message };
  }, []);

  const pushToCloud = useCallback(async () => {
    if (isPortalSessionRef.current) {
      return { ok: false, message: 'Cloud writes are disabled on the customer portal.' };
    }
    setCloudStatus('syncing');
    pendingPushRef.current = true;
    const operatorName =
      dbRef.current.admins.find((a) => a.id === activeAdminId)?.displayName || 'Admin';
    const res = await pushStateToSupabase(dbRef.current, operatorName);
    pendingPushRef.current = false;
    if (res.ok) {
      cloudReadyRef.current = true;
      setCloudStatus('connected');
      if (res.updatedAt) {
        lastSyncedAtRef.current = res.updatedAt;
        setLastSyncedAt(res.updatedAt);
      }
    } else if (res.needsMigration) {
      setCloudStatus('needs_migration');
    } else {
      setCloudStatus('error');
    }
    setCloudMessage(res.message);
    return { ok: res.ok, message: res.message };
  }, [activeAdminId]);

  const pullFromCloud = useCallback(async () => {
    setCloudStatus('syncing');
    const res = await pullStateFromSupabase();
    if (res.ok && res.state) {
      applyCloudState(res.state, res.updatedAt, res.message);
      await saveDatabaseState(normalizeDatabaseState(res.state));
      return { ok: true, message: res.message };
    }
    setCloudStatus('error');
    setCloudMessage(res.message);
    return { ok: false, message: res.message };
  }, [applyCloudState]);

  const activeAdmin = useMemo(() => {
    return db.admins.find((a) => a.id === activeAdminId) ?? db.admins[0];
  }, [db.admins, activeAdminId]);

  // 15-minute cached browser session. Activity slides the expiry forward; tab
  // exit flushes the timestamp; an expired/missing cache logs the admin out.
  useEffect(() => {
    if (!isAuthenticated) return;
    writeCachedAuthSession(activeAdminId);
    let lastWrite = 0;
    const touch = (force = false) => {
      const now = Date.now();
      if (!force && now - lastWrite < 20_000) return;
      lastWrite = now;
      writeCachedAuthSession(activeAdminId);
    };
    const onActivity = () => touch(false);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (!readCachedAuthSession()) {
        clearCachedAuthSession();
        setIsAuthenticated(false);
        return;
      }
      touch(true);
    };
    const onHide = () => touch(true);
    const onStorage = (e: StorageEvent) => {
      // Log out in every open tab when the session cache is removed elsewhere.
      if (e.key === AUTH_CACHE_KEY && !e.newValue) setIsAuthenticated(false);
    };
    const expiryTimer = window.setInterval(() => {
      if (!readCachedAuthSession()) {
        clearCachedAuthSession();
        setIsAuthenticated(false);
      }
    }, 15_000);

    window.addEventListener('click', onActivity);
    window.addEventListener('keydown', onActivity);
    window.addEventListener('scroll', onActivity, { passive: true });
    window.addEventListener('touchstart', onActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(expiryTimer);
      window.removeEventListener('click', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('scroll', onActivity);
      window.removeEventListener('touchstart', onActivity);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
      window.removeEventListener('storage', onStorage);
    };
  }, [isAuthenticated, activeAdminId]);

  // A restored cached session must still belong to an active administrator.
  useEffect(() => {
    if (loading || !isAuthenticated) return;
    const stillActive = db.admins.some((a) => a.id === activeAdminId && a.isActive);
    if (!stillActive) {
      clearCachedAuthSession();
      setIsAuthenticated(false);
    }
  }, [loading, isAuthenticated, db.admins, activeAdminId]);

  /**
   * Switch the active operator only after re-verifying that operator's own
   * password. Never allows silently impersonating another administrator.
   */
  const switchAdmin = useCallback(async (adminId: string, password: string) => {
    const target = dbRef.current.admins.find((a) => a.id === adminId);
    if (!target || !target.isActive) {
      return { ok: false, error: 'Administrator not found or inactive.' };
    }
    if (!target.password) {
      return { ok: false, error: 'No password is set for this administrator.' };
    }
    const matched = await verifyPassword(password, target.password);
    if (!matched) {
      return { ok: false, error: 'Incorrect password for this administrator.' };
    }
    setActiveAdminIdState(target.id);
    writeCachedAuthSession(target.id);
    return { ok: true };
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      const u = username.trim().toLowerCase();
      const p = password;
      if (!u || !p) {
        return { ok: false, error: 'Please enter both Admin ID and password.' };
      }
      const admin = dbRef.current.admins.find(
        (a) =>
          a.isActive &&
          (a.username.toLowerCase() === u ||
            a.displayName.toLowerCase() === u ||
            a.code.toLowerCase() === u)
      );
      if (!admin) {
        return { ok: false, error: 'Admin ID not found or inactive.' };
      }
      if (!admin.password) {
        return {
          ok: false,
          error: 'Login password is not configured for this administrator. Contact the shop owner.',
        };
      }
      const matched = await verifyPassword(p, admin.password);
      if (!matched) {
        return { ok: false, error: 'Incorrect password.' };
      }
      setActiveAdminIdState(admin.id);
      setIsAuthenticated(true);
      writeCachedAuthSession(admin.id);

      // Transparently upgrade any legacy plaintext password to salted SHA-256.
      if (!isHashedPassword(admin.password)) {
        const upgraded = await hashPassword(p);
        commit((prev) => ({
          ...prev,
          admins: prev.admins.map((a) =>
            a.id === admin.id ? { ...a, password: upgraded, updatedAt: nowISO() } : a
          ),
        }));
      }
      return { ok: true };
    },
    [commit]
  );

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const admin = dbRef.current.admins.find((a) => a.id === activeAdminId);
      if (!admin) return { ok: false, error: 'Active administrator not found.' };
      if (!admin.password) {
        return { ok: false, error: 'No password is currently set for this administrator.' };
      }
      const ok = await verifyPassword(currentPassword, admin.password);
      if (!ok) return { ok: false, error: 'Current password is incorrect.' };
      const check = validateNewPassword(newPassword);
      if (!check.valid) return { ok: false, error: check.error || 'Invalid new password.' };
      const hashed = await hashPassword(newPassword);
      commit((prev) => ({
        ...prev,
        admins: prev.admins.map((a) =>
          a.id === admin.id ? { ...a, password: hashed, updatedAt: nowISO() } : a
        ),
        auditLogs: pushAudit(prev, {
          entityType: 'admin',
          entityId: admin.id,
          entityLabel: admin.displayName,
          action: 'update',
          summary: `${admin.displayName} updated their own login password (stored securely hashed).`,
        }),
      }));
      return { ok: true };
    },
    [activeAdminId, commit]
  );

  const logout = useCallback(() => {
    clearCachedAuthSession();
    setIsAuthenticated(false);
  }, []);

  const hasPermission = useCallback(
    (perm: PermissionKey) => {
      if (!activeAdmin) return false;
      if (activeAdmin.isOwner || activeAdmin.role === 'owner') return true;
      return activeAdmin.permissions.includes(perm);
    },
    [activeAdmin]
  );

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'light' ? 'dark' : 'light'));
  }, []);

  const pushAudit = (
    state: DatabaseState,
    entry: Omit<AuditLog, 'id' | 'createdAt' | 'performedBy'>
  ): AuditLog[] => {
    const log: AuditLog = {
      ...entry,
      id: createId(),
      performedBy: activeAdmin?.displayName ?? 'Admin 01',
      createdAt: nowISO(),
    };
    return [log, ...state.auditLogs].slice(0, 1000);
  };

  // Auto-expire yesterday's daily gold/silver rates at the start of each new day.
  useEffect(() => {
    if (loading) return;
    if (!isDailyRateExpired(dbRef.current.settings, today)) return;
    commit((prev) => {
      if (!isDailyRateExpired(prev.settings, today)) return prev;
      const expiredDate = prev.settings.dailyRateDate || 'previous day';
      const archivedAt = nowISO();
      const archivedEntries = buildDailyRateHistoryEntries(prev.settings, {
        fallbackDate: expiredDate,
        remarks: `Yesterday's daily rate for ${expiredDate} — archived automatically when rates reset for ${today}.`,
      }).map((entry) => ({
        ...entry,
        id: createId(),
        metalRateId: `daily-${entry.metalType}-${entry.effectiveDate}`,
        enteredBy: 'Daily Rate Auto-Reset',
        updatedBy: 'Daily Rate Auto-Reset',
        createdAt: archivedAt,
      }));
      return {
        ...prev,
        rateHistory: [...archivedEntries, ...prev.rateHistory],
        settings: {
          ...prev.settings,
          dailyGoldRate: 0,
          dailySilverRate: 0,
          dailyRateDate: today,
          updatedAt: archivedAt,
        },
        auditLogs: pushAudit(prev, {
          entityType: 'settings',
          entityId: prev.settings.id,
          entityLabel: prev.settings.shopName,
          action: 'expire',
          summary: `Daily gold/silver rates for ${expiredDate} expired automatically, were saved to Rate History, and reset to default for ${today}.`,
        }),
      };
    });
  }, [loading, today, db.settings, commit, activeAdmin]);

  const openCustomerDetail = useCallback((customerId: string) => {
    setSelectedCustomerId(customerId);
    setActivePage('customer-detail');
  }, []);

  const moveProductToEstimate = useCallback((product: Product) => {
    setEstimatePrefillProducts((prev) => [...prev, product]);
    setActivePage('estimates');
  }, []);

  const clearEstimatePrefill = useCallback(() => {
    setEstimatePrefillProducts([]);
  }, []);

  const openEstimateInBuilder = useCallback((estimateId: string) => {
    const est = dbRef.current.estimates.find((e) => e.id === estimateId);
    if (!est) return;
    setBillingDraft({
      sourceEstimateId: est.id,
      sourceEstimateNumber: est.estimateNumber,
      customerId: est.customerId,
      items: est.items.map(({ computed: _c, ...rest }) => rest),
      invoiceDiscount: est.invoiceDiscount,
      exchange: est.exchange,
      notes: est.notes,
    });
    setActivePage('billing');
  }, []);

  // --- Settings & Admins ---
  const updateSettings = useCallback(
    (patch: Partial<ShopSettings>) => {
      if (!hasPermission('manage_settings')) {
        return;
      }
      commit((prev) => {
        const nextSettings = { ...prev.settings, ...patch, updatedAt: nowISO() };
        return {
          ...prev,
          settings: nextSettings,
          sequences: {
            ...prev.sequences,
            financialYear: nextSettings.financialYear || prev.sequences.financialYear,
          },
          auditLogs: pushAudit(prev, {
            entityType: 'settings',
            entityId: nextSettings.id,
            entityLabel: nextSettings.shopName,
            action: 'update',
            summary: 'Updated shop settings and configuration.',
          }),
        };
      });
    },
    [commit, activeAdmin, hasPermission]
  );

  const updateAdminProfile = useCallback(
    async (adminId: string, patch: Partial<AdminProfile>) => {
      if (!hasPermission('manage_admins')) {
        return { ok: false, error: 'Your administrator role does not have permission to manage admins.' };
      }
      const target = dbRef.current.admins.find((a) => a.id === adminId);
      if (!target) return { ok: false, error: 'Administrator not found.' };

      const actorIsOwner = Boolean(activeAdmin?.isOwner || activeAdmin?.role === 'owner');
      if (!actorIsOwner && (target.isOwner || target.role === 'owner')) {
        return { ok: false, error: 'Only an owner can modify an owner account.' };
      }
      if (!actorIsOwner && patch.role === 'owner') {
        return { ok: false, error: 'Only an owner can grant owner access.' };
      }

      const nextPatch: Partial<AdminProfile> = { ...patch };
      const username = (nextPatch.username ?? target.username).trim().toLowerCase();
      if (!username) {
        return { ok: false, error: 'Admin login username is required.' };
      }
      const duplicate = dbRef.current.admins.find(
        (a) => a.id !== adminId && a.username.toLowerCase() === username
      );
      if (duplicate) {
        return { ok: false, error: `Username "${username}" is already used by ${duplicate.code}.` };
      }
      nextPatch.username = username;

      const newPassword = nextPatch.password;
      delete nextPatch.password;
      let hashedPassword: string | undefined;
      if (newPassword && newPassword.trim().length > 0) {
        const check = validateNewPassword(newPassword);
        if (!check.valid) {
          return { ok: false, error: check.error || 'Invalid password.' };
        }
        hashedPassword = await hashPassword(newPassword);
      }

      commit((prev) => ({
        ...prev,
        admins: prev.admins.map((a) =>
          a.id === adminId
            ? {
                ...a,
                ...nextPatch,
                username,
                ...(hashedPassword ? { password: hashedPassword } : {}),
                updatedAt: nowISO(),
              }
            : a
        ),
        auditLogs: pushAudit(prev, {
          entityType: 'admin',
          entityId: adminId,
          entityLabel: nextPatch.displayName || target.displayName,
          action: 'update',
          summary: `Updated administrator profile ${target.code} (${
            nextPatch.displayName || target.displayName
          })${hashedPassword ? ' including a new login password' : ''}.`,
        }),
      }));
      return { ok: true };
    },
    [commit, activeAdmin, hasPermission]
  );

  // --- Customers ---
  const addCustomer: CrmContextValue['addCustomer'] = useCallback(
    (input) => {
      if (!hasPermission('create')) {
        return { ok: false, error: 'Your administrator role does not have permission to create customers.' };
      }
      const checked = validateCustomerProfile(input);
      if (!checked.ok) return { ok: false, error: checked.error };
      const clean = checked.value;
      const phoneClean = clean.phone.replace(/\D/g, '');
      const duplicate = dbRef.current.customers.find(
        (c) => !c.archived && c.phone.replace(/\D/g, '') === phoneClean
      );
      let createdCustomer: Customer | undefined;

      commit((prev) => {
        const nextSeq = prev.sequences.customerSeq + 1;
        const ts = nowISO();
        const customer: Customer = {
          ...input,
          fullName: clean.fullName,
          phone: clean.phone,
          altPhone: clean.altPhone,
          email: clean.email,
          gstin: clean.gstin,
          pan: clean.pan,
          pincode: clean.pincode ?? input.pincode,
          loyaltyStars: clean.loyaltyStars ? normalizeStars(clean.loyaltyStars) || undefined : undefined,
          behaviourStars: clean.behaviourStars ? normalizeStars(clean.behaviourStars) || undefined : undefined,
          id: createId(),
          customerCode: formatCustomerCode(
            prev.settings.customerPrefix || 'APTS',
            prev.settings.customerSeparator ?? '-',
            prev.settings.customerPadding ?? 2,
            nextSeq
          ),
          itemSequence: 0,
          documentSequences: { ...EMPTY_CUSTOMER_SEQUENCES },
          archived: false,
          createdBy: activeAdmin.displayName,
          createdAt: ts,
          updatedAt: ts,
        };
        createdCustomer = customer;
        const activity: CustomerActivity = {
          id: createId(),
          customerId: customer.id,
          eventType: 'created',
          title: 'Customer Registered',
          description: `Registered as ${customer.customerCode} (${customer.category}).`,
          createdBy: activeAdmin.displayName,
          createdAt: ts,
        };
        return {
          ...prev,
          customers: [customer, ...prev.customers],
          customerActivities: [activity, ...prev.customerActivities],
          sequences: { ...prev.sequences, customerSeq: nextSeq },
          auditLogs: pushAudit(prev, {
            entityType: 'customer',
            entityId: customer.id,
            entityLabel: `${customer.customerCode} ${customer.fullName}`,
            action: 'create',
            summary: `Registered customer ${customer.fullName} (${customer.phone}).`,
          }),
        };
      });

      return {
        ok: true,
        customer: createdCustomer,
        duplicateWarning: duplicate
          ? `Note: Another customer (${duplicate.fullName}, ${duplicate.customerCode}) shares this phone number.`
          : undefined,
      };
    },
    [commit, activeAdmin, hasPermission]
  );

  const updateCustomer: CrmContextValue['updateCustomer'] = useCallback(
    (id, patch) => {
      if (!hasPermission('edit')) {
        return { ok: false, error: 'Your administrator role does not have permission to edit customers.' };
      }
      const target = dbRef.current.customers.find((c) => c.id === id);
      if (!target) return { ok: false, error: 'Customer not found.' };

      // Validate the merged profile so partial updates cannot blank required
      // fields or persist malformed GSTIN/PAN/phone/star values.
      const mergedForValidation = { ...target, ...patch };
      const checked = validateCustomerProfile(mergedForValidation);
      if (!checked.ok) return { ok: false, error: checked.error };

      const sanitizedPatch: Partial<Customer> = { ...patch };
      if (patch.fullName !== undefined) sanitizedPatch.fullName = checked.value.fullName;
      if (patch.phone !== undefined) sanitizedPatch.phone = checked.value.phone;
      if (patch.altPhone !== undefined) sanitizedPatch.altPhone = checked.value.altPhone;
      if (patch.email !== undefined) sanitizedPatch.email = checked.value.email;
      if (patch.gstin !== undefined) sanitizedPatch.gstin = checked.value.gstin;
      if (patch.pan !== undefined) sanitizedPatch.pan = checked.value.pan;
      if (patch.pincode !== undefined) sanitizedPatch.pincode = checked.value.pincode;
      if (patch.loyaltyStars !== undefined) {
        sanitizedPatch.loyaltyStars = normalizeStars(patch.loyaltyStars) || undefined;
      }
      if (patch.behaviourStars !== undefined) {
        sanitizedPatch.behaviourStars = normalizeStars(patch.behaviourStars) || undefined;
      }

      commit((prev) => {
        const ts = nowISO();
        const activity: CustomerActivity = {
          id: createId(),
          customerId: id,
          eventType: 'updated',
          title: 'Profile Updated',
          description: 'Customer contact details were updated.',
          createdBy: activeAdmin.displayName,
          createdAt: ts,
        };
        return {
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === id ? { ...c, ...sanitizedPatch, updatedAt: ts } : c
          ),
          customerActivities: [activity, ...prev.customerActivities],
          auditLogs: pushAudit(prev, {
            entityType: 'customer',
            entityId: id,
            entityLabel: `${target.customerCode} ${sanitizedPatch.fullName || target.fullName}`,
            action: 'update',
            summary: `Updated customer details for ${sanitizedPatch.fullName || target.fullName}.`,
          }),
        };
      });
      return { ok: true };
    },
    [commit, activeAdmin, hasPermission]
  );

  const rateCustomer: CrmContextValue['rateCustomer'] = useCallback(
    (customerId, ratings) => {
      if (!hasPermission('edit')) {
        return { ok: false, error: 'Your administrator role does not have permission to rate customers.' };
      }
      const target = dbRef.current.customers.find((c) => c.id === customerId);
      if (!target) return { ok: false, error: 'Customer not found.' };
      const starError = validateStarPatch(ratings);
      if (starError) return { ok: false, error: starError };
      const loyalty =
        ratings.loyaltyStars === undefined
          ? target.loyaltyStars
          : normalizeStars(ratings.loyaltyStars) || undefined;
      const behaviour =
        ratings.behaviourStars === undefined
          ? target.behaviourStars
          : normalizeStars(ratings.behaviourStars) || undefined;

      commit((prev) => {
        const ts = nowISO();
        const activity: CustomerActivity = {
          id: createId(),
          customerId,
          eventType: 'rating_updated',
          title: 'Quality Rating Updated',
          description: `Loyalty ${loyalty ? `${loyalty}/5` : 'Unrated'} · Behaviour ${
            behaviour ? `${behaviour}/5` : 'Unrated'
          }.`,
          createdBy: activeAdmin.displayName,
          createdAt: ts,
        };
        return {
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === customerId
              ? { ...c, loyaltyStars: loyalty, behaviourStars: behaviour, updatedAt: ts }
              : c
          ),
          customerActivities: [activity, ...prev.customerActivities],
          auditLogs: pushAudit(prev, {
            entityType: 'customer',
            entityId: customerId,
            entityLabel: `${target.customerCode} ${target.fullName}`,
            action: 'update',
            summary: `Updated quality stars for ${target.fullName}: loyalty ${
              loyalty ?? 'unrated'
            }, behaviour ${behaviour ?? 'unrated'}.`,
          }),
        };
      });
      return { ok: true };
    },
    [commit, activeAdmin, hasPermission]
  );

  const archiveCustomer = useCallback(
    (id: string, archived: boolean) => {
      if (!hasPermission('edit')) return;
      commit((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === id ? { ...c, archived, updatedAt: nowISO() } : c
        ),
        auditLogs: pushAudit(prev, {
          entityType: 'customer',
          entityId: id,
          entityLabel: id,
          action: 'update',
          summary: archived ? 'Archived customer.' : 'Restored archived customer.',
        }),
      }));
    },
    [commit, activeAdmin, hasPermission]
  );

  const addCustomerNote = useCallback(
    (customerId: string, noteType: CustomerNote['noteType'], content: string, followUpDate?: string) => {
      if (!hasPermission('create') || !content.trim()) return;
      commit((prev) => {
        const ts = nowISO();
        const note: CustomerNote = {
          id: createId(),
          customerId,
          noteType,
          content: content.trim(),
          followUpDate,
          createdBy: activeAdmin.displayName,
          createdAt: ts,
        };
        const activity: CustomerActivity = {
          id: createId(),
          customerId,
          eventType: 'note_added',
          title: noteType === 'follow_up' ? 'Follow-up Logged' : noteType === 'call' ? 'Call Logged' : 'Note Added',
          description: content.trim(),
          createdBy: activeAdmin.displayName,
          createdAt: ts,
        };
        return {
          ...prev,
          customerNotes: [note, ...prev.customerNotes],
          customerActivities: [activity, ...prev.customerActivities],
        };
      });
    },
    [commit, activeAdmin, hasPermission]
  );

  const toggleNoteComplete = useCallback(
    (noteId: string, completed: boolean) => {
      if (!hasPermission('edit')) return;
      commit((prev) => ({
        ...prev,
        customerNotes: prev.customerNotes.map((n) =>
          n.id === noteId
            ? { ...n, completedAt: completed ? nowISO() : null }
            : n
        ),
      }));
    },
    [commit, hasPermission]
  );

  // --- Products & Inventory ---
  const validateProductNumbers = (
    input: Pick<
      Product,
      | 'quality'
      | 'purityPercent'
      | 'defaultGrossWeight'
      | 'defaultStoneWeight'
      | 'stockQuantity'
      | 'unitCost'
      | 'caratWeight'
    >
  ): string | null => {
    if (!input.quality?.trim()) return 'Quality / purity label is required.';
    if (!Number.isFinite(input.defaultGrossWeight) || input.defaultGrossWeight < 0) {
      return 'Default gross weight must be a valid non-negative number.';
    }
    if (!Number.isFinite(input.defaultStoneWeight) || input.defaultStoneWeight < 0) {
      return 'Default stone weight must be a valid non-negative number.';
    }
    if (input.defaultStoneWeight > input.defaultGrossWeight) {
      return 'Stone weight cannot exceed gross weight.';
    }
    if (!Number.isFinite(input.purityPercent) || input.purityPercent < 0 || input.purityPercent > 100) {
      return 'Purity % must be between 0 and 100.';
    }
    if (!Number.isFinite(input.stockQuantity) || input.stockQuantity < 0) {
      return 'Stock quantity must be a valid non-negative number.';
    }
    if (!Number.isFinite(input.unitCost ?? 0) || (input.unitCost ?? 0) < 0) {
      return 'Unit cost must be a valid non-negative amount.';
    }
    if (!Number.isFinite(input.caratWeight ?? 0) || (input.caratWeight ?? 0) < 0) {
      return 'Carat weight must be a valid non-negative number.';
    }
    return null;
  };

  const addProduct: CrmContextValue['addProduct'] = useCallback(
    (input) => {
      if (!hasPermission('create')) {
        return { ok: false, error: 'Your administrator role does not have permission to create products.' };
      }
      if (!input.name.trim()) return { ok: false, error: 'Product name is required.' };
      const productErr = validateProductNumbers(input);
      if (productErr) return { ok: false, error: productErr };
      let created: Product | undefined;
      commit((prev) => {
        const nextSeq = prev.sequences.productSeq + 1;
        const ts = nowISO();
        const netWt = roundGrams(Math.max(0, input.defaultGrossWeight - input.defaultStoneWeight));
        const product: Product = {
          ...input,
          id: createId(),
          productCode: formatCode('PR', nextSeq),
          name: input.name.trim(),
          defaultNetWeight: netWt,
          stockStatus: stockStatusFromQty(input.stockQuantity),
          createdBy: activeAdmin.displayName,
          createdAt: ts,
          updatedAt: ts,
        };
        created = product;
        const movements = [...prev.inventoryMovements];
        if (product.stockQuantity > 0) {
          movements.unshift({
            id: createId(),
            productId: product.id,
            productCode: product.productCode,
            productName: product.name,
            movementType: 'opening',
            quantityDelta: product.stockQuantity,
            weightDelta: roundGrams(netWt * product.stockQuantity),
            huid: product.huid,
            referenceType: 'manual',
            remarks: 'Opening stock on product registration.',
            createdBy: activeAdmin.displayName,
            createdAt: ts,
          });
        }
        return {
          ...prev,
          products: [product, ...prev.products],
          inventoryMovements: movements,
          sequences: { ...prev.sequences, productSeq: nextSeq },
          auditLogs: pushAudit(prev, {
            entityType: 'product',
            entityId: product.id,
            entityLabel: `${product.productCode} ${product.name}`,
            action: 'create',
            summary: `Added product ${product.name} (${product.quality}, Qty: ${product.stockQuantity}).`,
          }),
        };
      });
      return { ok: true, product: created };
    },
    [commit, activeAdmin, hasPermission]
  );

  const updateProduct: CrmContextValue['updateProduct'] = useCallback(
    (id: string, patch: Partial<Product>) => {
      if (!hasPermission('edit')) {
        return { ok: false, error: 'Your administrator role does not have permission to edit products.' };
      }
      const existing = dbRef.current.products.find((p) => p.id === id);
      if (!existing) return { ok: false, error: 'Product not found.' };
      const merged = { ...existing, ...patch };
      if (!merged.name.trim()) return { ok: false, error: 'Product name is required.' };
      const productErr = validateProductNumbers(merged);
      if (productErr) return { ok: false, error: productErr };
      commit((prev) => ({
        ...prev,
        products: prev.products.map((p) => {
          if (p.id !== id) return p;
          const next = { ...p, ...patch, updatedAt: nowISO() };
          next.defaultNetWeight = roundGrams(
            Math.max(0, (next.defaultGrossWeight || 0) - (next.defaultStoneWeight || 0))
          );
          next.stockStatus = stockStatusFromQty(next.stockQuantity);
          return next;
        }),
        auditLogs: pushAudit(prev, {
          entityType: 'product',
          entityId: id,
          entityLabel: patch.name || existing.name,
          action: 'update',
          summary: 'Updated product catalogue entry.',
        }),
      }));
      return { ok: true };
    },
    [commit, activeAdmin, hasPermission]
  );

  const recordInventoryMovement: CrmContextValue['recordInventoryMovement'] = useCallback(
    (params) => {
      if (!hasPermission('edit')) {
        return { ok: false, error: 'Your administrator role does not have permission to adjust inventory.' };
      }
      const prod = dbRef.current.products.find((p) => p.id === params.productId);
      if (!prod) return { ok: false, error: 'Product not found.' };
      if (!Number.isFinite(params.quantityDelta) || !Number.isFinite(params.weightDelta)) {
        return { ok: false, error: 'Quantity and weight adjustments must be valid numbers.' };
      }
      if (params.quantityDelta === 0 && params.weightDelta === 0) {
        return { ok: false, error: 'Enter a quantity or weight adjustment.' };
      }
      // Never allow an out-movement to drive stock negative: the ledger delta
      // must reconcile with the catalogue quantity.
      if (params.quantityDelta < 0 && prod.stockQuantity + params.quantityDelta < 0) {
        return {
          ok: false,
          error: `Cannot remove ${Math.abs(params.quantityDelta)} unit(s): "${prod.name}" has only ${prod.stockQuantity} in stock. Use a smaller quantity or record a stock-in first.`,
        };
      }
      commit((prev) => {
        const ts = nowISO();
        const mov: InventoryMovement = {
          id: createId(),
          productId: prod.id,
          productCode: prod.productCode,
          productName: prod.name,
          movementType: params.movementType,
          quantityDelta: params.quantityDelta,
          weightDelta: roundGrams(params.weightDelta),
          huid: params.huid || prod.huid,
          referenceType: params.referenceType || 'manual',
          referenceId: params.referenceId,
          referenceNumber: params.referenceNumber,
          remarks: params.remarks,
          createdBy: activeAdmin.displayName,
          createdAt: ts,
        };
        return {
          ...prev,
          inventoryMovements: [mov, ...prev.inventoryMovements],
          products: prev.products.map((p) => {
            if (p.id !== prod.id) return p;
            const nextQty = Math.max(0, p.stockQuantity + params.quantityDelta);
            return { ...p, stockQuantity: nextQty, stockStatus: stockStatusFromQty(nextQty), updatedAt: ts };
          }),
          auditLogs: pushAudit(prev, {
            entityType: 'inventory',
            entityId: mov.id,
            entityLabel: `${prod.productCode} (${params.movementType})`,
            action: 'stock_move',
            summary: `${params.movementType}: ${params.quantityDelta >= 0 ? '+' : ''}${params.quantityDelta} qty, ${params.weightDelta >= 0 ? '+' : ''}${params.weightDelta}g.`,
          }),
        };
      });
      return { ok: true };
    },
    [commit, activeAdmin, hasPermission]
  );

  // --- Daily Gold & Silver Rates (editable/deletable, auto-expire next day) ---
  const saveDailyRates: CrmContextValue['saveDailyRates'] = useCallback(
    (params) => {
      if (!hasPermission('edit')) {
        return { ok: false, error: 'Your administrator role does not have permission to update daily rates.' };
      }
      const goldErr = validateRateInput(params.goldRate, 'Gold rate');
      if (goldErr) return { ok: false, error: goldErr };
      const silverErr = validateRateInput(params.silverRate, 'Silver rate');
      if (silverErr) return { ok: false, error: silverErr };
      const gold = toSafeRate(params.goldRate);
      const silver = toSafeRate(params.silverRate);
      if (gold <= 0 && silver <= 0) {
        return { ok: false, error: "Enter at least one of today's gold or silver rates." };
      }
      const stamp = todayISO();
      const current = dbRef.current;
      const hadTodayRates =
        current.settings.dailyRateDate === stamp &&
        (toSafeRate(current.settings.dailyGoldRate) > 0 ||
          toSafeRate(current.settings.dailySilverRate) > 0);
      const supersededEntries =
        hadTodayRates &&
        (toSafeRate(current.settings.dailyGoldRate) !== gold ||
          toSafeRate(current.settings.dailySilverRate) !== silver)
          ? buildDailyRateHistoryEntries(current.settings, {
              fallbackDate: stamp,
              remarks: `Previous daily rate for ${stamp} — superseded by an update on the same day.`,
            }).map((entry) => ({
              ...entry,
              id: createId(),
              metalRateId: `daily-${entry.metalType}-${entry.effectiveDate}`,
              enteredBy: activeAdmin?.displayName ?? 'Admin 01',
              updatedBy: activeAdmin?.displayName ?? 'Admin 01',
              createdAt: nowISO(),
            }))
          : [];
      commit((prev) => ({
        ...prev,
        rateHistory: [...supersededEntries, ...prev.rateHistory],
        settings: {
          ...prev.settings,
          dailyGoldRate: gold,
          dailySilverRate: silver,
          dailyRateDate: stamp,
          updatedAt: nowISO(),
        },
        auditLogs: pushAudit(prev, {
          entityType: 'rate',
          entityId: prev.settings.id,
          entityLabel: 'Daily Gold & Silver Rates',
          action: hadTodayRates ? 'update' : 'create',
          summary: `${hadTodayRates ? 'Updated' : 'Saved'} daily rates for ${stamp}: Gold ₹${gold.toLocaleString('en-IN')}/g, Silver ₹${silver.toLocaleString('en-IN')}/g (valid for ${stamp} only).`,
        }),
      }));
      return { ok: true };
    },
    [commit, activeAdmin, hasPermission]
  );

  const clearDailyRates: CrmContextValue['clearDailyRates'] = useCallback(() => {
    if (!hasPermission('delete')) {
      return { ok: false, error: 'Your administrator role does not have permission to clear daily rates.' };
    }
    const stamp = todayISO();
    const current = dbRef.current.settings;
    const hadRates =
      toSafeRate(current.dailyGoldRate) > 0 || toSafeRate(current.dailySilverRate) > 0;
    if (!hadRates) {
      return { ok: false, error: 'No daily rates are currently set.' };
    }
    commit((prev) => {
      const deletedAt = nowISO();
      const archivedEntries = buildDailyRateHistoryEntries(prev.settings, {
        fallbackDate: stamp,
        remarks: `Deleted from daily rates on ${stamp} — preserved in Rate History.`,
      }).map((entry) => ({
        ...entry,
        id: createId(),
        metalRateId: `daily-${entry.metalType}-${entry.effectiveDate}`,
        enteredBy: activeAdmin?.displayName ?? 'Admin 01',
        updatedBy: activeAdmin?.displayName ?? 'Admin 01',
        createdAt: deletedAt,
      }));
      return {
        ...prev,
        rateHistory: [...archivedEntries, ...prev.rateHistory],
        settings: {
          ...prev.settings,
          dailyGoldRate: 0,
          dailySilverRate: 0,
          dailyRateDate: stamp,
          updatedAt: deletedAt,
        },
        auditLogs: pushAudit(prev, {
          entityType: 'rate',
          entityId: prev.settings.id,
          entityLabel: 'Daily Gold & Silver Rates',
          action: 'delete',
          summary: `Deleted daily rates (Gold ₹${toSafeRate(prev.settings.dailyGoldRate).toLocaleString('en-IN')}/g, Silver ₹${toSafeRate(prev.settings.dailySilverRate).toLocaleString('en-IN')}/g) and archived them to Rate History. Future items fall back to default (0) until new rates are entered.`,
        }),
      };
    });
    return { ok: true };
  }, [commit, activeAdmin, hasPermission]);

  // --- Saved Quality-Wise Metal Rates ---
  const upsertMetalRate: CrmContextValue['upsertMetalRate'] = useCallback(
    (params) => {
      if (!hasPermission(params.id ? 'edit' : 'create')) {
        return { ok: false, error: 'Your administrator role does not have permission to save metal rates.' };
      }
      const rateErr = validateRateInput(params.ratePerGram, 'Rate per gram');
      if (rateErr) return { ok: false, error: rateErr };
      if (params.ratePerGram <= 0) return { ok: false, error: 'Rate per gram must be greater than zero.' };
      if (!Number.isFinite(params.purityPercent) || params.purityPercent < 0 || params.purityPercent > 100) {
        return { ok: false, error: 'Purity % must be between 0 and 100.' };
      }
      if (!params.qualityLabel.trim()) return { ok: false, error: 'Quality label is required.' };

      const current = dbRef.current;
      const normalizedLabel = params.qualityLabel.trim().toLowerCase();
      const existingById = params.id
        ? current.metalRates.find((r) => r.id === params.id)
        : undefined;
      if (params.id && !existingById) {
        return { ok: false, error: 'The rate you are trying to edit was not found.' };
      }
      const existingByKey = current.metalRates.find(
        (r) =>
          r.metalType === params.metalType &&
          r.qualityLabel.trim().toLowerCase() === normalizedLabel
      );
      if (existingById && existingByKey && existingByKey.id !== existingById.id) {
        return {
          ok: false,
          error: `A rate for "${params.qualityLabel.trim()}" (${params.metalType}) already exists.`,
        };
      }
      const existingId = (existingById ?? existingByKey)?.id;

      let savedRate: MetalRate | undefined;
      commit((prev) => {
        const ts = nowISO();
        const effDate = params.effectiveDate || todayISO();
        const effTime =
          params.effectiveTime ||
          new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        const existing = existingId ? prev.metalRates.find((r) => r.id === existingId) : undefined;
        const rate: MetalRate = existing
          ? {
              ...existing,
              metalType: params.metalType,
              qualityLabel: params.qualityLabel.trim(),
              purityPercent: params.purityPercent,
              ratePerGram: params.ratePerGram,
              effectiveDate: effDate,
              effectiveTime: effTime,
              updatedBy: activeAdmin.displayName,
              remarks: params.remarks,
              updatedAt: ts,
            }
          : {
              id: createId(),
              metalType: params.metalType,
              qualityLabel: params.qualityLabel.trim(),
              purityPercent: params.purityPercent,
              ratePerGram: params.ratePerGram,
              effectiveDate: effDate,
              effectiveTime: effTime,
              enteredBy: activeAdmin.displayName,
              updatedBy: activeAdmin.displayName,
              remarks: params.remarks,
              createdAt: ts,
              updatedAt: ts,
            };
        savedRate = rate;
        const nextRates = existing
          ? prev.metalRates.map((r) => (r.id === existing.id ? rate : r))
          : [...prev.metalRates, rate];
        const historyEntry = {
          id: createId(),
          metalRateId: rate.id,
          metalType: rate.metalType,
          qualityLabel: rate.qualityLabel,
          purityPercent: rate.purityPercent,
          ratePerGram: rate.ratePerGram,
          effectiveDate: rate.effectiveDate,
          effectiveTime: rate.effectiveTime,
          enteredBy: rate.enteredBy,
          updatedBy: activeAdmin.displayName,
          remarks: params.remarks,
          createdAt: ts,
        };
        return {
          ...prev,
          metalRates: nextRates,
          rateHistory: [historyEntry, ...prev.rateHistory],
          auditLogs: pushAudit(prev, {
            entityType: 'rate',
            entityId: rate.id,
            entityLabel: rate.qualityLabel,
            action: existing ? 'update' : 'create',
            summary: `Set ${rate.qualityLabel} rate to ₹${rate.ratePerGram.toLocaleString('en-IN')}/g (effective ${effDate} ${effTime}).`,
          }),
        };
      });
      return { ok: true, rate: savedRate };
    },
    [commit, activeAdmin, hasPermission]
  );

  const deleteMetalRate: CrmContextValue['deleteMetalRate'] = useCallback(
    (rateId) => {
      if (!hasPermission('delete')) {
        return { ok: false, error: 'Your administrator role does not have permission to delete metal rates.' };
      }
      const rate = dbRef.current.metalRates.find((r) => r.id === rateId);
      if (!rate) return { ok: false, error: 'Rate not found.' };
      commit((prev) => ({
        ...prev,
        metalRates: prev.metalRates.filter((r) => r.id !== rateId),
        auditLogs: pushAudit(prev, {
          entityType: 'rate',
          entityId: rate.id,
          entityLabel: rate.qualityLabel,
          action: 'delete',
          summary: `Deleted active ${rate.qualityLabel} rate (₹${rate.ratePerGram.toLocaleString('en-IN')}/g). Historical ledger preserved; past invoices remain unchanged.`,
        }),
      }));
      return { ok: true };
    },
    [commit, activeAdmin, hasPermission]
  );

  // --- Estimates ---
  const saveEstimate: CrmContextValue['saveEstimate'] = useCallback(
    (params) => {
      if (!hasPermission(params.id ? 'edit' : 'create')) {
        return { ok: false, error: 'Your administrator role does not have permission to save estimates.' };
      }
      const customer = dbRef.current.customers.find((c) => c.id === params.customerId);
      if (!customer) return { ok: false, error: 'Please select a customer.' };
      if (params.items.length === 0) return { ok: false, error: 'Add at least one jewellery item.' };

      const val = calculateDocumentValuation({
        items: params.items,
        supplierStateCode: dbRef.current.settings.stateCode,
        placeOfSupplyCode: params.placeOfSupplyCode,
        invoiceDiscount: params.invoiceDiscount,
        exchange: params.exchange,
      });
      if (val.validationErrors.length > 0) {
        return { ok: false, error: val.validationErrors[0] };
      }

      const lineItems: DocumentLineItem[] = params.items.map((it, idx) => ({
        ...it,
        computed: val.items[idx],
      }));

      let saved: Estimate | undefined;
      commit((prev) => {
        const ts = nowISO();
        const existing = params.id ? prev.estimates.find((e) => e.id === params.id) : undefined;
        const currentCustomer = prev.customers.find((c) => c.id === customer.id) ?? customer;
        const nextSeq = existing ? prev.sequences.estimateSeq : prev.sequences.estimateSeq + 1;
        let estNumber: string;
        let nextCustomer = currentCustomer;
        if (existing) {
          estNumber = existing.estimateNumber;
        } else {
          const built = buildCustomerDocumentNumber(
            prev,
            currentCustomer,
            'estimate',
            resolveCustomerSequence(prev, currentCustomer, 'estimate') + 1
          );
          estNumber = built.number;
          nextCustomer = withCustomerSequence(currentCustomer, 'estimate', built.sequence);
        }
        const assignedItems = assignMissingItemRefs(prev, nextCustomer, lineItems);
        nextCustomer = assignedItems.customer;

        const estimate: Estimate = {
          id: existing?.id ?? createId(),
          estimateNumber: estNumber,
          customerId: currentCustomer.id,
          customerSnapshot: {
            customerCode: currentCustomer.customerCode,
            fullName: currentCustomer.fullName,
            phone: currentCustomer.phone,
            address: currentCustomer.address,
            city: currentCustomer.city,
            state: currentCustomer.state,
            stateCode: currentCustomer.stateCode,
            pincode: currentCustomer.pincode,
            gstin: currentCustomer.gstin,
            pan: currentCustomer.pan,
          },
          estimateDate: params.estimateDate,
          validUntil: params.validUntil,
          placeOfSupplyCode: params.placeOfSupplyCode,
          placeOfSupplyName: getStateNameByCode(params.placeOfSupplyCode),
          status: params.status ?? existing?.status ?? 'draft',
          items: assignedItems.items,
          invoiceDiscount: params.invoiceDiscount,
          exchange: params.exchange,
          totalGrossWeight: val.totalGrossWeight,
          totalStoneWeight: val.totalStoneWeight,
          totalNetWeight: val.totalNetWeight,
          totalWastageWeight: val.totalWastageWeight,
          totalBillableWeight: val.totalBillableWeight,
          taxableSubtotal: val.taxableSubtotal,
          cgstTotal: val.cgstTotal,
          sgstTotal: val.sgstTotal,
          igstTotal: val.igstTotal,
          totalTax: val.totalTax,
          roundOff: val.roundOff,
          grandTotal: val.grandTotal,
          notes: params.notes,
          convertedInvoiceId: existing?.convertedInvoiceId,
          convertedInvoiceNumber: existing?.convertedInvoiceNumber,
          createdBy: existing?.createdBy ?? activeAdmin.displayName,
          responsibleAdminId: params.responsibleAdminId ?? existing?.responsibleAdminId,
          createdAt: existing?.createdAt ?? ts,
          updatedAt: ts,
        };
        saved = estimate;
        const nextEstimates = existing
          ? prev.estimates.map((e) => (e.id === existing.id ? estimate : e))
          : [estimate, ...prev.estimates];

        const activities = existing
          ? prev.customerActivities
          : [
              {
                id: createId(),
                customerId: customer.id,
                eventType: 'estimate_created' as const,
                title: `Estimate ${estimate.estimateNumber}`,
                description: `Estimated value ₹${estimate.grandTotal.toLocaleString('en-IN')}.`,
                referenceId: estimate.id,
                createdBy: activeAdmin.displayName,
                createdAt: ts,
              },
              ...prev.customerActivities,
            ];

        return {
          ...prev,
          estimates: nextEstimates,
          customers: prev.customers.map((c) => (c.id === nextCustomer.id ? nextCustomer : c)),
          customerActivities: activities,
          sequences: { ...prev.sequences, estimateSeq: nextSeq },
          auditLogs: pushAudit(prev, {
            entityType: 'estimate',
            entityId: estimate.id,
            entityLabel: estimate.estimateNumber,
            action: existing ? 'update' : 'create',
            summary: `${existing ? 'Updated' : 'Created'} estimate ${estimate.estimateNumber} for ${currentCustomer.fullName} (₹${estimate.grandTotal.toLocaleString('en-IN')}).`,
          }),
        };
      });
      return { ok: true, estimate: saved };
    },
    [commit, activeAdmin, hasPermission]
  );

  const updateEstimateStatus = useCallback(
    (estimateId: string, status: EstimateStatus) => {
      if (!hasPermission('edit')) return;
      commit((prev) => ({
        ...prev,
        estimates: prev.estimates.map((e) =>
          e.id === estimateId ? { ...e, status, updatedAt: nowISO() } : e
        ),
      }));
    },
    [commit, hasPermission]
  );

  // --- Invoices ---
  const createInvoice: CrmContextValue['createInvoice'] = useCallback(
    (params) => {
      if (!hasPermission('create')) {
        return { ok: false, error: 'Your administrator role does not have permission to create invoices.' };
      }
      const customer = dbRef.current.customers.find((c) => c.id === params.customerId);
      if (!customer) return { ok: false, error: 'Please select a customer.' };
      if (params.items.length === 0) return { ok: false, error: 'Add at least one jewellery item.' };

      const val = calculateDocumentValuation({
        items: params.items,
        supplierStateCode: dbRef.current.settings.stateCode,
        placeOfSupplyCode: params.placeOfSupplyCode,
        invoiceDiscount: params.invoiceDiscount,
        exchange: params.exchange,
      });
      if (val.validationErrors.length > 0) {
        return { ok: false, error: val.validationErrors[0] };
      }

      const lineItems: DocumentLineItem[] = params.items.map((it, idx) => ({
        ...it,
        computed: val.items[idx],
      }));

      const manualOrderRef = params.orderRef?.trim();
      if (manualOrderRef) {
        const duplicateOrderRef = dbRef.current.invoices.find(
          (inv) => (inv.orderRef ?? '').trim().toUpperCase() === manualOrderRef.toUpperCase()
        );
        if (duplicateOrderRef) {
          return {
            ok: false,
            error: `Order / Ref No "${manualOrderRef}" is already used on ${duplicateOrderRef.invoiceNumber}. Use a unique reference.`,
          };
        }
      }

      let created: Invoice | undefined;
      commit((prev) => {
        const ts = nowISO();
        const nextSeq = prev.sequences.invoiceSeq + 1;
        const currentCustomer = prev.customers.find((c) => c.id === customer.id) ?? customer;
        const builtInvoice = buildCustomerDocumentNumber(
          prev,
          currentCustomer,
          'invoice',
          resolveCustomerSequence(prev, currentCustomer, 'invoice') + 1
        );
        const invoiceNumber = builtInvoice.number;
        let nextCustomer = withCustomerSequence(currentCustomer, 'invoice', builtInvoice.sequence);

        let orderRef: string | undefined;
        if (manualOrderRef) {
          orderRef = manualOrderRef;
        } else {
          const builtOrder = buildCustomerDocumentNumber(
            prev,
            nextCustomer,
            'order',
            resolveCustomerSequence(prev, nextCustomer, 'order') + 1
          );
          orderRef = builtOrder.number;
          nextCustomer = withCustomerSequence(nextCustomer, 'order', builtOrder.sequence);
        }

        const assignedItems = assignMissingItemRefs(prev, nextCustomer, lineItems);
        nextCustomer = assignedItems.customer;
        const finalLineItems = assignedItems.items;

        const respAdmin = prev.admins.find((a) => a.id === params.responsibleAdminId);
        const invoice: Invoice = {
          id: createId(),
          invoiceNumber,
          invoiceDate: params.invoiceDate,
          deliveryDate: params.deliveryDate,
          paymentTerms: params.paymentTerms,
          supplyType: val.isIntraState ? 'intra_state' : 'inter_state',
          placeOfSupplyCode: params.placeOfSupplyCode,
          placeOfSupplyName: getStateNameByCode(params.placeOfSupplyCode),
          sourceEstimateId: params.sourceEstimateId,
          sourceEstimateNumber: params.sourceEstimateNumber,
          customerId: currentCustomer.id,
          customerSnapshot: {
            customerCode: currentCustomer.customerCode,
            fullName: currentCustomer.fullName,
            phone: currentCustomer.phone,
            address: currentCustomer.address,
            city: currentCustomer.city,
            state: currentCustomer.state,
            stateCode: currentCustomer.stateCode,
            pincode: currentCustomer.pincode,
            gstin: currentCustomer.gstin,
            pan: currentCustomer.pan,
          },
          sameAsBilling: params.sameAsBilling ?? true,
          consigneeSnapshot: params.sameAsBilling === false ? params.consigneeSnapshot : undefined,
          orderRef,
          salespersonName: params.salespersonName,
          reverseCharge: params.reverseCharge ?? false,
          metalWeightSubtotals: val.metalWeightSubtotals,
          shopSnapshot: {
            shopName: prev.settings.shopName,
            address: `${prev.settings.address}, ${prev.settings.city} - ${prev.settings.pincode}`,
            phone: [prev.settings.phone, prev.settings.secondaryPhone].filter(Boolean).join(' / '),
            email: prev.settings.email,
            gstin: prev.settings.gstin,
            state: prev.settings.state,
            stateCode: prev.settings.stateCode,
            bankName: prev.settings.bankName,
            accountName: prev.settings.accountName,
            accountNumber: prev.settings.accountNumber,
            ifscCode: prev.settings.ifscCode,
            branch: prev.settings.branch,
            upiId: prev.settings.upiId,
          },
          items: finalLineItems,
          taxSummaryLines: val.taxSummaryLines.map((l) => ({
            hsnCode: l.hsnCode,
            gstRatePercent: l.gstRatePercent,
            taxableValue: l.taxableValue,
            cgst: l.cgst,
            sgst: l.sgst,
            igst: l.igst,
            totalTax: l.totalTax,
          })),
          exchange: params.exchange?.enabled
            ? { ...params.exchange, assessedValue: val.exchangeAssessedValue }
            : undefined,
          totalGrossWeight: val.totalGrossWeight,
          totalStoneWeight: val.totalStoneWeight,
          totalNetWeight: val.totalNetWeight,
          totalWastageWeight: val.totalWastageWeight,
          totalBillableWeight: val.totalBillableWeight,
          totalGoldValue: val.totalGoldValue,
          totalWastage: val.totalWastage,
          totalLabour: val.totalLabour,
          totalStoneCharges: val.totalStoneCharges,
          totalOtherCharges: val.totalOtherCharges,
          totalItemDiscounts: val.totalItemDiscounts,
          invoiceDiscount: val.invoiceDiscount,
          taxableSubtotal: val.taxableSubtotal,
          cgstTotal: val.cgstTotal,
          sgstTotal: val.sgstTotal,
          igstTotal: val.igstTotal,
          totalTax: val.totalTax,
          roundOff: val.roundOff,
          grandTotal: val.grandTotal,
          paidAmount: 0,
          balanceDue: val.grandTotal,
          overpaidAmount: 0,
          paymentStatus: 'unpaid',
          status: 'issued',
          notes: params.notes,
          createdBy: activeAdmin.displayName,
          responsibleAdminId: respAdmin?.id,
          responsibleAdminName: respAdmin?.displayName,
          createdAt: ts,
          updatedAt: ts,
        };
        created = invoice;

        // Deduct inventory via movement ledger if item is linked to catalogue product
        let nextProducts = prev.products;
        const newMovements: InventoryMovement[] = [];
        if (params.deductStock !== false) {
          for (const it of finalLineItems) {
            if (!it.productId) continue;
            const prod = nextProducts.find((p) => p.id === it.productId);
            if (!prod) continue;
            const qtyRequested = Math.max(1, it.quantity || 1);
            // Never write a ledger out-delta larger than available stock; the
            // catalogue clamps to zero, so the movement must match that clamp.
            const qtyOut = Math.min(qtyRequested, Math.max(0, prod.stockQuantity));
            if (qtyOut <= 0) continue;
            newMovements.push({
              id: createId(),
              productId: prod.id,
              productCode: prod.productCode,
              productName: prod.name,
              movementType: 'sale',
              quantityDelta: -qtyOut,
              weightDelta: -roundGrams(it.computed.netWeight),
              huid: it.huid || prod.huid,
              referenceType: 'invoice',
              referenceId: invoice.id,
              referenceNumber: invoice.invoiceNumber,
              remarks: `Sold via ${invoice.invoiceNumber}`,
              createdBy: activeAdmin.displayName,
              createdAt: ts,
            });
            nextProducts = nextProducts.map((p) => {
              if (p.id !== prod.id) return p;
              const nextQty = Math.max(0, p.stockQuantity - qtyOut);
              return { ...p, stockQuantity: nextQty, stockStatus: stockStatusFromQty(nextQty), updatedAt: ts };
            });
          }
        }

        // Preserve source estimate and link it
        const nextEstimates = params.sourceEstimateId
          ? prev.estimates.map((e) =>
              e.id === params.sourceEstimateId
                ? {
                    ...e,
                    status: 'converted' as const,
                    convertedInvoiceId: invoice.id,
                    convertedInvoiceNumber: invoice.invoiceNumber,
                    updatedAt: ts,
                  }
                : e
            )
          : prev.estimates;

        const activities: CustomerActivity[] = [
          {
            id: createId(),
            customerId: customer.id,
            eventType: 'invoice_created',
            title: `Invoice ${invoice.invoiceNumber}`,
            description: `Issued GST invoice for ₹${invoice.grandTotal.toLocaleString('en-IN')}.`,
            referenceId: invoice.id,
            createdBy: activeAdmin.displayName,
            createdAt: ts,
          },
          ...(invoice.exchange
            ? [
                {
                  id: createId(),
                  customerId: customer.id,
                  eventType: 'exchange' as const,
                  title: `Old Gold Exchange (${invoice.invoiceNumber})`,
                  description: `${invoice.exchange.grossWeight}g assessed at ₹${invoice.exchange.assessedValue.toLocaleString('en-IN')}.`,
                  referenceId: invoice.id,
                  createdBy: activeAdmin.displayName,
                  createdAt: ts,
                },
              ]
            : []),
          ...prev.customerActivities,
        ];

        // Auto-generate opaque revocable Digital Customer QR token for this invoice
        const expiryDays = prev.settings.qrExpiryDays ?? 365;
        const expiresAt = new Date(Date.now() + expiryDays * 86400000).toISOString();
        const newQrToken: InvoiceQrToken = {
          id: createId(),
          token: generateOpaqueQrToken(24),
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          customerId: customer.id,
          status: 'active',
          expiresAt,
          createdAt: ts,
        };

        return {
          ...prev,
          invoices: [invoice, ...prev.invoices],
          estimates: nextEstimates,
          customers: prev.customers.map((c) => (c.id === nextCustomer.id ? nextCustomer : c)),
          products: nextProducts,
          inventoryMovements: [...newMovements, ...prev.inventoryMovements],
          customerActivities: activities,
          qrTokens: [newQrToken, ...(prev.qrTokens ?? [])],
          sequences: { ...prev.sequences, invoiceSeq: nextSeq },
          auditLogs: pushAudit(prev, {
            entityType: 'invoice',
            entityId: invoice.id,
            entityLabel: invoice.invoiceNumber,
            action: 'create',
            summary: `Issued invoice ${invoice.invoiceNumber} (Order/Ref ${orderRef ?? 'Nil'}) to ${currentCustomer.fullName} for ₹${invoice.grandTotal.toLocaleString('en-IN')}.`,
          }),
        };
      });
      return { ok: true, invoice: created };
    },
    [commit, activeAdmin, hasPermission]
  );

  const convertEstimateToInvoice: CrmContextValue['convertEstimateToInvoice'] = useCallback(
    (estimateId, responsibleAdminId) => {
      const est = dbRef.current.estimates.find((e) => e.id === estimateId);
      if (!est) return { ok: false, error: 'Estimate not found.' };
      if (est.status === 'converted' && est.convertedInvoiceId) {
        return { ok: false, error: `Estimate already converted to ${est.convertedInvoiceNumber}.` };
      }
      if (est.status === 'rejected' || est.status === 'expired') {
        return {
          ok: false,
          error: `This estimate is marked "${est.status}" and cannot be converted. Change its status back to Draft/Sent/Approved first, or create a new estimate.`,
        };
      }
      if (!est.items || est.items.length === 0) {
        return { ok: false, error: 'Estimate has no line items and cannot be converted.' };
      }
      return createInvoice({
        customerId: est.customerId,
        invoiceDate: todayISO(),
        placeOfSupplyCode: est.placeOfSupplyCode,
        items: est.items.map(({ computed: _c, ...rest }) => rest),
        invoiceDiscount: est.invoiceDiscount,
        exchange: est.exchange,
        notes: est.notes,
        sourceEstimateId: est.id,
        sourceEstimateNumber: est.estimateNumber,
        responsibleAdminId: responsibleAdminId ?? est.responsibleAdminId,
      });
    },
    [createInvoice]
  );

  const cancelInvoice: CrmContextValue['cancelInvoice'] = useCallback(
    (invoiceId, reason) => {
      if (!hasPermission('cancel')) {
        return { ok: false, error: 'Your administrator role does not have cancel permission.' };
      }
      if (!reason.trim()) return { ok: false, error: 'Cancellation reason is mandatory.' };
      const inv = dbRef.current.invoices.find((i) => i.id === invoiceId);
      if (!inv) return { ok: false, error: 'Invoice not found.' };
      if (inv.status === 'cancelled') return { ok: false, error: 'Invoice is already cancelled.' };

      // Money safety: an invoice with valid receipts cannot simply be cancelled,
      // otherwise those receipts would allocate to a dead invoice and the money
      // would vanish from outstanding/advance reporting. Reverse the receipts first.
      const linkedValidReceipts = dbRef.current.receipts.filter(
        (r) =>
          r.status === 'valid' && r.allocations.some((a) => a.invoiceId === invoiceId)
      );
      if (linkedValidReceipts.length > 0) {
        const totalAllocated = linkedValidReceipts.reduce(
          (sum, r) =>
            addPaise(
              sum,
              ...r.allocations
                .filter((a) => a.invoiceId === invoiceId)
                .map((a) => toPaise(a.allocatedAmount))
            ),
          0
        );
        return {
          ok: false,
          error: `This invoice has ${linkedValidReceipts.length} valid receipt(s) totalling ${fromPaise(
            totalAllocated
          )}. Cancel/reverse those receipts first (Receipts page), then cancel the invoice.`,
        };
      }

      commit((prev) => {
        const ts = nowISO();
        // Reverse stock movements previously deducted by this invoice
        const saleMovements = prev.inventoryMovements.filter(
          (m) => m.referenceType === 'invoice' && m.referenceId === invoiceId && m.movementType === 'sale'
        );
        let nextProducts = prev.products;
        const returnMovements: InventoryMovement[] = [];
        for (const m of saleMovements) {
          const qtyBack = Math.abs(m.quantityDelta);
          returnMovements.push({
            id: createId(),
            productId: m.productId,
            productCode: m.productCode,
            productName: m.productName,
            movementType: 'return',
            quantityDelta: qtyBack,
            weightDelta: Math.abs(m.weightDelta),
            huid: m.huid,
            referenceType: 'invoice',
            referenceId: inv.id,
            referenceNumber: inv.invoiceNumber,
            remarks: `Stock restored on cancellation of ${inv.invoiceNumber}: ${reason.trim()}`,
            createdBy: activeAdmin.displayName,
            createdAt: ts,
          });
          nextProducts = nextProducts.map((p) => {
            if (p.id !== m.productId) return p;
            const q = p.stockQuantity + qtyBack;
            return { ...p, stockQuantity: q, stockStatus: stockStatusFromQty(q), updatedAt: ts };
          });
        }

        // Release the source estimate so it can be corrected and re-converted.
        const nextEstimates = inv.sourceEstimateId
          ? prev.estimates.map((e) =>
              e.id === inv.sourceEstimateId
                ? {
                    ...e,
                    status: 'approved' as const,
                    convertedInvoiceId: undefined,
                    convertedInvoiceNumber: undefined,
                    updatedAt: ts,
                  }
                : e
            )
          : prev.estimates;

        return {
          ...prev,
          estimates: nextEstimates,
          invoices: prev.invoices.map((i) =>
            i.id === invoiceId
              ? {
                  ...i,
                  status: 'cancelled',
                  // No valid receipts remain at this point (blocked above), so
                  // clear stale paid snapshots to keep reports consistent.
                  paidAmount: 0,
                  balanceDue: 0,
                  overpaidAmount: 0,
                  paymentStatus: 'unpaid' as const,
                  cancellationReason: reason.trim(),
                  cancelledAt: ts,
                  cancelledBy: activeAdmin.displayName,
                  updatedAt: ts,
                }
              : i
          ),
          products: nextProducts,
          inventoryMovements: [...returnMovements, ...prev.inventoryMovements],
          customerActivities: [
            {
              id: createId(),
              customerId: inv.customerId,
              eventType: 'invoice_cancelled',
              title: `Invoice ${inv.invoiceNumber} Cancelled`,
              description: `Reason: ${reason.trim()}`,
              referenceId: inv.id,
              createdBy: activeAdmin.displayName,
              createdAt: ts,
            },
            ...prev.customerActivities,
          ],
          auditLogs: pushAudit(prev, {
            entityType: 'invoice',
            entityId: inv.id,
            entityLabel: inv.invoiceNumber,
            action: 'cancel',
            summary: `Cancelled invoice ${inv.invoiceNumber}.`,
            reason: reason.trim(),
          }),
        };
      });
      return { ok: true };
    },
    [commit, activeAdmin, hasPermission]
  );

  // --- Receipts (Four-Admin Accountability Enforced!) ---
  const createReceipt: CrmContextValue['createReceipt'] = useCallback(
    (params) => {
      if (!hasPermission('create')) {
        return { ok: false, error: 'Your administrator role does not have permission to create receipts.' };
      }
      const adminCheck = requireResponsibleAdmin(params.responsibleAdminId);
      if (!adminCheck.valid) return { ok: false, error: adminCheck.error! };

      const admin = dbRef.current.admins.find((a) => a.id === params.responsibleAdminId);
      if (!admin) return { ok: false, error: 'Selected Responsible Administrator was not found.' };

      const customer = dbRef.current.customers.find((c) => c.id === params.customerId);
      if (!customer) return { ok: false, error: 'Please select a customer.' };

      if (toPaise(params.amountReceived) <= 0) {
        return { ok: false, error: 'Amount received must be greater than zero.' };
      }

      const manualGoldErr =
        params.manualGoldRate !== undefined
          ? validateRateInput(params.manualGoldRate, 'Manual gold rate')
          : null;
      if (manualGoldErr) return { ok: false, error: manualGoldErr };
      const manualSilverErr =
        params.manualSilverRate !== undefined
          ? validateRateInput(params.manualSilverRate, 'Manual silver rate')
          : null;
      if (manualSilverErr) return { ok: false, error: manualSilverErr };

      if (params.paymentMethod === 'split') {
        const splitCheck = validateSplitPayments(params.amountReceived, params.splitPayments);
        if (!splitCheck.valid) return { ok: false, error: splitCheck.error! };
      }

      const allocatedTotalPaise = addPaise(...params.allocations.map((a) => toPaise(a.allocatedAmount)));
      if (allocatedTotalPaise > toPaise(params.amountReceived)) {
        return {
          ok: false,
          error: `Allocated total (₹${fromPaise(allocatedTotalPaise).toFixed(2)}) cannot exceed receipt amount.`,
        };
      }

      const allocatedByInvoice = new Map<string, number>();
      for (const alloc of params.allocations) {
        if (!Number.isFinite(alloc.allocatedAmount) || alloc.allocatedAmount < 0) {
          return { ok: false, error: 'Invoice allocation must be a valid non-negative amount.' };
        }
        const allocatedPaise = toPaise(alloc.allocatedAmount);
        const inv = dbRef.current.invoices.find((i) => i.id === alloc.invoiceId);
        if (!inv) {
          return { ok: false, error: `Invoice ${alloc.invoiceNumber} was not found.` };
        }
        if (inv.status !== 'issued') {
          return { ok: false, error: `Cannot allocate payment to cancelled invoice ${inv.invoiceNumber}.` };
        }
        if (inv.customerId !== customer.id) {
          return { ok: false, error: `Invoice ${inv.invoiceNumber} belongs to a different customer.` };
        }
        const cumulativeForInvoice = addPaise(
          allocatedByInvoice.get(inv.id) ?? 0,
          allocatedPaise
        );
        if (cumulativeForInvoice > toPaise(inv.balanceDue)) {
          return {
            ok: false,
            error: `Total allocation to ${inv.invoiceNumber} cannot exceed its balance due (₹${inv.balanceDue.toFixed(2)}).`,
          };
        }
        allocatedByInvoice.set(inv.id, cumulativeForInvoice);
      }

      let created: Receipt | undefined;
      commit((prev) => {
        const ts = nowISO();
        const nextSeq = prev.sequences.receiptSeq + 1;
        const currentCustomer = prev.customers.find((c) => c.id === customer.id) ?? customer;
        const builtReceipt = buildCustomerDocumentNumber(
          prev,
          currentCustomer,
          'receipt',
          resolveCustomerSequence(prev, currentCustomer, 'receipt') + 1
        );
        const receiptNumber = builtReceipt.number;
        const nextCustomer = withCustomerSequence(
          currentCustomer,
          'receipt',
          builtReceipt.sequence
        );
        const normalizedSplits: SplitPaymentPart[] =
          params.paymentMethod === 'split'
            ? params.splitPayments
            : [
                {
                  method: params.paymentMethod,
                  amount: params.amountReceived,
                  reference: params.transactionRef,
                },
              ];
        const primary = params.allocations[0];
        // Customer-level outstanding snapshot across ALL open invoices, so a
        // multi-invoice settlement never records only the primary invoice's
        // balance. Unallocated money (advance) does not reduce invoice due.
        const previousBalancePaise = prev.invoices
          .filter((i) => i.customerId === customer.id && i.status === 'issued')
          .reduce((sum, i) => addPaise(sum, toPaise(i.balanceDue)), 0);
        const allocatedTotalPaise = params.allocations.reduce(
          (sum, a) => addPaise(sum, toPaise(a.allocatedAmount)),
          0
        );
        const previousBalance = fromPaise(previousBalancePaise);
        const remainingBalance = fromPaise(
          Math.max(0, subPaise(previousBalancePaise, allocatedTotalPaise))
        );

        // Resolve physical payment handler snapshot (3rd identity separate from creator & admin)
        const handler = params.paymentHandlerId
          ? prev.settings.paymentHandlers?.find((h) => h.id === params.paymentHandlerId)
          : undefined;

        const manualGoldRate =
          params.manualGoldRate !== undefined && params.manualGoldRate > 0
            ? toSafeRate(params.manualGoldRate)
            : undefined;
        const manualSilverRate =
          params.manualSilverRate !== undefined && params.manualSilverRate > 0
            ? toSafeRate(params.manualSilverRate)
            : undefined;
        const manualRateNote = params.manualRateNote?.trim() || undefined;
        const manualRates =
          manualGoldRate || manualSilverRate || manualRateNote
            ? { goldRate: manualGoldRate, silverRate: manualSilverRate, note: manualRateNote }
            : undefined;

        const receipt: Receipt = {
          id: createId(),
          receiptNumber,
          receiptDate: params.receiptDate,
          customerId: currentCustomer.id,
          customerName: currentCustomer.fullName,
          customerCode: currentCustomer.customerCode,
          primaryInvoiceId: primary?.invoiceId,
          primaryInvoiceNumber: primary?.invoiceNumber,
          relatedEstimateId: params.relatedEstimateId,
          allocations: params.allocations,
          amountReceived: params.amountReceived,
          paymentMethod: params.paymentMethod,
          splitPayments: normalizedSplits,
          transactionRef: params.transactionRef,
          remarks: params.remarks,
          manualRates,
          responsibleAdminId: admin.id,
          responsibleAdminCode: admin.code,
          responsibleAdminName: admin.displayName,
          paymentHandlerId: handler?.id,
          paymentHandlerName: handler?.name,
          allocatedAmount: fromPaise(allocatedTotalPaise),
          previousBalance,
          remainingBalance,
          createdBy: activeAdmin.displayName,
          status: 'valid',
          createdAt: ts,
          updatedAt: ts,
        };
        created = receipt;
        const nextReceipts = [receipt, ...prev.receipts];
        const nextInvoices = recalculateInvoicesWithReceipts(prev.invoices, nextReceipts);

        return {
          ...prev,
          receipts: nextReceipts,
          invoices: nextInvoices,
          customers: prev.customers.map((c) => (c.id === nextCustomer.id ? nextCustomer : c)),
          customerActivities: [
            {
              id: createId(),
              customerId: currentCustomer.id,
              eventType: 'receipt_created',
              title: `Receipt ${receipt.receiptNumber}`,
              description: `Received ₹${receipt.amountReceived.toLocaleString('en-IN')} (${receipt.paymentMethod}) — Responsible: ${admin.displayName}.`,
              referenceId: receipt.id,
              createdBy: activeAdmin.displayName,
              createdAt: ts,
            },
            ...prev.customerActivities,
          ],
          sequences: { ...prev.sequences, receiptSeq: nextSeq },
          auditLogs: pushAudit(prev, {
            entityType: 'receipt',
            entityId: receipt.id,
            entityLabel: receipt.receiptNumber,
            action: 'create',
            summary: `Receipt ${receipt.receiptNumber} of ₹${receipt.amountReceived.toLocaleString('en-IN')} from ${currentCustomer.fullName} | Responsible: ${admin.displayName} | Created by: ${activeAdmin.displayName}.`,
          }),
        };
      });
      return { ok: true, receipt: created };
    },
    [commit, activeAdmin, hasPermission]
  );

  // --- Clear Outstanding: full settlement via an audited receipt allocated across open invoices ---
  const settleOutstanding: CrmContextValue['settleOutstanding'] = useCallback(
    (params) => {
      const adminCheck = requireResponsibleAdmin(params.responsibleAdminId);
      if (!adminCheck.valid) return { ok: false, error: adminCheck.error! };

      const customer = dbRef.current.customers.find((c) => c.id === params.customerId);
      if (!customer) return { ok: false, error: 'Customer not found.' };

      const requestedAmount =
        params.amount === undefined || params.amount === null
          ? undefined
          : Number(params.amount);
      if (
        requestedAmount !== undefined &&
        (!Number.isFinite(requestedAmount) || requestedAmount <= 0)
      ) {
        return { ok: false, error: 'Enter a valid settlement amount greater than zero.' };
      }

      const settlement = computeSettlementAllocations(
        dbRef.current.invoices,
        customer.id,
        params.invoiceId,
        requestedAmount
      );
      if ('error' in settlement) {
        return { ok: false, error: settlement.error };
      }

      const scopeLabel = params.invoiceId ? 'the selected invoice' : 'open invoices';
      const invoiceLabel =
        settlement.invoiceCount === 1
          ? `invoice ${settlement.allocations[0].invoiceNumber}`
          : `${settlement.invoiceCount} open invoices`;
      const defaultRemarks = settlement.isFullSettlement
        ? `Outstanding cleared in full against ${invoiceLabel}.`
        : `Partial payment of ₹${settlement.totalAmount.toFixed(2)} allocated oldest-first against ${scopeLabel}; ₹${settlement.remainingOutstanding.toFixed(2)} remains due.`;
      const res = createReceipt({
        receiptDate: params.receiptDate,
        customerId: customer.id,
        allocations: settlement.allocations.map((a) => ({
          invoiceId: a.invoiceId,
          invoiceNumber: a.invoiceNumber,
          allocatedAmount: a.allocatedAmount,
        })),
        amountReceived: settlement.totalAmount,
        paymentMethod: params.paymentMethod,
        splitPayments: [
          {
            method: params.paymentMethod,
            amount: settlement.totalAmount,
            reference: params.transactionRef?.trim() || undefined,
          },
        ],
        transactionRef: params.transactionRef?.trim() || undefined,
        remarks: params.remarks?.trim() || defaultRemarks,
        responsibleAdminId: params.responsibleAdminId,
        paymentHandlerId: params.paymentHandlerId,
      });
      if (!res.ok) return { ok: false, error: res.error };
      return {
        ok: true,
        receipt: res.receipt,
        settledAmount: settlement.totalAmount,
        invoiceCount: settlement.invoiceCount,
        remainingOutstanding: settlement.remainingOutstanding,
        isFullSettlement: settlement.isFullSettlement,
      };
    },
    [createReceipt]
  );

  // --- Apply existing advance / on-account credit to outstanding invoices ---
  const allocateAdvanceToOutstanding: CrmContextValue['allocateAdvanceToOutstanding'] =
    useCallback(
      (customerId, invoiceId) => {
        if (!hasPermission('edit')) {
          return { ok: false, error: 'Your administrator role does not have permission to adjust advances.' };
        }
        const customer = dbRef.current.customers.find((c) => c.id === customerId);
        if (!customer) return { ok: false, error: 'Customer not found.' };

        const plan = computeAdvanceAllocationPlan(
          dbRef.current.receipts,
          dbRef.current.invoices,
          customerId,
          invoiceId
        );
        if ('error' in plan) return { ok: false, error: plan.error };

        commit((prev) => {
          const updateByReceipt = new Map(plan.updates.map((u) => [u.receiptId, u]));
          const ts = nowISO();
          const preAllocationOutstandingPaise = prev.invoices
            .filter((i) => i.customerId === customerId && i.status === 'issued')
            .reduce((sum, i) => addPaise(sum, toPaise(i.balanceDue)), 0);
          const nextReceipts = prev.receipts.map((r) => {
            const update = updateByReceipt.get(r.id);
            if (!update) return r;
            const newAllocatedPaise = addPaise(
              ...update.allocations.map((a) => toPaise(a.allocatedAmount))
            );
            const previousBalancePaise =
              r.previousBalance !== undefined
                ? toPaise(r.previousBalance)
                : preAllocationOutstandingPaise;
            const remainingBalancePaise =
              r.remainingBalance !== undefined
                ? Math.max(0, subPaise(toPaise(r.remainingBalance), toPaise(update.addedAmount)))
                : Math.max(0, subPaise(previousBalancePaise, newAllocatedPaise));
            return {
              ...r,
              allocations: update.allocations,
              allocatedAmount: fromPaise(newAllocatedPaise),
              previousBalance: r.previousBalance ?? fromPaise(previousBalancePaise),
              remainingBalance: fromPaise(remainingBalancePaise),
              updatedAt: ts,
            };
          });
          const nextInvoices = recalculateInvoicesWithReceipts(prev.invoices, nextReceipts);
          return {
            ...prev,
            receipts: nextReceipts,
            invoices: nextInvoices,
            customerActivities: [
              {
                id: createId(),
                customerId,
                eventType: 'advance_adjusted' as const,
                title: 'Advance Adjusted Against Dues',
                description: `Adjusted ${formatINR(plan.totalAllocated)} of advance credit across ${plan.invoiceCount} invoice(s); ${formatINR(plan.remainingOutstanding)} remains due.`,
                createdBy: activeAdmin.displayName,
                createdAt: ts,
              },
              ...prev.customerActivities,
            ],
            auditLogs: pushAudit(prev, {
              entityType: 'receipt',
              entityId: customerId,
              entityLabel: `${customer.customerCode} ${customer.fullName}`,
              action: 'update',
              summary: `Allocated ${formatINR(plan.totalAllocated)} of existing advance/on-account receipts to ${plan.invoiceCount} invoice(s) for ${customer.fullName}.`,
            }),
          };
        });

        return {
          ok: true,
          allocatedAmount: plan.totalAllocated,
          invoiceCount: plan.invoiceCount,
          remainingOutstanding: plan.remainingOutstanding,
        };
      },
      [commit, activeAdmin, hasPermission]
    );

  const cancelReceipt: CrmContextValue['cancelReceipt'] = useCallback(
    (receiptId, reason) => {
      if (!hasPermission('cancel')) {
        return { ok: false, error: 'Your administrator role does not have cancel permission.' };
      }
      if (!reason.trim()) return { ok: false, error: 'Cancellation reason is mandatory.' };
      const rec = dbRef.current.receipts.find((r) => r.id === receiptId);
      if (!rec) return { ok: false, error: 'Receipt not found.' };
      if (rec.status === 'cancelled') return { ok: false, error: 'Receipt is already cancelled.' };

      commit((prev) => {
        const ts = nowISO();
        const nextReceipts = prev.receipts.map((r) =>
          r.id === receiptId
            ? {
                ...r,
                status: 'cancelled' as const,
                cancellationReason: reason.trim(),
                cancelledAt: ts,
                cancelledBy: activeAdmin.displayName,
                updatedAt: ts,
              }
            : r
        );
        const reversal = {
          id: createId(),
          receiptId: rec.id,
          receiptNumber: rec.receiptNumber,
          reversedAmount: rec.amountReceived,
          reason: reason.trim(),
          reversedBy: activeAdmin.displayName,
          createdAt: ts,
        };
        const nextInvoices = recalculateInvoicesWithReceipts(prev.invoices, nextReceipts);
        return {
          ...prev,
          receipts: nextReceipts,
          invoices: nextInvoices,
          paymentReversals: [reversal, ...prev.paymentReversals],
          customerActivities: [
            {
              id: createId(),
              customerId: rec.customerId,
              eventType: 'receipt_cancelled',
              title: `Receipt ${rec.receiptNumber} Reversed`,
              description: `₹${rec.amountReceived.toLocaleString('en-IN')} reversed. Reason: ${reason.trim()}`,
              referenceId: rec.id,
              createdBy: activeAdmin.displayName,
              createdAt: ts,
            },
            ...prev.customerActivities,
          ],
          auditLogs: pushAudit(prev, {
            entityType: 'receipt',
            entityId: rec.id,
            entityLabel: rec.receiptNumber,
            action: 'cancel',
            summary: `Cancelled & reversed receipt ${rec.receiptNumber} (₹${rec.amountReceived.toLocaleString('en-IN')}).`,
            reason: reason.trim(),
          }),
        };
      });
      return { ok: true };
    },
    [commit, activeAdmin, hasPermission]
  );

  // --- Expenses ---
  const addExpense: CrmContextValue['addExpense'] = useCallback(
    (params) => {
      if (!hasPermission('create')) {
        return { ok: false, error: 'Your administrator role does not have permission to create expenses.' };
      }
      if (!params.description.trim()) return { ok: false, error: 'Expense description is required.' };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(params.expenseDate) || Number.isNaN(new Date(params.expenseDate).getTime())) {
        return { ok: false, error: 'Expense date must be a valid date (YYYY-MM-DD).' };
      }
      if (!Number.isFinite(params.amount) || params.amount <= 0) {
        return { ok: false, error: 'Amount must be a valid number greater than zero.' };
      }
      let created: Expense | undefined;
      commit((prev) => {
        const ts = nowISO();
        const nextSeq = prev.sequences.expenseSeq + 1;
        const expenseNumber = formatDocNumber(
          prev.settings.expensePrefix,
          prev.settings.financialYear,
          nextSeq
        );
        const resp = prev.admins.find((a) => a.id === params.responsibleAdminId);
        const expense: Expense = {
          id: createId(),
          expenseNumber,
          category: params.category,
          description: params.description.trim(),
          amount: params.amount,
          paymentMethod: params.paymentMethod,
          expenseDate: params.expenseDate,
          vendor: params.vendor,
          responsibleAdminId: resp?.id,
          responsibleAdminName: resp?.displayName,
          remarks: params.remarks,
          createdBy: activeAdmin.displayName,
          createdAt: ts,
          updatedAt: ts,
        };
        created = expense;
        return {
          ...prev,
          expenses: [expense, ...prev.expenses],
          sequences: { ...prev.sequences, expenseSeq: nextSeq },
          auditLogs: pushAudit(prev, {
            entityType: 'expense',
            entityId: expense.id,
            entityLabel: expense.expenseNumber,
            action: 'create',
            summary: `Logged expense ${expense.category}: ₹${expense.amount.toLocaleString('en-IN')} (${expense.description}).`,
          }),
        };
      });
      return { ok: true, expense: created };
    },
    [commit, activeAdmin, hasPermission]
  );

  // --- Backup & Restore ---
  const restoreBackup = useCallback(
    (incoming: DatabaseState) => {
      if (!hasPermission('manage_settings')) return;
      const normalized = normalizeDatabaseState(incoming);
      // Reconcile invoice payment fields from restored receipts so a hand-edited
      // or partially-corrupt backup can't restore inconsistent balances.
      normalized.invoices = recomputeInvoiceBalances(normalized.invoices, normalized.receipts);
      commit((prev) => ({
        ...normalized,
        auditLogs: [
          {
            id: createId(),
            entityType: 'backup',
            entityId: 'restore',
            entityLabel: 'JSON Restore',
            action: 'restore',
            summary: `Restored full backup (${normalized.customers.length} customers, ${normalized.invoices.length} invoices, ${normalized.receipts.length} receipts).`,
            performedBy: activeAdmin.displayName,
            createdAt: nowISO(),
          },
          ...(normalized.auditLogs ?? prev.auditLogs),
        ],
      }));
    },
    [commit, activeAdmin, hasPermission]
  );

  const mergeBackup = useCallback(
    (incoming: DatabaseState) => {
      if (!hasPermission('manage_settings')) {
        return { addedTotal: 0, skippedTotal: 0 };
      }
      const result = mergeDatabaseStates(dbRef.current, incoming);
      // Normalize the merged state too (e.g. legacy admins / undated legacy daily rates).
      const normalized = normalizeDatabaseState(result.next);
      commit(() => ({
        ...normalized,
        auditLogs: [
          {
            id: createId(),
            entityType: 'backup',
            entityId: 'merge',
            entityLabel: 'JSON Merge',
            action: 'merge',
            summary: `Merged backup: added ${result.addedTotal} records, skipped ${result.skippedTotal} duplicates.`,
            performedBy: activeAdmin.displayName,
            createdAt: nowISO(),
          },
          ...normalized.auditLogs,
        ],
      }));
      return { addedTotal: result.addedTotal, skippedTotal: result.skippedTotal };
    },
    [commit, activeAdmin, hasPermission]
  );

  // --- Secure Digital Customer QR Token Management ---
  const getActiveQrTokenForInvoice = useCallback(
    (invoiceId: string) => {
      return (db.qrTokens ?? []).find(
        (t) =>
          t.invoiceId === invoiceId &&
          t.status === 'active' &&
          isTokenValid({ status: t.status, expiresAt: t.expiresAt }).valid
      );
    },
    [db.qrTokens]
  );

  const regenerateInvoiceQrToken = useCallback(
    (invoiceId: string) => {
      if (!hasPermission('edit')) return undefined;
      const inv = dbRef.current.invoices.find((i) => i.id === invoiceId);
      if (!inv) return undefined;
      const ts = nowISO();
      const expiryDays = dbRef.current.settings.qrExpiryDays ?? 365;
      const nextToken: InvoiceQrToken = {
        id: createId(),
        token: generateOpaqueQrToken(24),
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customerId,
        status: 'active',
        expiresAt: new Date(Date.now() + expiryDays * 86400000).toISOString(),
        createdAt: ts,
      };
      commit((prev) => ({
        ...prev,
        qrTokens: [
          nextToken,
          ...(prev.qrTokens ?? []).map((t) =>
            t.invoiceId === invoiceId && t.status === 'active'
              ? { ...t, status: 'revoked' as const, revokedAt: ts, revokedBy: activeAdmin?.displayName ?? 'Admin' }
              : t
          ),
        ],
        auditLogs: pushAudit(prev, {
          entityType: 'invoice',
          entityId: inv.id,
          entityLabel: inv.invoiceNumber,
          action: 'update',
          summary: `Issued new Digital Customer QR token for ${inv.invoiceNumber} (previous token revoked).`,
        }),
      }));
      return nextToken;
    },
    [commit, activeAdmin, hasPermission]
  );

  const revokeInvoiceQrToken = useCallback(
    (invoiceId: string) => {
      if (!hasPermission('edit')) return;
      const ts = nowISO();
      commit((prev) => ({
        ...prev,
        qrTokens: (prev.qrTokens ?? []).map((t) =>
          t.invoiceId === invoiceId && t.status === 'active'
            ? { ...t, status: 'revoked' as const, revokedAt: ts, revokedBy: activeAdmin?.displayName ?? 'Admin' }
            : t
        ),
        qrAccessLogs: [
          {
            id: createId(),
            token: invoiceId,
            eventType: 'token_revoked' as const,
            detail: `Revoked by ${activeAdmin?.displayName ?? 'Admin'}`,
            createdAt: ts,
          },
          ...(prev.qrAccessLogs ?? []),
        ].slice(0, 500),
      }));
    },
    [commit, activeAdmin, hasPermission]
  );

  const logQrAccess = useCallback(
    (entry: Omit<QrAccessLog, 'id' | 'createdAt'>) => {
      const appendLocally = () => {
        commit((prev) => ({
          ...prev,
          qrAccessLogs: [
            {
              ...entry,
              id: createId(),
              createdAt: nowISO(),
            },
            ...(prev.qrAccessLogs ?? []),
          ].slice(0, 500),
        }));
      };

      if (isSupabaseConfigured) {
        // Append atomically in cloud via RPC so the customer's browser never
        // overwrites the live shop snapshot; shop devices see it via Realtime.
        void appendQrAccessLogToCloud(entry).then((res) => {
          if (!res.ok) appendLocally();
        });
        return;
      }
      appendLocally();
    },
    [commit]
  );

  const value: CrmContextValue = {
    db,
    loading,
    isAuthenticated,
    login,
    logout,
    changeOwnPassword,
    activeAdmin,
    switchAdmin,
    hasPermission,
    activePage,
    setActivePage,
    selectedCustomerId,
    openCustomerDetail,
    billingDraft,
    setBillingDraft,
    openEstimateInBuilder,
    moveProductToEstimate,
    estimatePrefillProducts,
    clearEstimatePrefill,
    printInvoiceId,
    setPrintInvoiceId,
    printReceiptId,
    setPrintReceiptId,
    globalSearch,
    setGlobalSearch,
    theme,
    toggleTheme,
    updateSettings,
    updateAdminProfile,
    addCustomer,
    updateCustomer,
    rateCustomer,
    archiveCustomer,
    addCustomerNote,
    toggleNoteComplete,
    addProduct,
    updateProduct,
    recordInventoryMovement,
    saveDailyRates,
    clearDailyRates,
    upsertMetalRate,
    deleteMetalRate,
    saveEstimate,
    updateEstimateStatus,
    convertEstimateToInvoice,
    createInvoice,
    cancelInvoice,
    createReceipt,
    settleOutstanding,
    allocateAdvanceToOutstanding,
    cancelReceipt,
    addExpense,
    restoreBackup,
    mergeBackup,
    supabaseConfigured: getSupabaseConfigInfo().configured,
    supabaseUrl: getSupabaseConfigInfo().url,
    cloudStatus,
    cloudMessage,
    liveSyncMode,
    lastSyncedAt,
    checkCloudConnection,
    pushToCloud,
    pullFromCloud,
    getActiveQrTokenForInvoice,
    regenerateInvoiceQrToken,
    revokeInvoiceQrToken,
    logQrAccess,
  };

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
};

export function useCrm(): CrmContextValue {
  const ctx = useContext(CrmContext);
  if (!ctx) throw new Error('useCrm must be used inside CrmProvider');
  return ctx;
}
