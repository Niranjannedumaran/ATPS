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
}

export interface SettlementAllocation {
  invoiceId: string;
  invoiceNumber: string;
  allocatedAmount: number;
}

/**
 * Build full-payment allocations for clearing a customer's outstanding balance
 * (all open issued invoices, or one specific invoice).
 */
export function computeSettlementAllocations(
  invoices: SettlementInvoiceLike[],
  customerId: string,
  invoiceId?: string
):
  | { allocations: SettlementAllocation[]; totalAmount: number; invoiceCount: number }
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

  const allocations: SettlementAllocation[] = targets.map((inv) => ({
    invoiceId: inv.id,
    invoiceNumber: inv.invoiceNumber,
    allocatedAmount: fromPaise(toPaise(inv.balanceDue)),
  }));
  const totalPaise = addPaise(...allocations.map((a) => toPaise(a.allocatedAmount)));
  return {
    allocations,
    totalAmount: fromPaise(totalPaise),
    invoiceCount: allocations.length,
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
