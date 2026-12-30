import { addPaise, fromPaise, subPaise, toPaise } from './money';

export type PaymentMethod =
  | 'cash'
  | 'upi'
  | 'card'
  | 'bank_transfer'
  | 'cheque'
  | 'split'
  | 'other';

export type PaymentStatus = 'unpaid' | 'partially_paid' | 'paid' | 'overpaid';

export interface SplitPaymentPart {
  method: Exclude<PaymentMethod, 'split'>;
  amount: number;
  reference?: string;
}

export function validateSplitPayments(
  totalAmountRupees: number,
  parts: SplitPaymentPart[]
): { valid: boolean; sumRupees: number; differenceRupees: number; error: string | null } {
  const totalPaise = toPaise(totalAmountRupees);
  if (totalPaise <= 0) {
    return {
      valid: false,
      sumRupees: 0,
      differenceRupees: fromPaise(totalPaise),
      error: 'Receipt amount must be greater than zero.',
    };
  }
  if (!parts || parts.length === 0) {
    return {
      valid: false,
      sumRupees: 0,
      differenceRupees: fromPaise(totalPaise),
      error: 'At least one payment method component is required.',
    };
  }
  for (const part of parts) {
    if (toPaise(part.amount) < 0) {
      return {
        valid: false,
        sumRupees: 0,
        differenceRupees: 0,
        error: 'Payment component amounts cannot be negative.',
      };
    }
  }
  const sumPaise = addPaise(...parts.map((p) => toPaise(p.amount)));
  const diffPaise = subPaise(totalPaise, sumPaise);
  if (diffPaise !== 0) {
    return {
      valid: false,
      sumRupees: fromPaise(sumPaise),
      differenceRupees: fromPaise(diffPaise),
      error: `Split payment total (₹${fromPaise(sumPaise).toFixed(2)}) must equal receipt amount (₹${fromPaise(totalPaise).toFixed(2)}).`,
    };
  }
  return { valid: true, sumRupees: fromPaise(sumPaise), differenceRupees: 0, error: null };
}

export function computeInvoiceBalance(params: {
  invoiceGrandTotal: number;
  validAllocatedPayments: number[];
  creditAdjustments?: number;
}): {
  paidAmount: number;
  balanceDue: number;
  overpaidAmount: number;
  status: PaymentStatus;
} {
  const totalPaise = Math.max(0, toPaise(params.invoiceGrandTotal));
  const paidPaise = addPaise(...params.validAllocatedPayments.map((a) => Math.max(0, toPaise(a))));
  const creditPaise = Math.max(0, toPaise(params.creditAdjustments ?? 0));
  const rawBalancePaise = subPaise(subPaise(totalPaise, paidPaise), creditPaise);

  if (paidPaise === 0 && creditPaise === 0) {
    return {
      paidAmount: 0,
      balanceDue: fromPaise(totalPaise),
      overpaidAmount: 0,
      status: 'unpaid',
    };
  }
  if (rawBalancePaise > 0) {
    return {
      paidAmount: fromPaise(paidPaise),
      balanceDue: fromPaise(rawBalancePaise),
      overpaidAmount: 0,
      status: 'partially_paid',
    };
  }
  if (rawBalancePaise === 0) {
    return {
      paidAmount: fromPaise(paidPaise),
      balanceDue: 0,
      overpaidAmount: 0,
      status: 'paid',
    };
  }
  return {
    paidAmount: fromPaise(paidPaise),
    balanceDue: 0,
    overpaidAmount: fromPaise(Math.abs(rawBalancePaise)),
    status: 'overpaid',
  };
}

export interface ReceiptPaymentPartsSource {
  amountReceived: number;
  paymentMethod: PaymentMethod;
  splitPayments?: SplitPaymentPart[];
  transactionRef?: string;
}

/**
 * Normalize receipt payment components for reports/charts.
 * Legacy or partially populated receipts fall back to their single payment method.
 */
export function receiptPaymentParts(receipt: ReceiptPaymentPartsSource): SplitPaymentPart[] {
  if (receipt.splitPayments && receipt.splitPayments.length > 0) {
    return receipt.splitPayments;
  }
  const method: Exclude<PaymentMethod, 'split'> =
    receipt.paymentMethod === 'split' ? 'other' : receipt.paymentMethod;
  return [
    {
      method,
      amount: receipt.amountReceived,
      reference: receipt.transactionRef,
    },
  ];
}

