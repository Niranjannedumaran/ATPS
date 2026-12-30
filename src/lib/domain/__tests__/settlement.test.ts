import { describe, it, expect } from 'vitest';
import {
  computeAdvanceAllocationPlan,
  computeCustomerAdvance,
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

  it('full settlement reports zero remaining and full-settlement flag', () => {
    const result = computeSettlementAllocations(invoices, 'c1');
    if ('error' in result) throw new Error(result.error);
    expect(result.totalOutstanding).toBe(1700);
    expect(result.remainingOutstanding).toBe(0);
    expect(result.isFullSettlement).toBe(true);
  });

  it('allocates a partial payment oldest-first and leaves the remainder outstanding', () => {
    const dated = [
      { ...invoices[1], invoiceDate: '2026-02-10' },
      { ...invoices[0], invoiceDate: '2026-01-05' },
    ];
    const result = computeSettlementAllocations(dated, 'c1', undefined, 1500);
    if ('error' in result) throw new Error(result.error);
    expect(result.allocations).toEqual([
      { invoiceId: 'inv-1', invoiceNumber: 'INV/A/001', allocatedAmount: 1200.5 },
      { invoiceId: 'inv-2', invoiceNumber: 'INV/A/002', allocatedAmount: 299.5 },
    ]);
    expect(result.totalAmount).toBe(1500);
    expect(result.invoiceCount).toBe(2);
    expect(result.remainingOutstanding).toBe(200);
    expect(result.isFullSettlement).toBe(false);
  });

  it('allocates a partial payment against a single invoice', () => {
    const result = computeSettlementAllocations(invoices, 'c1', 'inv-2', 200);
    if ('error' in result) throw new Error(result.error);
    expect(result.allocations).toEqual([
      { invoiceId: 'inv-2', invoiceNumber: 'INV/A/002', allocatedAmount: 200 },
    ]);
    expect(result.totalOutstanding).toBe(499.5);
    expect(result.remainingOutstanding).toBe(299.5);
    expect(result.isFullSettlement).toBe(false);
  });

  it('full amount passed explicitly is treated as a full settlement', () => {
    const result = computeSettlementAllocations(invoices, 'c1', undefined, 1700);
    if ('error' in result) throw new Error(result.error);
    expect(result.totalAmount).toBe(1700);
    expect(result.invoiceCount).toBe(2);
    expect(result.remainingOutstanding).toBe(0);
    expect(result.isFullSettlement).toBe(true);
  });

  it('rejects partial amounts that are zero, negative, invalid or above outstanding', () => {
    for (const amount of [0, -100, Number.NaN, Number.POSITIVE_INFINITY, 1700.01]) {
      const result = computeSettlementAllocations(invoices, 'c1', undefined, amount);
      expect('error' in result).toBe(true);
    }
    const singleExceed = computeSettlementAllocations(invoices, 'c1', 'inv-2', 500);
    expect('error' in singleExceed).toBe(true);
  });

  it('treats an explicit null/undefined amount as full settlement', () => {
    for (const amount of [undefined, null]) {
      const result = computeSettlementAllocations(invoices, 'c1', undefined, amount);
      if ('error' in result) throw new Error(result.error);
      expect(result.totalAmount).toBe(1700);
      expect(result.isFullSettlement).toBe(true);
    }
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

describe('Advance / on-account credit adjustment', () => {
  const advanceReceipts = [
    {
      id: 'r1',
      customerId: 'c1',
      status: 'valid' as const,
      amountReceived: 1000,
      allocations: [],
      receiptDate: '2026-01-10',
    },
    {
      id: 'r2',
      customerId: 'c1',
      status: 'valid' as const,
      amountReceived: 500,
      allocations: [{ invoiceId: 'inv-1', invoiceNumber: 'INV/A/001', allocatedAmount: 200 }],
      receiptDate: '2026-02-01',
    },
    {
      id: 'r3',
      customerId: 'c1',
      status: 'cancelled' as const,
      amountReceived: 999,
      allocations: [],
    },
  ];

  it('computes unallocated advance excluding cancelled and allocated amounts', () => {
    // r1: 1000 free; r2: 500 - 200 = 300 free; r3 cancelled.
    expect(computeCustomerAdvance(advanceReceipts, 'c1')).toBe(1300);
    expect(computeCustomerAdvance(advanceReceipts, 'nobody')).toBe(0);
  });

  it('allocates advances oldest receipt and oldest invoice first, merging allocations', () => {
    const plan = computeAdvanceAllocationPlan(advanceReceipts, invoices, 'c1');
    if ('error' in plan) throw new Error(plan.error);
    expect(plan.totalAllocated).toBe(1300);
    expect(plan.invoiceCount).toBe(2);
    expect(plan.remainingOutstanding).toBe(400);
    expect(plan.advanceRemaining).toBe(0);

    const r1 = plan.updates.find((u) => u.receiptId === 'r1');
    const r2 = plan.updates.find((u) => u.receiptId === 'r2');
    expect(r1?.allocations).toEqual([
      { invoiceId: 'inv-1', invoiceNumber: 'INV/A/001', allocatedAmount: 1000 },
    ]);
    // Existing 200 allocation to inv-1 is merged with the new 200.5.
    expect(r2?.allocations).toEqual([
      { invoiceId: 'inv-1', invoiceNumber: 'INV/A/001', allocatedAmount: 400.5 },
      { invoiceId: 'inv-2', invoiceNumber: 'INV/A/002', allocatedAmount: 99.5 },
    ]);
  });

  it('can target a single invoice and leaves remaining advance unallocated', () => {
    const plan = computeAdvanceAllocationPlan(advanceReceipts, invoices, 'c1', 'inv-2');
    if ('error' in plan) throw new Error(plan.error);
    expect(plan.totalAllocated).toBe(499.5);
    expect(plan.remainingOutstanding).toBe(0);
    expect(plan.advanceRemaining).toBe(800.5);
  });

  it('errors when there is no outstanding or no advance credit', () => {
    expect('error' in computeAdvanceAllocationPlan(advanceReceipts, invoices, 'c2')).toBe(true);
    const fullyUsed = [
      {
        id: 'r9',
        customerId: 'c1',
        status: 'valid' as const,
        amountReceived: 100,
        allocations: [{ invoiceId: 'inv-2', invoiceNumber: 'X', allocatedAmount: 100 }],
      },
    ];
    expect('error' in computeAdvanceAllocationPlan(fullyUsed, invoices, 'c1')).toBe(true);
  });
});
