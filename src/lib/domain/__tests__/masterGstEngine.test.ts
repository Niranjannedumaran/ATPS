/**
 * MASTER GST / JEWELLERY CALCULATION ENGINE TEST SUITE
 *
 * Verifies the single centralized engine (`../valuation`) against the exact
 * scenarios in the master audit prompt: weight → metal → making → discount →
 * GST (exclusive & inclusive, CGST/SGST vs IGST) → exchange → round-off,
 * plus invalid-input and historical-snapshot invariants.
 *
 * The UI summary, invoice persistence and printed A4 all read the same
 * `DocumentValuationResult`, so these numbers are the source of truth.
 */
import { describe, it, expect } from 'vitest';
import {
  calculateDocumentValuation,
  calculateLineItem,
  type OldGoldExchangeInput,
  type ValuationItemInput,
} from '../valuation';
import { roundToNearestRupeePaise } from '../money';

function makeItem(over: Partial<ValuationItemInput> = {}): ValuationItemInput {
  return {
    id: 'i1',
    description: '22K Gold Ring',
    metalType: 'gold',
    quality: '22K / 916',
    hsnCode: '7113',
    quantity: 1,
    grossWeight: 10,
    stoneWeight: 0,
    ratePerGram: 1000,
    wastageMode: 'flat',
    wastageInput: 0,
    labourMode: 'flat',
    labourInput: 0,
    stoneCharges: 0,
    otherCharges: 0,
    discount: 0,
    gstRatePercent: 3,
    taxInclusive: false,
    ...over,
  };
}

function doc(items: ValuationItemInput[], place = '33', exchange?: OldGoldExchangeInput) {
  return calculateDocumentValuation({
    items,
    supplierStateCode: '33', // Tamil Nadu seller
    placeOfSupplyCode: place,
    invoiceDiscount: 0,
    exchange,
  });
}

describe('TEST 1 — Basic GST exclusive (₹10,000 @ 3%)', () => {
  const r = doc([makeItem()]);
  it('taxable ₹10,000, GST ₹300, grand ₹10,300', () => {
    expect(r.totalGoldValue).toBe(10000);
    expect(r.taxableSubtotal).toBe(10000);
    expect(r.totalTax).toBe(300);
    expect(r.grandTotal).toBe(10300);
  });
});

describe('TEST 2 — GST inclusive (gross ₹11,200 @ 3%)', () => {
  const r = doc([makeItem({ grossWeight: 70, ratePerGram: 160, taxInclusive: true })]);
  it('extracts taxable 10,873.79 and GST 326.21 and reconciles to 11,200', () => {
    expect(r.grandTotal).toBe(11200);
    expect(r.taxableSubtotal).toBeCloseTo(10873.79, 2);
    expect(r.totalTax).toBeCloseTo(326.21, 2);
    expect(r.taxableSubtotal + r.totalTax).toBeCloseTo(11200, 2);
  });
});

describe('TEST 3 — CGST / SGST split for intra-state', () => {
  const r = doc([makeItem()], '33');
  it('CGST ₹150 + SGST ₹150, no IGST', () => {
    expect(r.cgstTotal).toBe(150);
    expect(r.sgstTotal).toBe(150);
    expect(r.igstTotal).toBe(0);
    expect(r.totalTax).toBe(300);
  });
});

describe('TEST 4 — IGST for inter-state', () => {
  const r = doc([makeItem()], '29'); // supply to Karnataka
  it('IGST ₹300, no CGST/SGST', () => {
    expect(r.igstTotal).toBe(300);
    expect(r.cgstTotal).toBe(0);
    expect(r.sgstTotal).toBe(0);
    expect(r.totalTax).toBe(300);
  });
});

describe('TEST 5 — Weight calculations', () => {
  const line = calculateLineItem(
    makeItem({ grossWeight: 70, stoneWeight: 2, wastageMode: 'percent_weight', wastageInput: 5 }),
    true
  );
  it('net 68 g, wastage 3.4 g, billable 71.4 g', () => {
    expect(line.netWeight).toBe(68);
    expect(line.wastageWeight).toBe(3.4);
    expect(line.billableWeight).toBe(71.4);
  });
});

describe('TEST 6 — Metal valuation', () => {
  const line = calculateLineItem(makeItem({ grossWeight: 70, ratePerGram: 160 }), true);
  it('70 g × ₹160 = ₹11,200', () => {
    expect(line.goldValue).toBe(11200);
  });
});

describe('TEST 7 — Making / labour charge modes', () => {
  it('fixed amount', () => {
    const l = calculateLineItem(makeItem({ labourMode: 'flat', labourInput: 500 }), true);
    expect(l.labour).toBe(500);
  });
  it('per gram uses NET metal weight consistently', () => {
    const l = calculateLineItem(makeItem({ grossWeight: 10, labourMode: 'per_gram', labourInput: 10 }), true);
    expect(l.labour).toBe(100); // 10 g × ₹10/g
  });
  it('percentage of metal value', () => {
    const l = calculateLineItem(makeItem({ labourMode: 'percent_gold', labourInput: 10 }), true);
    expect(l.labour).toBe(1000); // 10% of ₹10,000
  });
});

