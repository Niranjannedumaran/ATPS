import type { AdminProfile, DatabaseState, PermissionKey, ShopSettings } from '@/types/models';
import { currentFinancialYear, nowISO, todayISO } from '@/lib/utils';

export const ALL_PERMISSIONS: PermissionKey[] = [
  'view',
  'create',
  'edit',
  'delete',
  'cancel',
  'export',
  'manage_settings',
  'manage_admins',
];

export const DEFAULT_PRODUCT_CATEGORIES = [
  // Gold Jewellery
  'Chains & Chain Designs',
  'Necklaces & Chokers',
  'Pendants & Lockets',
  'Earrings, Studs & Jhumkas',
  'Chandbalis',
  'Rings',
  'Bangles, Bracelets & Kada',
  'Armlets & Vanki',
  'Waist Belts & Oddiyanam',
  'Nose Rings',
  'Anklets & Kolusu',
  'Toe Rings',
  'Bridal & Temple Jewellery',
  'Antique & Custom Jewellery',
  // Gold Investment
  'Gold Coins',
  'Gold Bars & Biscuits',
  'Bullion',
  // Silver Jewellery & Articles
  'Silver Jewellery',
  'Silver Anklets & Toe Rings',
  'Silver Coins & Bars',
  'Silver Plates, Bowls & Tumblers',
  'Silver Spoons & Dinner Sets',
  'Silver Pooja Articles & Trays',
  'Silver Diyas, Lamps & Idols',
  'Silver Kalasams & Gift Articles',
  // Diamond & Gemstones
  'Diamond Jewellery & Solitaire',
  'Polki, Kundan & Jadau',
  'Gemstones (Ruby/Emerald/Sapphire)',
  'Pearl, Coral & Navaratna',
  'CZ / American Diamond',
  // Platinum & Custom
  'Platinum Jewellery',
  'Other / Custom',
];

export const DEFAULT_PAYMENT_HANDLERS = [
  { id: 'handler-father', name: 'Father', isActive: true },
  { id: 'handler-rishi', name: 'Rishi', isActive: true },
  { id: 'handler-jeeva', name: 'Jeeva', isActive: true },
  { id: 'handler-wife', name: 'Wife', isActive: true },
];

/**
 * Salted SHA-256 hashes (salt: "apts-jewellers-v1") of the first-run passwords
 * for the four configured administrators. Plaintext passwords are never stored
 * in state; users can change these from "Change My Password" after first login.
 */
export const DEFAULT_ADMIN_PASSWORD_HASHES: Record<string, string> = {
  father: 'sha256:328aece86dcabf2c1539e470da54fde2f7a22af42b1fc6021bfc7dc3a70f12d6',
  rishi: 'sha256:dfdd164b270f6c6b4411cd7dc2a88af6c74552b5bfa4b1b4ec8ab3ae7dcf5115',
  wife: 'sha256:6ad42b2edaade4a7c4c15224bd9d557f16622f338b57664b3d5e475b976bfc9d',
  jeeva: 'sha256:ff686504b5c2ab79f90cc5c23e28fb512325c2665eb6dc872469c494c2f1c9b4',
};

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Rent',
  'Salary',
  'Electricity',
  'Transport',
  'Maintenance',
  'Marketing',
  'Office expenses',
  'Other',
];