export interface SettlementInvoiceLike {
  id: string;
  invoiceNumber: string;
  customerId: string;
  status: 'issued' | 'cancelled';
  balanceDue: number;
  /** YYYY-MM-DD; used to allocate partial payments oldest-first. */
  invoiceDate?: string;
}

export interface SettlementAllocation {
  invoiceId: string;
  invoiceNumber: string;
  allocatedAmount: number;
}

export interface SettlementPlan {
  allocations: SettlementAllocation[];
  /** Sum of allocated amounts across the returned allocations. */
  totalAmount: number;
  invoiceCount: number;
  /** Total open outstanding for the targeted invoice(s) before this settlement. */
  totalOutstanding: number;
  /** Outstanding that will remain after this settlement. */
  remainingOutstanding: number;
  /** True when every targeted invoice balance is fully cleared. */
  isFullSettlement: boolean;
}

/**
 * Build payment allocations for a customer's outstanding balance.
 *
 * - Omit `amount` (or pass `undefined`/`null`) to settle every targeted balance in full.
 * - Pass a positive `amount` to settle partially, allocating oldest invoice first
 *   (by `invoiceDate`, then original order). The amount cannot exceed the total
 *   outstanding of the targeted invoice(s).
 * - Omit `invoiceId` to target all open issued invoices for the customer; pass it to
 *   target one specific invoice.
 */
export function computeSettlementAllocations(
  invoices: SettlementInvoiceLike[],
  customerId: string,
  invoiceId?: string,
  amount?: number | null
):
  | SettlementPlan
  | { error: string } {
  const openInvoices = invoices.filter(
    (inv) =>
      inv.customerId === customerId &&
      inv.status === 'issued' &&
      toPaise(inv.balanceDue) > 0
  );

  let targets = openInvoices;
  if (invoiceId) {
    const target = openInvoices.find((inv) => inv.id === invoiceId);
    if (!target) {
      const anyInvoice = invoices.find((inv) => inv.id === invoiceId);
      return {
        error: anyInvoice
          ? `Invoice ${anyInvoice.invoiceNumber} has no outstanding balance.`
          : 'Invoice not found.',
      };
    }
    targets = [target];
  }

  if (targets.length === 0) {
    return { error: 'No outstanding balance to clear.' };
  }

  // Oldest invoice first; preserve original order when dates are missing/equal.
  const orderedTargets = targets
    .map((inv, idx) => ({ inv, idx }))
    .sort((a, b) => {
      const da = a.inv.invoiceDate ?? '';
      const db = b.inv.invoiceDate ?? '';
      if (da && db && da !== db) return da < db ? -1 : 1;
      if (da && !db) return -1;
      if (!da && db) return 1;
      return a.idx - b.idx;
    })
    .map((entry) => entry.inv);

  const totalOutstandingPaise = orderedTargets.reduce(
    (sum, inv) => addPaise(sum, toPaise(inv.balanceDue)),
    0
  );

  if (amount === undefined || amount === null) {
    const allocations: SettlementAllocation[] = orderedTargets.map((inv) => ({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      allocatedAmount: fromPaise(toPaise(inv.balanceDue)),
    }));
    return {
      allocations,
      totalAmount: fromPaise(totalOutstandingPaise),
      invoiceCount: allocations.length,
      totalOutstanding: fromPaise(totalOutstandingPaise),
      remainingOutstanding: 0,
      isFullSettlement: true,
    };
  }

  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return { error: 'Enter a valid payment amount.' };
  }
  const requestedPaise = toPaise(amount);
  if (requestedPaise <= 0) {
    return { error: 'Payment amount must be greater than zero.' };
  }
  if (requestedPaise > totalOutstandingPaise) {
    return {
      error: `Amount ₹${fromPaise(requestedPaise).toFixed(2)} exceeds total outstanding ₹${fromPaise(totalOutstandingPaise).toFixed(2)}.`,
    };
  }

  let remainingPaise = requestedPaise;
  const allocations: SettlementAllocation[] = [];
  for (const inv of orderedTargets) {
    if (remainingPaise <= 0) break;
    const balancePaise = toPaise(inv.balanceDue);
    const takePaise = Math.min(balancePaise, remainingPaise);
    if (takePaise <= 0) continue;
    allocations.push({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      allocatedAmount: fromPaise(takePaise),
    });
    remainingPaise = subPaise(remainingPaise, takePaise);
  }

  const allocatedPaise = subPaise(requestedPaise, remainingPaise);
  const remainingOutstandingPaise = subPaise(totalOutstandingPaise, allocatedPaise);
  return {
    allocations,
    totalAmount: fromPaise(allocatedPaise),
    invoiceCount: allocations.length,
    totalOutstanding: fromPaise(totalOutstandingPaise),
    remainingOutstanding: fromPaise(remainingOutstandingPaise),
    isFullSettlement: remainingOutstandingPaise === 0,
  };
}