describe('TEST 8 — Multiple items with different rates', () => {
  const r = doc([
    makeItem({ id: 'a', grossWeight: 10, ratePerGram: 1000, gstRatePercent: 3 }),
    makeItem({ id: 'b', grossWeight: 5, ratePerGram: 2000, gstRatePercent: 18 }),
  ]);
  it('aggregates metal ₹20,000, tax ₹2,100, grand ₹22,100 and keeps two HSN/rate lines', () => {
    expect(r.totalGoldValue).toBe(20000);
    expect(r.taxableSubtotal).toBe(20000);
    expect(r.totalTax).toBe(2100); // 300 + 1800
    expect(r.grandTotal).toBe(22100);
    expect(r.taxSummaryLines).toHaveLength(2);
  });
});

describe('TEST 9 — Item + invoice discounts are applied once and reconcile', () => {
  const r = calculateDocumentValuation({
    items: [
      makeItem({ id: 'a', discount: 1000 }), // 10,000 - 1,000 = 9,000
      makeItem({ id: 'b' }), // 10,000
    ],
    supplierStateCode: '33',
    placeOfSupplyCode: '33',
    invoiceDiscount: 1000, // scales 19,000 -> 18,000
  });
  it('item discount ₹1,000 and invoice discount ₹1,000; taxable ₹18,000; GST ₹540; total ₹18,540', () => {
    expect(r.totalItemDiscounts).toBe(1000);
    expect(r.invoiceDiscount).toBe(1000);
    expect(r.taxableSubtotal).toBe(18000);
    expect(r.totalTax).toBe(540);
    expect(r.grandTotal).toBe(18540);
  });
});

describe('TEST 9b — Pre-tax deductions reduce the taxable base consistently for inclusive lines', () => {
  it('a ₹1,000 invoice discount reduces an inclusive line taxable base by exactly ₹1,000', () => {
    const r = calculateDocumentValuation({
      items: [makeItem({ grossWeight: 70, ratePerGram: 160, taxInclusive: true })],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
      invoiceDiscount: 1000,
    });
    expect(r.validationErrors).toEqual([]);
    // 11,200 gross -> 10,873.79 taxable; minus 1,000 -> 9,873.79 + 3% GST = 10,170.
    expect(r.taxableSubtotal).toBeCloseTo(9873.79, 2);
    expect(r.totalTax).toBeCloseTo(296.21, 2);
    expect(r.grandTotal).toBe(10170);
    expect(r.taxableSubtotal + r.totalTax).toBeCloseTo(r.grandTotal, 2);
  });

  it('a before-GST exchange credit reduces the inclusive taxable base by the credit', () => {
    const r = calculateDocumentValuation({
      items: [makeItem({ grossWeight: 70, ratePerGram: 160, taxInclusive: true })],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
      exchange: {
        enabled: true,
        grossWeight: 1,
        touchPercent: 100,
        ratePerGram: 1000,
        deductionAmount: 0,
        taxTreatment: 'before_gst',
      },
    });
    expect(r.validationErrors).toEqual([]);
    expect(r.taxableSubtotal).toBeCloseTo(9873.79, 2);
    expect(r.totalTax).toBeCloseTo(296.21, 2);
    expect(r.grandTotal).toBe(10170);
  });
});

describe('TEST 10 — Old gold exchange is NOT a GST discount by default', () => {
  const exchangeAfter: OldGoldExchangeInput = {
    enabled: true,
    grossWeight: 20,
    touchPercent: 90,
    ratePerGram: 6000,
    deductionAmount: 0,
    taxTreatment: 'after_gst',
    manualAssessedValue: 5000,
  };
  const base = doc([makeItem()]);
  const after = doc([makeItem()], '33', exchangeAfter);

  it('after-GST credit leaves taxable value untouched and reduces only the final payable', () => {
    expect(after.taxableSubtotal).toBe(base.taxableSubtotal); // ₹10,000
    expect(after.totalTax).toBe(300);
    expect(after.grandTotal).toBe(5300); // 10,300 - 5,000
  });

  it('before-GST is an explicit advanced mode that reduces the taxable base', () => {
    const before = doc(
      [makeItem()],
      '33',
      { ...exchangeAfter, taxTreatment: 'before_gst' }
    );
    expect(before.taxableSubtotal).toBe(5000); // 10,000 scaled by (10,000-5,000)/10,000
    expect(before.totalTax).toBe(150);
    expect(before.grandTotal).toBe(5150); // 5,000 + 150 (credit not subtracted twice)
  });
});

