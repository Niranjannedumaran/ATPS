import { describe, it, expect } from 'vitest';
import {
  computeSettlementAllocations,
  receiptPaymentParts,
  validateSplitPayments,
} from '../payments';

const invoices = [
  {
    id: 'inv-1',
    invoiceNumber: 'INV/A/001',
    customerId: 'c1',
    status: 'issued' as const,
    balanceDue: 1200.5,
  },
  {
    id: 'inv-2',
    invoiceNumber: 'INV/A/002',
    customerId: 'c1',
    status: 'issued' as const,
    balanceDue: 499.5,
  },
  {
    id: 'inv-paid',
    invoiceNumber: 'INV/A/003',
    customerId: 'c1',
    status: 'issued' as const,
    balanceDue: 0,
  },
  {
    id: 'inv-cancel',
    invoiceNumber: 'INV/A/004',
    customerId: 'c1',
    status: 'cancelled' as const,
    balanceDue: 900,
  },
  {
    id: 'inv-other',
    invoiceNumber: 'INV/B/001',
    customerId: 'c2',
    status: 'issued' as const,
    balanceDue: 500,
  },
];

describe('Clear outstanding settlement allocations', () => {
  it('allocates every open issued invoice for a customer and sums in paise', () => {
    const result = computeSettlementAllocations(invoices, 'c1');
    expect('error' in result).toBe(false);
    if ('error' in result) return;
    expect(result.invoiceCount).toBe(2);
    expect(result.totalAmount).toBe(1700);
    expect(result.allocations).toEqual([
      { invoiceId: 'inv-1', invoiceNumber: 'INV/A/001', allocatedAmount: 1200.5 },
      { invoiceId: 'inv-2', invoiceNumber: 'INV/A/002', allocatedAmount: 499.5 },
    ]);
  });

  it('can settle a single invoice without touching other open invoices', () => {
    const result = computeSettlementAllocations(invoices, 'c1', 'inv-2');
    expect('error' in result).toBe(false);
    if ('error' in result) return;
    expect(result.invoiceCount).toBe(1);
    expect(result.totalAmount).toBe(499.5);
    expect(result.allocations[0].invoiceId).toBe('inv-2');
  });

  it('rejects settling a paid, cancelled, foreign, or unknown invoice', () => {
    for (const id of ['inv-paid', 'inv-cancel', 'inv-other', 'missing']) {
      const result = computeSettlementAllocations(invoices, 'c1', id);
      expect('error' in result).toBe(true);
    }
  });

  it('reports when a customer has no outstanding balance', () => {
    const result = computeSettlementAllocations(invoices, 'c2');
    expect('error' in result).toBe(false);
    if ('error' in result) return;
    expect(result.totalAmount).toBe(500);
    expect(computeSettlementAllocations([], 'c1')).toEqual({
      error: 'No outstanding balance to clear.',
    });
  });
});

describe('Receipt payment parts fallback', () => {
  it('uses splitPayments when present, otherwise falls back to the primary method', () => {
    expect(
      receiptPaymentParts({
        amountReceived: 100,
        paymentMethod: 'split',
        splitPayments: [
          { method: 'cash', amount: 40 },
          { method: 'upi', amount: 60 },
        ],
      })
    ).toHaveLength(2);

    expect(
      receiptPaymentParts({ amountReceived: 100, paymentMethod: 'upi', transactionRef: 'UTR1' })
    ).toEqual([{ method: 'upi', amount: 100, reference: 'UTR1' }]);

    expect(receiptPaymentParts({ amountReceived: 75, paymentMethod: 'split' })).toEqual([
      { method: 'other', amount: 75, reference: undefined },
    ]);
  });

  it('split validation rejects negative and mismatched components', () => {
    expect(
      validateSplitPayments(90, [
        { method: 'cash', amount: -10 },
        { method: 'upi', amount: 100 },
      ]).valid
    ).toBe(false);
    expect(
      validateSplitPayments(90, [
        { method: 'cash', amount: 50 },
        { method: 'upi', amount: 50 },
      ]).valid
    ).toBe(false);
    expect(
      validateSplitPayments(100, [
        { method: 'cash', amount: 40 },
        { method: 'upi', amount: 60 },
      ]).valid
    ).toBe(true);
  });
});