export interface BalanceInvoiceLike {
  id: string;
  grandTotal: number;
  status: 'issued' | 'cancelled' | string;
}

export interface BalanceReceiptLike {
  status: 'valid' | 'cancelled' | string;
  allocations: { invoiceId: string; allocatedAmount: number }[];
}

/**
 * Recompute paid/balance/status fields for every invoice from the valid
 * receipts' allocations. Used after receipt creation/cancellation and after
 * backup merge/restore so stale invoice snapshots never survive a data merge.
 */
export function recomputeInvoiceBalances<T extends BalanceInvoiceLike>(
  invoices: T[],
  receipts: BalanceReceiptLike[]
): T[] {
  const validByInvoice = new Map<string, number[]>();
  for (const r of receipts) {
    if (r.status !== 'valid') continue;
    for (const alloc of r.allocations ?? []) {
      const list = validByInvoice.get(alloc.invoiceId) ?? [];
      list.push(alloc.allocatedAmount);
      validByInvoice.set(alloc.invoiceId, list);
    }
  }
  return invoices.map((inv) => {
    const payments = validByInvoice.get(inv.id) ?? [];
    const bal = computeInvoiceBalance({
      invoiceGrandTotal: inv.grandTotal,
      validAllocatedPayments: payments,
    });
    return {
      ...inv,
      paidAmount: bal.paidAmount,
      balanceDue: inv.status === 'cancelled' ? 0 : bal.balanceDue,
      overpaidAmount: inv.status === 'cancelled' ? 0 : bal.overpaidAmount,
      paymentStatus: (inv.status === 'cancelled' ? 'unpaid' : bal.status) as PaymentStatus,
    };
  });
}

export interface AdvanceReceiptLike {
  id: string;
  customerId: string;
  status: 'valid' | 'cancelled' | string;
  amountReceived: number;
  allocations: SettlementAllocation[];
  receiptDate?: string;
  createdAt?: string;
}

export interface AdvanceAllocationUpdate {
  receiptId: string;
  /** Complete resulting allocation list (existing + newly added, merged per invoice). */
  allocations: SettlementAllocation[];
  addedAmount: number;
}

export interface AdvanceAllocationPlan {
  updates: AdvanceAllocationUpdate[];
  totalAllocated: number;
  invoiceCount: number;
  /** Customer/target outstanding after applying available advances. */
  remainingOutstanding: number;
  /** Advance credit still unallocated after this plan. */
  advanceRemaining: number;
}

/** Total unallocated advance (on-account / overpayment) across a customer's valid receipts. */
export function computeCustomerAdvance(receipts: AdvanceReceiptLike[], customerId: string): number {
  let paise = 0;
  for (const r of receipts) {
    if (r.customerId !== customerId || r.status !== 'valid') continue;
    const allocated = addPaise(...(r.allocations ?? []).map((a) => toPaise(a.allocatedAmount)));
    paise += Math.max(0, subPaise(toPaise(r.amountReceived), allocated));
  }
  return fromPaise(paise);
}

/**
 * Plan how a customer's existing unallocated advance receipts can be adjusted
 * against open invoices, oldest invoice first and oldest advance receipt first.
 * Does not move new money — it only adds allocations to existing receipts.
 */
