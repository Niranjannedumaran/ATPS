import { describe, expect, it } from 'vitest';
import { createInitialEmptyDatabase } from '../../db/defaults';
import { normalizeDatabaseState } from '../../db/storage';
import {
  assignMissingItemRefs,
  buildCustomerDocumentNumber,
  EMPTY_CUSTOMER_SEQUENCES,
  formatCustomerDocumentNumber,
  nextCustomerDocumentNumber,
  resolveCustomerSequence,
  withCustomerSequence,
} from '../numbering';
import type { Customer, DatabaseState, Invoice } from '../../../types/models';

function makeCustomer(id: string, code: string): Customer {
  const ts = '2026-04-01T00:00:00.000Z';
  return {
    id,
    customerCode: code,
    fullName: `Customer ${id}`,
    phone: `90000000${id}`,
    category: 'Regular',
    archived: false,
    createdBy: 'Tester',
    createdAt: ts,
    updatedAt: ts,
    itemSequence: 0,
    documentSequences: { ...EMPTY_CUSTOMER_SEQUENCES },
  };
}

function makeState(customers: Customer[]): DatabaseState {
  const base = createInitialEmptyDatabase();
  return { ...base, customers };
}

function minimalInvoice(
  id: string,
  customer: Customer,
  invoiceNumber: string,
  orderRef?: string
): Invoice {
  return {
    id,
    invoiceNumber,
    invoiceDate: '2026-04-01',
    supplyType: 'intra_state',
    placeOfSupplyCode: '33',
    placeOfSupplyName: 'Tamil Nadu',
    customerId: customer.id,
    customerSnapshot: {
      customerCode: customer.customerCode,
      fullName: customer.fullName,
      phone: customer.phone,
    },
    sameAsBilling: true,
    orderRef,
    items: [],
    taxSummaryLines: [],
    totalGrossWeight: 0,
    totalStoneWeight: 0,
    totalNetWeight: 0,
    totalWastageWeight: 0,
    totalBillableWeight: 0,
    totalGoldValue: 0,
    totalWastage: 0,
    totalLabour: 0,
    totalStoneCharges: 0,
    totalOtherCharges: 0,
    totalItemDiscounts: 0,
    invoiceDiscount: 0,
    taxableSubtotal: 0,
    cgstTotal: 0,
    sgstTotal: 0,
    igstTotal: 0,
    totalTax: 0,
    roundOff: 0,
    grandTotal: 0,
    paidAmount: 0,
    balanceDue: 0,
    overpaidAmount: 0,
    paymentStatus: 'unpaid',
    status: 'issued',
    createdBy: 'Tester',
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-04-01T00:00:00.000Z',
  } as unknown as Invoice;
}