export function createDefaultSettings(): ShopSettings {
  return {
    id: 'shop-apts-001',
    shopName: 'APTS JEWELLERS',
    tagline: 'Certified 22K/916 Gold — BIS Hallmark',
    secondaryTagline: 'Jewelry That Speaks from the Heart',
    address: '3/19, Makery Complex, Alangayam Road',
    city: 'Tirupattur',
    state: 'Tamil Nadu',
    stateCode: '33',
    pincode: '635601',
    phone: '9486246536',
    secondaryPhone: '9894211474',
    email: 'contact@aptsjewellers.example',
    gstin: '',
    bankName: '',
    accountName: 'APTS JEWELLERS',
    accountNumber: '',
    ifscCode: '',
    branch: 'Tirupattur',
    upiId: '',
    invoicePrefix: 'INV',
    estimatePrefix: 'EST',
    receiptPrefix: 'RCP',
    expensePrefix: 'EXP',
    orderPrefix: 'ORD',
    financialYear: currentFinancialYear(),
    customerPrefix: 'APTS',
    customerSeparator: '-',
    customerPadding: 2,
    customerItemPrefix: 'APTS',
    customerItemPadding: 3,
    paymentHandlers: DEFAULT_PAYMENT_HANDLERS.map((h) => ({ ...h })),
    digitalPortalEnabled: true,
    customerQrEnabled: true,
    upiQrEnabled: true,
    contactQrEnabled: false,
    qrExpiryDays: 365,
    panThresholdRupees: 200000,
    panWarningEnabled: true,
    defaultGstRate: 3,
    defaultExchangeTreatment: 'after_gst',
    dailyGoldRate: 0,
    dailySilverRate: 0,
    dailyRateDate: todayISO(),
    termsAndConditions:
      '1. Goods once sold will be taken back or exchanged only as per APTS Jewellers exchange policy.\n2. Subject to Tirupattur Jurisdiction only.\n3. Please verify weight, purity, and invoice details before leaving the counter.',
    updatedAt: nowISO(),
  };
}

export function createDefaultAdmins(): AdminProfile[] {
  const ts = nowISO();
  return [
    {
      id: 'admin-01',
      code: 'Admin 01',
      displayName: 'Father',
      username: 'father',
      password: DEFAULT_ADMIN_PASSWORD_HASHES.father,
      email: 'father@aptsjewellers.example',
      phone: '9486246536',
      role: 'owner',
      isOwner: true,
      isActive: true,
      permissions: [...ALL_PERMISSIONS],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'admin-02',
      code: 'Admin 02',
      displayName: 'Rishi',
      username: 'rishi',
      password: DEFAULT_ADMIN_PASSWORD_HASHES.rishi,
      email: 'rishi@aptsjewellers.example',
      phone: '9894211474',
      // Rishi is a full owner account (complete access, same as Father).
      role: 'owner',
      isOwner: true,
      isActive: true,
      permissions: [...ALL_PERMISSIONS],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'admin-03',
      code: 'Admin 03',
      displayName: 'Wife',
      username: 'wife',
      password: DEFAULT_ADMIN_PASSWORD_HASHES.wife,
      email: 'wife@aptsjewellers.example',
      phone: '',
      role: 'billing_operator',
      isActive: true,
      permissions: ['view', 'create', 'edit', 'export'],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'admin-04',
      code: 'Admin 04',
      displayName: 'Jeeva',
      username: 'jeeva',
      password: DEFAULT_ADMIN_PASSWORD_HASHES.jeeva,
      email: 'jeeva@aptsjewellers.example',
      phone: '',
      role: 'admin',
      isActive: true,
      permissions: ['view', 'create', 'edit', 'cancel', 'export'],
      createdAt: ts,
      updatedAt: ts,
    },
  ];
}

export function createInitialEmptyDatabase(): DatabaseState {
  const fy = currentFinancialYear();
  return {
    settings: createDefaultSettings(),
    admins: createDefaultAdmins(),
    customers: [],
    customerNotes: [],
    customerActivities: [],
    products: [],
    inventoryMovements: [],
    metalRates: [],
    rateHistory: [],
    estimates: [],
    invoices: [],
    receipts: [],
    paymentReversals: [],
    expenses: [],
    qrTokens: [],
    qrAccessLogs: [],
    auditLogs: [
      {
        id: 'audit-init',
        entityType: 'settings',
        entityId: 'shop-apts-001',
        entityLabel: 'APTS JEWELLERS',
        action: 'create',
        summary: `System initialized for APTS Jewellers (${todayISO()}) with 4 configurable administrators.`,
        performedBy: 'System',
        createdAt: nowISO(),
      },
    ],
    sequences: {
      customerSeq: 0,
      productSeq: 0,
      estimateSeq: 0,
      invoiceSeq: 0,
      receiptSeq: 0,
      expenseSeq: 0,
      financialYear: fy,
    },
  };
}