export function computeAdvanceAllocationPlan(
  receipts: AdvanceReceiptLike[],
  invoices: SettlementInvoiceLike[],
  customerId: string,
  invoiceId?: string
): AdvanceAllocationPlan | { error: string } {
  const openInvoices = invoices
    .filter(
      (inv) =>
        inv.customerId === customerId &&
        inv.status === 'issued' &&
        toPaise(inv.balanceDue) > 0 &&
        (!invoiceId || inv.id === invoiceId)
    )
    .map((inv, idx) => ({ inv, idx }))
    .sort((a, b) => {
      const da = a.inv.invoiceDate ?? '';
      const db = b.inv.invoiceDate ?? '';
      if (da && db && da !== db) return da < db ? -1 : 1;
      if (da && !db) return -1;
      if (!da && db) return 1;
      return a.idx - b.idx;
    })
    .map((e) => e.inv);

  if (openInvoices.length === 0) {
    return { error: 'No outstanding balance to adjust advance against.' };
  }

  // Remaining balance per target invoice in paise.
  const remainingByInvoice = new Map<string, number>(
    openInvoices.map((inv) => [inv.id, toPaise(inv.balanceDue)])
  );

  const advanceReceipts = receipts
    .filter((r) => r.customerId === customerId && r.status === 'valid')
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => {
      const da = a.r.receiptDate ?? a.r.createdAt ?? '';
      const db = b.r.receiptDate ?? b.r.createdAt ?? '';
      if (da && db && da !== db) return da < db ? -1 : 1;
      return a.idx - b.idx;
    })
    .map((e) => e.r);

  const updates: AdvanceAllocationUpdate[] = [];
  let totalAllocatedPaise = 0;
  const touchedInvoices = new Set<string>();

  for (const receipt of advanceReceipts) {
    const existingAllocatedPaise = addPaise(
      ...(receipt.allocations ?? []).map((a) => toPaise(a.allocatedAmount))
    );
    let availablePaise = Math.max(
      0,
      subPaise(toPaise(receipt.amountReceived), existingAllocatedPaise)
    );
    if (availablePaise <= 0) continue;

    // Work on a mutable copy, preserving allocations to other invoices.
    const nextAllocations: SettlementAllocation[] = (receipt.allocations ?? []).map((a) => ({
      ...a,
    }));
    let addedForReceiptPaise = 0;

    for (const inv of openInvoices) {
      if (availablePaise <= 0) break;
      const remainingPaise = remainingByInvoice.get(inv.id) ?? 0;
      if (remainingPaise <= 0) continue;
      const takePaise = Math.min(availablePaise, remainingPaise);
      if (takePaise <= 0) continue;

      const existing = nextAllocations.find((a) => a.invoiceId === inv.id);
      if (existing) {
        existing.allocatedAmount = fromPaise(addPaise(toPaise(existing.allocatedAmount), takePaise));
      } else {
        nextAllocations.push({
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          allocatedAmount: fromPaise(takePaise),
        });
      }
      remainingByInvoice.set(inv.id, remainingPaise - takePaise);
      availablePaise -= takePaise;
      addedForReceiptPaise += takePaise;
      totalAllocatedPaise += takePaise;
      touchedInvoices.add(inv.id);
    }

    if (addedForReceiptPaise > 0) {
      updates.push({
        receiptId: receipt.id,
        allocations: nextAllocations,
        addedAmount: fromPaise(addedForReceiptPaise),
      });
    }
  }

  if (totalAllocatedPaise <= 0) {
    return { error: 'This customer has no unallocated advance credit available.' };
  }

  const remainingOutstandingPaise = openInvoices.reduce(
    (sum, inv) => addPaise(sum, remainingByInvoice.get(inv.id) ?? 0),
    0
  );
  const totalAdvancePaise = advanceReceipts.reduce((sum, r) => {
    const allocated = addPaise(...(r.allocations ?? []).map((a) => toPaise(a.allocatedAmount)));
    return addPaise(sum, Math.max(0, subPaise(toPaise(r.amountReceived), allocated)));
  }, 0);

  return {
    updates,
    totalAllocated: fromPaise(totalAllocatedPaise),
    invoiceCount: touchedInvoices.size,
    remainingOutstanding: fromPaise(remainingOutstandingPaise),
    advanceRemaining: fromPaise(Math.max(0, subPaise(totalAdvancePaise, totalAllocatedPaise))),
  };
}

export function requireResponsibleAdmin(adminId: string | undefined | null): {
  valid: boolean;
  error: string | null;
} {
  if (!adminId || !adminId.trim()) {
    return {
      valid: false,
      error: 'Please manually select a Responsible Administrator (Admin 01–04) before generating a receipt.',
    };
  }
  return { valid: true, error: null };
}
