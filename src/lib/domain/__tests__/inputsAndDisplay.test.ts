import { describe, it, expect } from 'vitest';
import { parseNonNegative, parseNumberInput } from '@/lib/utils';
import { NIL, nilIfBlank, qtyDisplay, joinOrNil } from '../display';
import {
  STANDARD_HSN_SUGGESTIONS,
  filterSuggestions,
  uniqueOptionValues,
  type SuggestionOption,
} from '../suggestions';
import { calculateDocumentValuation, calculateLineItem } from '../valuation';
import { buildInvoicePdfDoc } from '../pdfInvoice';
import { createInitialEmptyDatabase } from '@/lib/db/defaults';
import type { Invoice, ShopSettings } from '@/types/models';

const baseItem = {
  id: 'line-1',
  description: '22K Gold Ring',
  metalType: 'gold' as const,
  quality: '22K / 916',
  hsnCode: '7113',
  quantity: 0,
  grossWeight: 5,
  stoneWeight: 0,
  ratePerGram: 6000,
  wastageMode: 'flat' as const,
  wastageInput: 0,
  labourMode: 'flat' as const,
  labourInput: 500,
  stoneCharges: 0,
  otherCharges: 0,
  discount: 0,
  gstRatePercent: 3,
  taxInclusive: false,
};

describe('Numeric input clearing', () => {
  it('parses blank, invalid and negative values to 0 instead of forcing a minimum', () => {
    expect(parseNonNegative('')).toBe(0);
    expect(parseNonNegative('   ')).toBe(0);
    expect(parseNonNegative('abc')).toBe(0);
    expect(parseNonNegative('-5')).toBe(0);
    expect(parseNonNegative('0')).toBe(0);
    expect(parseNonNegative('12.5')).toBe(12.5);
    expect(parseNonNegative('3')).toBe(3);
  });

  it('parseNumberInput clears blanks to 0 but preserves negative and invalid values', () => {
    expect(parseNumberInput('')).toBe(0);
    expect(parseNumberInput('   ')).toBe(0);
    expect(parseNumberInput('12.5')).toBe(12.5);
    expect(parseNumberInput('-5')).toBe(-5);
    expect(Number.isNaN(parseNumberInput('abc'))).toBe(true);
  });
});

describe('Empty document validation', () => {
  it('flags documents with no line items', () => {
    const doc = calculateDocumentValuation({
      items: [],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
    });
    expect(doc.validationErrors).toContain('Add at least one jewellery item.');
    expect(doc.grandTotal).toBe(0);
  });
});

describe('Nil display defaults', () => {
  it('returns Nil for empty values and preserves real text', () => {
    expect(NIL).toBe('Nil');
    expect(nilIfBlank('')).toBe('Nil');
    expect(nilIfBlank('   ')).toBe('Nil');
    expect(nilIfBlank(null)).toBe('Nil');
    expect(nilIfBlank(undefined)).toBe('Nil');
    expect(nilIfBlank(' ABC123 ')).toBe('ABC123');
  });

  it('prints quantity as Nil when omitted/zero and a number otherwise', () => {
    expect(qtyDisplay(0)).toBe('Nil');
    expect(qtyDisplay(-1)).toBe('Nil');
    expect(qtyDisplay(undefined)).toBe('Nil');
    expect(qtyDisplay(NaN)).toBe('Nil');
    expect(qtyDisplay(1)).toBe('1');
    expect(qtyDisplay(3)).toBe('3');
  });

  it('joins available address parts or returns Nil', () => {
    expect(joinOrNil(['', undefined, '  '])).toBe('Nil');
    expect(joinOrNil(['12 Temple St', 'Chennai', '', '600001'])).toBe(
      '12 Temple St, Chennai, 600001'
    );
  });
});

describe('Contextual suggestions', () => {
  const options: SuggestionOption[] = [
    { value: 'Gold Ring', hint: 'RING-001 · Gold · 22K' },
    { value: 'Gold Chain', hint: 'CHAIN-002 · Gold · 22K' },
    { value: 'Silver Anklet', hint: 'ANK-003 · Silver · 925' },
    { value: 'gold ring', hint: 'duplicate value' },
  ];

  it('filters by all terms and deduplicates values', () => {
    const results = filterSuggestions(options, 'gold 22k');
    expect(results.map((r) => r.value)).toEqual(['Gold Chain', 'Gold Ring']);
    expect(filterSuggestions(options, 'ring').map((r) => r.value)).toEqual(['Gold Ring']);
    expect(filterSuggestions(options, 'silver').map((r) => r.value)).toEqual(['Silver Anklet']);
  });

  it('ranks exact and prefix matches ahead of substring matches', () => {
    const ranked = filterSuggestions(
      [
        { value: 'Chain' },
        { value: 'Gold Chain' },
        { value: 'Chained Anklet' },
      ],
      'chain'
    );
    expect(ranked[0].value).toBe('Chain');
    expect(ranked[1].value).toBe('Chained Anklet');
    expect(ranked[2].value).toBe('Gold Chain');
  });

  it('returns all unique suggestions when query is blank and respects limit', () => {
    expect(filterSuggestions(options, '', 3)).toHaveLength(3);
    expect(STANDARD_HSN_SUGGESTIONS.some((h) => h.value === '7113')).toBe(true);
  });

  it('dedupes distinct option values case-insensitively', () => {
    expect(uniqueOptionValues(['7113', ' 7113 ', '', undefined, '711311'])).toEqual([
      '7113',
      '711311',
    ]);
  });
});

