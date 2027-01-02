import type {
  ExchangeTaxTreatment,
  MetalType,
  OldGoldExchangeInput,
  ValuationItemInput,
  ValuationItemResult,
} from '@/lib/domain/valuation';
import type { PaymentMethod, PaymentStatus, SplitPaymentPart } from '@/lib/domain/payments';

export type PermissionKey =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'cancel'
  | 'export'
  | 'manage_settings'
  | 'manage_admins';

export type AdminRole = 'owner' | 'admin' | 'billing_operator' | 'sales_staff';

export interface PaymentHandler {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ShopSettings {
  id: string;
  shopName: string;
  tagline: string;
  secondaryTagline: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  phone: string;
  secondaryPhone?: string;
  email: string;
  gstin: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  ifscCode: string;
  branch: string;
  upiId: string;
  upiQrDataUrl?: string;
  logoDataUrl?: string;
  invoicePrefix: string; // e.g., INV
  estimatePrefix: string; // e.g., EST
  receiptPrefix: string; // e.g., RCP
  expensePrefix: string; // e.g., EXP
  orderPrefix?: string; // e.g., ORD (per-customer Order / Ref No sequence)
  financialYear: string; // e.g., 26-27
  /** Configurable customer & per-customer item numbering rules */
  customerPrefix?: string; // e.g., APTS or CU
  customerSeparator?: string; // e.g., -
  customerPadding?: number; // e.g., 2 -> APTS-01
  customerItemPrefix?: string; // e.g., APTS
  customerItemPadding?: number; // e.g., 3 -> APTS-005
  /** Configurable master of people who physically handle payments */
  paymentHandlers?: PaymentHandler[];
  /** Digital Customer Portal & QR Code Settings */
  digitalPortalEnabled?: boolean;
  customerQrEnabled?: boolean;
  upiQrEnabled?: boolean;
  contactQrEnabled?: boolean;
  qrExpiryDays?: number;
  /** Optional public HTTPS or LAN base URL used in printed QR codes so phones can open them directly */
  publicPortalUrl?: string;
  panThresholdRupees: number;
  panWarningEnabled: boolean;
  defaultGstRate: number;
  defaultExchangeTreatment: ExchangeTaxTreatment;
  /** Daily editable metal rates (gold & silver) — refreshable each day */
  dailyGoldRate: number;
  dailySilverRate: number;
  dailyRateDate: string; // YYYY-MM-DD when these daily rates were set
  termsAndConditions: string;
  updatedAt: string;
}

export interface AdminProfile {
  id: string;
  code: 'Admin 01' | 'Admin 02' | 'Admin 03' | 'Admin 04' | string;
  displayName: string;
  username: string;
  email: string;
  phone: string;
  role: AdminRole;
  isActive: boolean;
  isOwner?: boolean;
  permissions: PermissionKey[];
  password?: string; // Per-admin login password (configurable by Owner)
  pinCode?: string; // Reserved for optional hardware keypad PIN (hashed)
  createdAt: string;
  updatedAt: string;
}

export type CustomerCategory =
  | 'Regular'
  | 'New'
  | 'Premium'
  | 'Wholesale'
  | 'Business'
  | 'Inactive'
  | string;

export type CustomerDocumentKind = 'order' | 'estimate' | 'invoice' | 'receipt' | 'item';

/** Monotonic per-customer document counters (each customer starts at 1 independently). */
export type CustomerDocumentSequences = Record<CustomerDocumentKind, number>;

export interface Customer {
  id: string;
  customerCode: string; // e.g., #CU0001
  fullName: string;
  gender?: 'Male' | 'Female' | 'Other';
  fathersName?: string;
  mothersName?: string;
  phone: string;
  altPhone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  stateCode?: string;
  pincode?: string;
  gstin?: string;
  pan?: string;
  category: CustomerCategory;
  ratingStatus?: string; // e.g., Excellent, Good (legacy Contact Diary)
  /** Admin-assigned loyalty stars 1–5; 0/undefined = not rated. */
  loyaltyStars?: number;
  /** Admin-assigned behaviour/payment-conduct stars 1–5; 0/undefined = not rated. */
  behaviourStars?: number;
  notes?: string;
  /** Independent per-customer item reference counter (e.g., APTS-005, APTS-006) */
  itemSequence?: number;
  /** Per-customer document counters for Order/Ref, Estimate, Invoice, Receipt and Item refs. */
  documentSequences?: Partial<CustomerDocumentSequences>;
  archived: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerNote {
  id: string;
  customerId: string;
  noteType: 'note' | 'follow_up' | 'call' | 'visit';
  content: string;
  followUpDate?: string;
  /** Set when a follow-up/task is marked done; null/undefined = pending. */
  completedAt?: string | null;
  createdBy: string;
  createdAt: string;
}

export interface CustomerActivity {
  id: string;
  customerId: string;
  eventType:
    | 'created'
    | 'updated'
    | 'estimate_created'
    | 'invoice_created'
    | 'invoice_cancelled'
    | 'receipt_created'
    | 'receipt_cancelled'
    | 'advance_adjusted'
    | 'note_added'
    | 'rating_updated'
    | 'exchange';
  title: string;
  description: string;
  referenceId?: string;
  createdBy: string;
  createdAt: string;
}

export interface Product {
  id: string;
  productCode: string; // e.g., #PR0001
  name: string;
  category: string;
  productType?: string; // Normal, GOD, Casting, Antique, Coin, Stone, Stud
  metalType: MetalType;
  quality: string; // Exact user-entered purity string (never silently converted)
  purityFormat?: 'carat' | 'fineness' | 'percent' | 'touch' | 'custom';
  purityPercent: number;
  hsnCode: string;
  description?: string;
  defaultGrossWeight: number;
  defaultStoneWeight: number;
  defaultNetWeight: number;
  huid?: string;
  designNumber?: string;
  /** Separate distinct identifiers */
  sku?: string;
  barcode?: string;
  serialNumber?: string;
  batchNumber?: string;
  /** Optional diamond / gemstone attributes */
  stoneOrigin?: 'natural' | 'lab_grown' | '';
  stoneQuantity?: number;
  caratWeight?: number;
  stoneColor?: string;
  stoneClarity?: string;
  stoneCut?: string;
  stoneShape?: string;
  certificateNo?: string;
  stoneValue?: number;
  settingCharges?: number;
  supplier?: string;
  stockQuantity: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock' | 'reserved';
  location?: string;
  unitCost?: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type InventoryMovementType =
  | 'opening'
  | 'purchase'
  | 'stock_in'
  | 'stock_out'
  | 'sale'
  | 'return'
  | 'exchange'
  | 'adjustment';

export interface InventoryMovement {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  movementType: InventoryMovementType;
  quantityDelta: number; // + for in, - for out
  weightDelta: number; // grams, + for in, - for out
  huid?: string;
  referenceType?: 'invoice' | 'manual' | 'purchase' | 'return' | 'exchange';
  referenceId?: string;
  referenceNumber?: string;
  remarks?: string;
  createdBy: string;
  createdAt: string;
}

export interface MetalRate {
  id: string;
  metalType: MetalType;
  qualityLabel: string; // e.g., '24K Gold', '22K / 916 Gold', '18K Gold', 'Silver'
  purityPercent: number;
  ratePerGram: number;
  effectiveDate: string; // YYYY-MM-DD
  effectiveTime: string; // HH:mm
  enteredBy: string;
  updatedBy: string;
  remarks?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RateHistoryEntry {
  id: string;
  metalRateId: string;
  metalType: MetalType;
  qualityLabel: string;
  purityPercent: number;
  ratePerGram: number;
  effectiveDate: string;
  effectiveTime: string;
  enteredBy: string;
  updatedBy: string;
  remarks?: string;
  createdAt: string;
}

export interface DocumentLineItem extends ValuationItemInput {
  computed: ValuationItemResult;
}

export type EstimateStatus =
  | 'draft'
  | 'sent'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'converted';

export interface Estimate {
  id: string;
  estimateNumber: string; // e.g., EST/26-27/0001
  customerId: string;
  customerSnapshot: {
    customerCode: string;
    fullName: string;
    phone: string;
    address?: string;
    city?: string;
    state?: string;
    stateCode?: string;
    pincode?: string;
    gstin?: string;
    pan?: string;
  };
  estimateDate: string;
  validUntil?: string;
  placeOfSupplyCode: string;
  placeOfSupplyName: string;
  status: EstimateStatus;
  items: DocumentLineItem[];
  invoiceDiscount: number;
  exchange?: OldGoldExchangeInput;
  totalGrossWeight: number;
  totalStoneWeight: number;
  totalNetWeight: number;
  totalWastageWeight?: number;
  totalBillableWeight?: number;
  taxableSubtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalTax: number;
  roundOff: number;
  grandTotal: number;
  notes?: string;
  convertedInvoiceId?: string;
  convertedInvoiceNumber?: string;
  createdBy: string;
  responsibleAdminId?: string;
  createdAt: string;
  updatedAt: string;
}

export type InvoiceStatus = 'issued' | 'cancelled';

export interface InvoiceTaxLine {
  hsnCode: string;
  gstRatePercent: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string; // max 16 chars, e.g., INV/26-27/0001
  invoiceDate: string;
  deliveryDate?: string;
  paymentTerms?: string;
  supplyType: 'intra_state' | 'inter_state';
  placeOfSupplyCode: string;
  placeOfSupplyName: string;
  sourceEstimateId?: string;
  sourceEstimateNumber?: string;
  customerId: string;
  customerSnapshot: {
    customerCode: string;
    fullName: string;
    phone: string;
    address?: string;
    city?: string;
    state?: string;
    stateCode?: string;
    pincode?: string;
    gstin?: string;
    pan?: string;
  };
  /** Optional separate Consignee / Shipped To details */
  sameAsBilling?: boolean;
  consigneeSnapshot?: {
    recipientName: string;
    phone?: string;
    address?: string;
    city?: string;
    district?: string;
    state?: string;
    stateCode?: string;
    pincode?: string;
  };
  orderRef?: string;
  salespersonName?: string;
  reverseCharge?: boolean;
  metalWeightSubtotals?: Array<{
    metalType: string;
    grossWeight: number;
    stoneWeight: number;
    netWeight: number;
    unit: 'g' | 'ct';
  }>;
  shopSnapshot: {
    shopName: string;
    address: string;
    phone: string;
    email: string;
    gstin: string;
    state: string;
    stateCode: string;
    bankName: string;
    accountName: string;
    accountNumber: string;
    ifscCode: string;
    branch: string;
    upiId: string;
  };
  items: DocumentLineItem[];
  taxSummaryLines: InvoiceTaxLine[];
  exchange?: OldGoldExchangeInput & { assessedValue: number };
  totalGrossWeight: number;
  totalStoneWeight: number;
  totalNetWeight: number;
  totalWastageWeight?: number;
  totalBillableWeight?: number;
  totalGoldValue: number;
  totalWastage: number;
  totalLabour: number;
  totalStoneCharges: number;
  totalOtherCharges: number;
  totalItemDiscounts: number;
  invoiceDiscount: number;
  taxableSubtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalTax: number;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  overpaidAmount: number;
  paymentStatus: PaymentStatus;
  status: InvoiceStatus;
  cancellationReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  notes?: string;
  createdBy: string; // Authenticated operator user ID/name
  responsibleAdminId?: string; // Manually attributed admin (Admin 01–04)
  responsibleAdminName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptAllocation {
  invoiceId: string;
  invoiceNumber: string;
  allocatedAmount: number;
}

export interface Receipt {
  id: string;
  receiptNumber: string; // e.g., RCP/26-27/0001
  receiptDate: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  primaryInvoiceId?: string;
  primaryInvoiceNumber?: string;
  relatedEstimateId?: string;
  allocations: ReceiptAllocation[];
  amountReceived: number;
  paymentMethod: PaymentMethod;
  splitPayments: SplitPaymentPart[];
  transactionRef?: string;
  remarks?: string;
  /** Optional admin manual metal rate override recorded on this receipt. */
  manualRates?: {
    goldRate?: number;
    silverRate?: number;
    note?: string;
  };
  /** 1. Authenticated operator who created the receipt */
  createdBy: string;
  /** 2. Admin responsible for the transaction (Admin 01–04). Permanent snapshot. */
  responsibleAdminId: string;
  responsibleAdminCode: string;
  responsibleAdminName: string;
  /** 3. Physical payment handler (configurable master: Father, Rishi, Jeeva, Wife). Snapshot. */
  paymentHandlerId?: string;
  paymentHandlerName?: string;
  /** Total amount actually allocated against invoices (may be < amountReceived for advances). */
  allocatedAmount?: number;
  /** Snapshotted customer total outstanding before this receipt */
  previousBalance?: number;
  /** Customer total invoice outstanding after allocating this receipt */
  remainingBalance?: number;
  status: 'valid' | 'cancelled';
  cancellationReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentReversal {
  id: string;
  receiptId: string;
  receiptNumber: string;
  reversedAmount: number;
  reason: string;
  reversedBy: string;
  createdAt: string;
}

export type ExpenseCategory =
  | 'Rent'
  | 'Salary'
  | 'Electricity'
  | 'Transport'
  | 'Maintenance'
  | 'Marketing'
  | 'Office expenses'
  | 'Other';

export interface Expense {
  id: string;
  expenseNumber: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  expenseDate: string;
  vendor?: string;
  responsibleAdminId?: string;
  responsibleAdminName?: string;
  remarks?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  entityType:
    | 'customer'
    | 'product'
    | 'rate'
    | 'estimate'
    | 'invoice'
    | 'receipt'
    | 'inventory'
    | 'expense'
    | 'admin'
    | 'settings'
    | 'backup';
  entityId: string;
  entityLabel: string;
  action:
    | 'create'
    | 'update'
    | 'delete'
    | 'cancel'
    | 'convert'
    | 'restore'
    | 'merge'
    | 'stock_move'
    | 'expire';
  summary: string;
  reason?: string;
  beforeSnapshot?: string;
  afterSnapshot?: string;
  performedBy: string;
  createdAt: string;
}

export interface SequencesState {
  customerSeq: number;
  productSeq: number;
  estimateSeq: number;
  invoiceSeq: number;
  receiptSeq: number;
  expenseSeq: number;
  financialYear: string;
}

export interface InvoiceQrToken {
  id: string;
  token: string; // Opaque random token (NO PII)
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  status: 'active' | 'revoked';
  expiresAt: string;
  revokedAt?: string;
  revokedBy?: string;
  createdAt: string;
}

export interface QrAccessLog {
  id: string;
  token: string;
  invoiceNumber?: string;
  eventType:
    | 'scan_opened'
    | 'otp_requested'
    | 'otp_verified'
    | 'otp_failed'
    | 'pdf_downloaded'
    | 'token_revoked'
    | 'token_expired';
  detail?: string;
  createdAt: string;
}

export interface DatabaseState {
  settings: ShopSettings;
  admins: AdminProfile[];
  customers: Customer[];
  customerNotes: CustomerNote[];
  customerActivities: CustomerActivity[];
  products: Product[];
  inventoryMovements: InventoryMovement[];
  metalRates: MetalRate[];
  rateHistory: RateHistoryEntry[];
  estimates: Estimate[];
  invoices: Invoice[];
  receipts: Receipt[];
  paymentReversals: PaymentReversal[];
  expenses: Expense[];
  auditLogs: AuditLog[];
  qrTokens?: InvoiceQrToken[];
  qrAccessLogs?: QrAccessLog[];
  sequences: SequencesState;
}

export type NavPage =
  | 'dashboard'
  | 'customers'
  | 'customer-detail'
  | 'products'
  | 'rates'
  | 'estimates'
  | 'billing'
  | 'invoices'
  | 'receipts'
  | 'inventory'
  | 'admins'
  | 'expenses'
  | 'reports'
  | 'yearly-audit'
  | 'audit'
  | 'settings';