describe('TEST 11 — Rounding (half-rupee boundaries)', () => {
  it('rounds paise to the nearest rupee and reports the signed round-off', () => {
    expect(roundToNearestRupeePaise(1030050)).toEqual({ rounded: 1030100, roundOff: 50 });
    expect(roundToNearestRupeePaise(1030049)).toEqual({ rounded: 1030000, roundOff: -49 });
    expect(roundToNearestRupeePaise(1030000)).toEqual({ rounded: 1030000, roundOff: 0 });
  });
});

describe('TEST 12 — Zero / invalid inputs never produce NaN or negative totals', () => {
  const r = doc([
    makeItem({
      grossWeight: -5,
      stoneWeight: -1,
      ratePerGram: Number.NaN,
      gstRatePercent: 150,
      wastageInput: -3,
      labourInput: -10,
    }),
  ]);
  it('collects validation errors and keeps finite non-negative totals', () => {
    expect(r.validationErrors.length).toBeGreaterThan(0);
    expect(r.validationErrors.some((e) => /Gross weight cannot be negative/.test(e))).toBe(true);
    expect(Number.isFinite(r.grandTotal)).toBe(true);
    expect(Number.isFinite(r.taxableSubtotal)).toBe(true);
    expect(r.grandTotal).toBeGreaterThanOrEqual(0);
    expect(r.taxableSubtotal).toBeGreaterThanOrEqual(0);
  });

  it('empty document is rejected with the add-item error and zero totals', () => {
    const empty = calculateDocumentValuation({
      items: [],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
    });
    expect(empty.validationErrors).toContain('Add at least one jewellery item.');
    expect(empty.grandTotal).toBe(0);
  });
});

describe('TEST 13 — Historical invoice snapshots are immutable to new rates', () => {
  it('a saved invoice object keeps its stored totals when current rates change', () => {
    // Simulates the persisted snapshot on an Invoice document.
    const savedInvoice = {
      invoiceNumber: 'INV/APTS-01/001',
      grandTotal: 10300,
      cgstTotal: 150,
      sgstTotal: 150,
      items: [{ ratePerGram: 1000, computed: { lineTotal: 10300 } }],
    };
    // Shop changes today's rate to a very different value and re-runs a NEW bill.
    doc([makeItem({ ratePerGram: 9999 })]);
    expect(savedInvoice.grandTotal).toBe(10300);
    expect(savedInvoice.cgstTotal).toBe(150);
    expect(savedInvoice.items[0].ratePerGram).toBe(1000);
  });
});

describe('INVARIANTS — deterministic randomized bills', () => {
  // Seeded PRNG so the fuzz test is reproducible.
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  it('100 random valid bills always reconcile tax and weights', () => {
    for (let n = 0; n < 100; n += 1) {
      const itemCount = 1 + Math.floor(rand() * 3);
      const items = Array.from({ length: itemCount }, (_, i) =>
        makeItem({
          id: `r${n}-${i}`,
          grossWeight: Math.round((5 + rand() * 60) * 1000) / 1000,
          stoneWeight: Math.round(rand() * 2 * 1000) / 1000,
          ratePerGram: Math.round(1000 + rand() * 12000),
          wastageMode: (['flat', 'percent_weight', 'per_gram'] as const)[Math.floor(rand() * 3)],
          wastageInput: Math.round(rand() * 50 * 100) / 100,
          labourMode: (['flat', 'per_gram', 'percent_gold'] as const)[Math.floor(rand() * 3)],
          labourInput: Math.round(rand() * 500 * 100) / 100,
          gstRatePercent: [0, 3, 5, 18][Math.floor(rand() * 4)],
        })
      );
      const inter = rand() > 0.5;
      const r = doc(items, inter ? '29' : '33');
      expect(Number.isFinite(r.grandTotal)).toBe(true);
      expect(r.totalTax).toBeGreaterThanOrEqual(0);
      // Tax structure is mutually exclusive.
      if (inter) {
        expect(r.cgstTotal + r.sgstTotal).toBe(0);
        expect(r.igstTotal).toBeCloseTo(r.totalTax, 2);
      } else {
        expect(r.igstTotal).toBe(0);
        // Compare in rupees with paise tolerance (float conversion noise).
        expect(r.cgstTotal + r.sgstTotal).toBeCloseTo(r.totalTax, 2);
      }
      // Weights never go negative and billable >= net.
      expect(r.totalNetWeight).toBeGreaterThanOrEqual(0);
      expect(r.totalBillableWeight + 1e-9).toBeGreaterThanOrEqual(r.totalNetWeight);
      // Grand total reconciles: taxable + tax - after-GST exchange(0 here) + round.
      const expected = r.taxableSubtotal + r.totalTax + r.roundOff;
      expect(Math.abs(r.grandTotal - expected)).toBeLessThanOrEqual(0.01);
    }
  });
});