describe('per-customer document numbering', () => {
  it('formats unique numbers per customer and respects the 16-character GST cap', () => {
    expect(formatCustomerDocumentNumber('INV', 'APTS-01', 1)).toBe('INV/APTS-01/001');
    expect(formatCustomerDocumentNumber('INV', 'APTS-02', 1)).toBe('INV/APTS-02/001');
    expect(formatCustomerDocumentNumber('ORD', 'APTS-01', 12)).toBe('ORD/APTS-01/012');

    for (const seq of [1, 999, 12345]) {
      const long = formatCustomerDocumentNumber('INV', 'VERY-LONG-CUSTOMER-CODE', seq);
      expect(long.length).toBeLessThanOrEqual(16);
      expect(long).toContain(String(seq));
    }
  });

  it('sequences each customer independently', () => {
    const c1 = makeCustomer('1', 'APTS-01');
    const c2 = makeCustomer('2', 'APTS-02');
    let state = makeState([c1, c2]);

    const first = buildCustomerDocumentNumber(state, c1, 'invoice', 1);
    expect(first.number).toBe('INV/APTS-01/001');
    state = {
      ...state,
      customers: state.customers.map((c) =>
        c.id === c1.id ? withCustomerSequence(c, 'invoice', first.sequence) : c
      ),
    };

    expect(nextCustomerDocumentNumber(state, c1.id, 'invoice')?.number).toBe('INV/APTS-01/002');
    expect(nextCustomerDocumentNumber(state, c2.id, 'invoice')?.number).toBe('INV/APTS-02/001');

    const order2 = nextCustomerDocumentNumber(state, c2.id, 'order');
    expect(order2?.number).toBe('ORD/APTS-02/001');
    expect(order2?.sequence).toBe(1);
  });

  it('continues from existing per-customer documents and ignores legacy global numbering', () => {
    const c1 = makeCustomer('1', 'APTS-01');
    const c2 = makeCustomer('2', 'APTS-02');
    const state: DatabaseState = {
      ...makeState([c1, c2]),
      invoices: [
        minimalInvoice('inv-1', c1, 'INV/APTS-01/007', 'ORD/APTS-01/004'),
        minimalInvoice('inv-2', c2, 'INV/26-27/0009', 'ORD/26-27/0009'),
      ],
    };

    expect(resolveCustomerSequence(state, c1, 'invoice')).toBe(7);
    expect(resolveCustomerSequence(state, c1, 'order')).toBe(4);
    expect(nextCustomerDocumentNumber(state, c1.id, 'invoice')?.number).toBe('INV/APTS-01/008');
    expect(nextCustomerDocumentNumber(state, c1.id, 'order')?.number).toBe('ORD/APTS-01/005');
    expect(nextCustomerDocumentNumber(state, c2.id, 'invoice')?.number).toBe('INV/APTS-02/001');
  });

  it('avoids collisions with already-used order references', () => {
    const c1 = makeCustomer('1', 'APTS-01');
    const state: DatabaseState = {
      ...makeState([c1]),
      invoices: [minimalInvoice('inv-1', c1, 'INV/APTS-01/001', 'ORD/APTS-01/001')],
    };
    expect(nextCustomerDocumentNumber(state, c1.id, 'order')?.number).toBe('ORD/APTS-01/002');
  });

  it('assigns unique per-customer item refs and preserves existing refs', () => {
    const c1 = makeCustomer('1', 'APTS-01');
    const c2 = makeCustomer('2', 'APTS-02');
    const state = makeState([c1, c2]);

    const first = assignMissingItemRefs<{ description: string; customerItemRef?: string }>(
      state,
      c1,
      [
        { description: 'Ring' },
        { description: 'Chain', customerItemRef: 'APTS-01-005' },
        { description: 'Bangle' },
      ]
    );
    expect(first.items.map((it) => it.customerItemRef)).toEqual([
      'APTS-01-006',
      'APTS-01-005',
      'APTS-01-007',
    ]);
    expect(first.customer.documentSequences?.item).toBe(7);
    expect(first.customer.itemSequence).toBe(7);

    const second = assignMissingItemRefs<{ description: string; customerItemRef?: string }>(
      state,
      c2,
      [{ description: 'Necklace' }]
    );
    expect(second.items[0].customerItemRef).toBe('APTS-02-001');
  });

  it('reconciles counters from stored documents during normalization', () => {
    const c1 = makeCustomer('1', 'APTS-01');
    const state: DatabaseState = {
      ...makeState([c1]),
      invoices: [
        minimalInvoice('inv-1', c1, 'INV/APTS-01/010', 'ORD/APTS-01/003'),
        minimalInvoice('inv-2', c1, 'INV/APTS-01/011', 'ORD/APTS-01/004'),
      ],
    };
    const normalized = normalizeDatabaseState(state);
    expect(normalized.customers[0].documentSequences?.invoice).toBe(11);
    expect(normalized.customers[0].documentSequences?.order).toBe(4);
    expect(normalized.customers[0].documentSequences?.estimate).toBe(0);
  });
});

describe('GST 16-char number safety with long prefixes', () => {
  it('never truncates the sequence and keeps consecutive numbers unique', () => {
    const a = formatCustomerDocumentNumber('TAXINVOICE', 'APTS-01', 1000);
    const b = formatCustomerDocumentNumber('TAXINVOICE', 'APTS-01', 1001);
    expect(a.length).toBeLessThanOrEqual(16);
    expect(b.length).toBeLessThanOrEqual(16);
    expect(a).not.toBe(b);
    // Full sequence digits survive.
    expect(a.endsWith('1000')).toBe(true);
    expect(b.endsWith('1001')).toBe(true);
  });

  it('keeps normal numbers readable and within 16 chars', () => {
    const normal = formatCustomerDocumentNumber('INV', 'APTS-01', 1);
    expect(normal).toBe('INV/APTS-01/001');
    expect(normal.length).toBeLessThanOrEqual(16);
  });
});