describe('Optional quantity (Nil) valuation behaviour', () => {
  it('accepts quantity 0 / blank as valid and does not affect pricing', () => {
    const withQtyOne = calculateLineItem({ ...baseItem, quantity: 1 }, true);
    const withQtyZero = calculateLineItem({ ...baseItem, quantity: 0 }, true);
    expect(withQtyZero.taxableValue).toBe(withQtyOne.taxableValue);
    expect(withQtyZero.lineTotal).toBe(withQtyOne.lineTotal);

    const doc = calculateDocumentValuation({
      items: [{ ...baseItem, quantity: 0 }],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
    });
    expect(doc.validationErrors).toEqual([]);
    expect(doc.grandTotal).toBe(withQtyZero.lineTotal);
  });

  it('still rejects negative quantity', () => {
    const doc = calculateDocumentValuation({
      items: [{ ...baseItem, quantity: -1 }],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
    });
    expect(doc.validationErrors.some((e) => e.includes('Quantity cannot be negative'))).toBe(true);
  });
});

describe('Invoice PDF generation', () => {
  it('builds a real binary PDF with Nil defaults for omitted fields', () => {
    const settings: ShopSettings = createInitialEmptyDatabase().settings;
    const invoice = {
      id: 'inv-1',
      invoiceNumber: 'INV/26-27/0001',
      invoiceDate: '2026-12-30',
      supplyType: 'intra_state',
      placeOfSupplyCode: '33',
      placeOfSupplyName: 'Tamil Nadu',
      customerId: 'cust-1',
      customerSnapshot: {
        customerCode: 'CUST-001',
        fullName: 'Test Customer',
        phone: '',
      },
      shopSnapshot: {
        shopName: 'APTS Jewellers',
        address: 'Chennai',
        phone: '',
        email: '',
        gstin: '',
        state: 'Tamil Nadu',
        stateCode: '33',
        bankName: '',
        accountName: '',
        accountNumber: '',
        ifscCode: '',
        branch: '',
        upiId: '',
      },
      items: [
        {
          ...baseItem,
          quantity: 0,
          huid: '',
          stoneWeight: 0,
          stoneCharges: 0,
          otherCharges: 0,
          useManualOverride: false,
          overrideAdjustment: 0,
          computed: calculateLineItem(baseItem, true),
        },
      ],
      taxSummaryLines: [],
      totalGrossWeight: 5,
      totalStoneWeight: 0,
      totalNetWeight: 5,
      totalGoldValue: 30000,
      totalWastage: 0,
      totalLabour: 500,
      totalStoneCharges: 0,
      totalOtherCharges: 0,
      totalItemDiscounts: 0,
      invoiceDiscount: 0,
      taxableSubtotal: 30500,
      cgstTotal: 457.5,
      sgstTotal: 457.5,
      igstTotal: 0,
      totalTax: 915,
      roundOff: 0,
      grandTotal: 31415,
      paidAmount: 0,
      balanceDue: 31415,
      overpaidAmount: 0,
      paymentStatus: 'unpaid',
      status: 'issued',
      createdBy: 'Admin 01',
      responsibleAdminName: 'Admin 01 — Owner',
      createdAt: '2026-12-30T00:00:00.000Z',
      updatedAt: '2026-12-30T00:00:00.000Z',
    } as unknown as Invoice;

    const doc = buildInvoicePdfDoc(invoice, settings);
    const output = doc.output() as string;
    const bytes = new Uint8Array(doc.output('arraybuffer') as ArrayBuffer);
    const header = String.fromCharCode(...bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(1000);
    expect(output).toContain('Nil');
    // Printed item detail lines must not show empty HUID/Qty placeholders or raw
    // wastage/labour mode values on the customer invoice.
    expect(output).not.toContain('HUID:Nil');
    expect(output).not.toContain('Qty:Nil');
    expect(output).not.toContain('Wast:');
  });
});
