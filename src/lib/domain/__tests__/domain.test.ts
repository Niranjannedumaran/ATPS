import { describe, it, expect } from 'vitest';
import { addPaise, fromPaise, toPaise, roundToNearestRupeePaise } from '../money';
import { amountToIndianWords } from '../numberToWords';
import { calculateDocumentValuation, calculateExchangeValue, calculateLineItem } from '../valuation';
import { checkPanThreshold, isValidGSTIN, isValidPAN } from '../gst';
import { computeInvoiceBalance, requireResponsibleAdmin, validateSplitPayments } from '../payments';

describe('Money arithmetic (paise-safe)', () => {
  it('avoids floating point drift on 0.1 + 0.2', () => {
    const sum = fromPaise(addPaise(toPaise(0.1), toPaise(0.2)));
    expect(sum).toBe(0.3);
  });

  it('rounds to nearest rupee correctly', () => {
    expect(roundToNearestRupeePaise(toPaise(100.4))).toEqual({
      rounded: toPaise(100),
      roundOff: toPaise(-0.4),
    });
    expect(roundToNearestRupeePaise(toPaise(100.6))).toEqual({
      rounded: toPaise(101),
      roundOff: toPaise(0.4),
    });
  });
});

describe('Indian Number to Words', () => {
  it('converts reference example accurately', () => {
    expect(amountToIndianWords(133000)).toBe('Rupees One Lakh Thirty Three Thousand Only');
  });

  it('handles zero, crores, paise, and negative values', () => {
    expect(amountToIndianWords(0)).toBe('Rupees Zero Only');
    expect(amountToIndianWords(10500250.5)).toBe(
      'Rupees One Crore Five Lakh Two Hundred Fifty and Fifty Paise Only'
    );
    expect(amountToIndianWords(-500)).toBe('Minus Rupees Five Hundred Only');
  });
});

describe('Jewellery Valuation Engine', () => {
  it('matches prompt reference example: 10g @ ₹12,000 + ₹8,000 wastage + ₹3,000 labour + ₹2,000 stone = ₹1,33,000', () => {
    const item = calculateLineItem(
      {
        id: '1',
        description: '22K Gold Necklace',
        metalType: 'gold',
        quality: '22K / 916',
        hsnCode: '7113',
        quantity: 1,
        grossWeight: 10,
        stoneWeight: 0,
        ratePerGram: 12000,
        wastageMode: 'flat',
        wastageInput: 8000,
        labourMode: 'flat',
        labourInput: 3000,
        stoneCharges: 2000,
        otherCharges: 0,
        discount: 0,
        gstRatePercent: 3,
        taxInclusive: false,
      },
      true
    );

    expect(item.netWeight).toBe(10);
    expect(item.goldValue).toBe(120000);
    expect(item.wastage).toBe(8000);
    expect(item.labour).toBe(3000);
    expect(item.stoneCharges).toBe(2000);
    expect(item.taxableValue).toBe(133000);
    expect(item.cgst).toBe(1995);
    expect(item.sgst).toBe(1995);
    expect(item.igst).toBe(0);
    expect(item.lineTotal).toBe(136990);
  });

  it('rejects stone weight exceeding gross weight', () => {
    const item = calculateLineItem(
      {
        id: '1',
        description: 'Ring',
        metalType: 'gold',
        quality: '22K / 916',
        hsnCode: '7113',
        quantity: 1,
        grossWeight: 5,
        stoneWeight: 6,
        ratePerGram: 9000,
        wastageMode: 'flat',
        wastageInput: 0,
        labourMode: 'flat',
        labourInput: 0,
        stoneCharges: 0,
        otherCharges: 0,
        discount: 0,
        gstRatePercent: 3,
        taxInclusive: false,
      },
      true
    );
    expect(item.weightError).toBe('Stone weight cannot exceed gross weight.');
    expect(item.netWeight).toBe(0);
  });

  it('supports percentage wastage and per-gram labour', () => {
    const item = calculateLineItem(
      {
        id: '2',
        description: 'Chain',
        metalType: 'gold',
        quality: '22K / 916',
        hsnCode: '7113',
        quantity: 1,
        grossWeight: 12,
        stoneWeight: 2,
        ratePerGram: 10000,
        wastageMode: 'percent_gold',
        wastageInput: 10,
        labourMode: 'per_gram',
        labourInput: 300,
        stoneCharges: 0,
        otherCharges: 500,
        discount: 500,
        gstRatePercent: 3,
        taxInclusive: false,
      },
      false // Inter-state -> IGST
    );
    expect(item.netWeight).toBe(10);
    expect(item.goldValue).toBe(100000);
    expect(item.wastage).toBe(10000);
    expect(item.labour).toBe(3000);
    expect(item.taxableValue).toBe(113000);
    expect(item.igst).toBe(3390);
    expect(item.cgst).toBe(0);
    expect(item.sgst).toBe(0);
  });

  it('supports per-gram wastage (₹/gram × net weight)', () => {
    const item = calculateLineItem(
      {
        id: '5',
        description: 'Gold Chain',
        metalType: 'gold',
        quality: '22K / 916',
        hsnCode: '7113',
        quantity: 1,
        grossWeight: 10,
        stoneWeight: 0,
        ratePerGram: 10000,
        wastageMode: 'per_gram',
        wastageInput: 500, // ₹500/gram × 10g = ₹5000
        labourMode: 'flat',
        labourInput: 0,
        stoneCharges: 0,
        otherCharges: 0,
        discount: 0,
        gstRatePercent: 3,
        taxInclusive: false,
      },
      true
    );
    expect(item.netWeight).toBe(10);
    expect(item.goldValue).toBe(100000);
    expect(item.wastage).toBe(5000);
    expect(item.taxableValue).toBe(105000);
    expect(item.cgst).toBe(1575);
    expect(item.sgst).toBe(1575);
    expect(item.lineTotal).toBe(108150);
  });

  it('does not re-apply purity % to a quality-specific rate (avoids 22K underbilling)', () => {
    // A 22K rate entered/saved (e.g., 22K / 916 Gold saved rate) is already the 22K price.
    // Multiplying it again by 91.6% would underbill by ~8.4% — purityPercent stays descriptive only.
    const item = calculateLineItem(
      {
        id: '6',
        description: '22K Gold Chain',
        metalType: 'gold',
        quality: '22K / 916',
        purityPercent: 91.6,
        hsnCode: '7113',
        quantity: 1,
        grossWeight: 10,
        stoneWeight: 0,
        ratePerGram: 10000,
        wastageMode: 'flat',
        wastageInput: 0,
        labourMode: 'flat',
        labourInput: 0,
        stoneCharges: 0,
        otherCharges: 0,
        discount: 0,
        gstRatePercent: 3,
        taxInclusive: false,
      },
      true
    );
    expect(item.netWeight).toBe(10);
    expect(item.goldValue).toBe(100000); // 10g × ₹10,000/g (22K rate) — no second purity discount
    expect(item.wastage).toBe(0);
    expect(item.taxableValue).toBe(100000);
    expect(item.cgst).toBe(1500);
    expect(item.sgst).toBe(1500);
    expect(item.lineTotal).toBe(103000);
  });

  it('adds wastage weight to net weight (weight_grams mode) for billable metal weight', () => {
    const item = calculateLineItem(
      {
        id: '7',
        description: 'Gold Chain with 2g wastage',
        metalType: 'gold',
        quality: '22K / 916',
        hsnCode: '7113',
        quantity: 1,
        grossWeight: 10,
        stoneWeight: 0,
        ratePerGram: 10000,
        wastageMode: 'weight_grams',
        wastageInput: 2, // 2g wastage weight added to 10g net weight
        labourMode: 'flat',
        labourInput: 0,
        stoneCharges: 0,
        otherCharges: 0,
        discount: 0,
        gstRatePercent: 3,
        taxInclusive: false,
      },
      true
    );
    expect(item.netWeight).toBe(10);
    expect(item.wastageWeight).toBe(2);
    expect(item.billableWeight).toBe(12);
    expect(item.goldValue).toBe(100000);
    expect(item.wastage).toBe(20000); // 2g × ₹10,000/g
    expect(item.taxableValue).toBe(120000); // (10 + 2)g × ₹10,000/g
    expect(item.cgst).toBe(1800);
    expect(item.sgst).toBe(1800);
    expect(item.lineTotal).toBe(123600);
  });

  it('adds weight-percentage wastage to billable weight at the metal rate', () => {
    const item = calculateLineItem(
      {
        id: '8',
        description: 'Bangle with 10% weight wastage',
        metalType: 'gold',
        quality: '22K / 916',
        hsnCode: '7113',
        quantity: 1,
        grossWeight: 10,
        stoneWeight: 0,
        ratePerGram: 10000,
        wastageMode: 'percent_weight',
        wastageInput: 10,
        labourMode: 'flat',
        labourInput: 0,
        stoneCharges: 0,
        otherCharges: 0,
        discount: 0,
        gstRatePercent: 3,
        taxInclusive: false,
      },
      true
    );
    expect(item.netWeight).toBe(10);
    expect(item.wastageWeight).toBe(1);
    expect(item.billableWeight).toBe(11);
    expect(item.wastage).toBe(10000);
    expect(item.taxableValue).toBe(110000);
  });

  it('preserves original breakdown when using manual combined override', () => {
    const item = calculateLineItem(
      {
        id: '3',
        description: 'Bangle',
        metalType: 'gold',
        quality: '22K / 916',
        hsnCode: '7113',
        quantity: 1,
        grossWeight: 10,
        stoneWeight: 0,
        ratePerGram: 10000,
        wastageMode: 'flat',
        wastageInput: 5000,
        labourMode: 'flat',
        labourInput: 2000,
        stoneCharges: 0,
        otherCharges: 0,
        discount: 0,
        gstRatePercent: 3,
        taxInclusive: false,
        useManualOverride: true,
        manualCombinedOverride: 105000,
      },
      true
    );
    expect(item.goldValue).toBe(100000);
    expect(item.wastage).toBe(5000);
    expect(item.labour).toBe(2000);
    expect(item.overrideAdjustment).toBe(-2000);
    expect(item.taxableValue).toBe(105000);
  });

  it('handles tax-inclusive pricing accurately', () => {
    const item = calculateLineItem(
      {
        id: '4',
        description: 'Coin',
        metalType: 'gold',
        quality: '24K',
        hsnCode: '7118',
        quantity: 1,
        grossWeight: 10,
        stoneWeight: 0,
        ratePerGram: 10300,
        wastageMode: 'flat',
        wastageInput: 0,
        labourMode: 'flat',
        labourInput: 0,
        stoneCharges: 0,
        otherCharges: 0,
        discount: 0,
        gstRatePercent: 3,
        taxInclusive: true,
      },
      true
    );
    expect(item.taxableValue).toBe(100000);
    expect(item.totalTax).toBe(3000);
    expect(item.lineTotal).toBe(103000);
  });

  it('calculates old gold exchange and document round-off', () => {
    const ex = calculateExchangeValue({
      enabled: true,
      grossWeight: 10,
      touchPercent: 90,
      ratePerGram: 9000,
      deductionAmount: 1000,
      taxTreatment: 'after_gst',
    });
    expect(ex.assessedValue).toBe(80000);

    const doc = calculateDocumentValuation({
      items: [
        {
          id: '1',
          description: 'G_Chain_M',
          metalType: 'gold',
          quality: '91.6%',
          hsnCode: '7113',
          quantity: 1,
          grossWeight: 16,
          stoneWeight: 0,
          ratePerGram: 9250,
          wastageMode: 'flat',
          wastageInput: 15000,
          labourMode: 'flat',
          labourInput: 0,
          stoneCharges: 0,
          otherCharges: 0,
          discount: 0,
          gstRatePercent: 3,
          taxInclusive: false,
        },
      ],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
      exchange: {
        enabled: true,
        grossWeight: 10,
        touchPercent: 90,
        ratePerGram: 9000,
        deductionAmount: 1000,
        taxTreatment: 'after_gst',
      },
    });
    // Taxable: 16*9250 + 15000 = 163000; Tax 3% = 4890; Total = 167890; Less exchange 80000 = 87890
    expect(doc.taxableSubtotal).toBe(163000);
    expect(doc.totalTax).toBe(4890);
    expect(doc.exchangeAssessedValue).toBe(80000);
    expect(doc.grandTotal).toBe(87890);
  });

  it('keeps item-level tax & totals in sync after invoice-level discount', () => {
    const baseItem = {
      id: '1',
      description: 'Gold Item',
      metalType: 'gold' as const,
      quality: '22K / 916',
      hsnCode: '7113',
      quantity: 1,
      grossWeight: 10,
      stoneWeight: 0,
      ratePerGram: 10000,
      wastageMode: 'flat' as const,
      wastageInput: 0,
      labourMode: 'flat' as const,
      labourInput: 0,
      stoneCharges: 0,
      otherCharges: 0,
      discount: 0,
      gstRatePercent: 3,
      taxInclusive: false,
    };
    const doc = calculateDocumentValuation({
      items: [
        { ...baseItem, id: '1' },
        { ...baseItem, id: '2' },
      ],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
      invoiceDiscount: 20000, // 10% of 200000
    });
    expect(doc.validationErrors).toEqual([]);
    expect(doc.taxableSubtotal).toBe(180000);
    expect(doc.totalTax).toBe(5400);
    expect(doc.grandTotal).toBe(185400);
    expect(doc.items[0].taxableValue).toBe(90000);
    expect(doc.items[0].totalTax).toBe(2700);
    expect(doc.items[0].lineTotal).toBe(92700);
    expect(doc.items[1].taxableValue).toBe(90000);
    expect(doc.items[1].lineTotal).toBe(92700);
    expect(doc.items[0].lineTotal + doc.items[1].lineTotal).toBe(doc.grandTotal);
  });

  it('applies pre-GST old gold exchange to taxable value and syncs item totals', () => {
    const doc = calculateDocumentValuation({
      items: [
        {
          id: '1',
          description: 'Gold Item',
          metalType: 'gold',
          quality: '22K / 916',
          hsnCode: '7113',
          quantity: 1,
          grossWeight: 10,
          stoneWeight: 0,
          ratePerGram: 10000,
          wastageMode: 'flat',
          wastageInput: 0,
          labourMode: 'flat',
          labourInput: 0,
          stoneCharges: 0,
          otherCharges: 0,
          discount: 0,
          gstRatePercent: 3,
          taxInclusive: false,
        },
      ],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
      exchange: {
        enabled: true,
        grossWeight: 1,
        touchPercent: 100,
        ratePerGram: 10000,
        deductionAmount: 0,
        taxTreatment: 'before_gst',
      },
    });
    expect(doc.validationErrors).toEqual([]);
    expect(doc.exchangeAssessedValue).toBe(10000);
    expect(doc.taxableSubtotal).toBe(90000);
    expect(doc.totalTax).toBe(2700);
    expect(doc.grandTotal).toBe(92700);
    expect(doc.items[0].taxableValue).toBe(90000);
    expect(doc.items[0].lineTotal).toBe(92700);
  });

  it('validates missing description, quality, zero rate, and excessive invoice discount', () => {
    const doc = calculateDocumentValuation({
      items: [
        {
          id: '1',
          description: '   ',
          metalType: 'gold',
          quality: '',
          hsnCode: '7113',
          quantity: 1,
          grossWeight: 10,
          stoneWeight: 0,
          ratePerGram: 0,
          wastageMode: 'flat',
          wastageInput: 0,
          labourMode: 'flat',
          labourInput: 0,
          stoneCharges: 0,
          otherCharges: 0,
          discount: 0,
          gstRatePercent: 3,
          taxInclusive: false,
        },
      ],
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
      invoiceDiscount: 5000,
    });
    expect(doc.validationErrors.some((e) => e.includes('Description is required'))).toBe(true);
    expect(doc.validationErrors.some((e) => e.includes('Quality / purity is required'))).toBe(true);
    expect(doc.validationErrors.some((e) => e.includes('Enter rate per gram manually'))).toBe(true);
    expect(doc.validationErrors.some((e) => e.includes('Invoice discount cannot exceed'))).toBe(true);
  });
});

describe('GST & PAN compliance helpers', () => {
  it('validates GSTIN and PAN formats', () => {
    expect(isValidGSTIN('33ABCDE1234F1Z5')).toBe(true);
    expect(isValidGSTIN('INVALID')).toBe(false);
    expect(isValidPAN('ABCDE1234F')).toBe(true);
    expect(isValidPAN('12345')).toBe(false);
  });

  it('triggers PAN reminder above ₹2,00,000 when missing', () => {
    expect(checkPanThreshold(250000, '').requiredWarning).toBe(true);
    expect(checkPanThreshold(250000, 'ABCDE1234F').requiredWarning).toBe(false);
    expect(checkPanThreshold(150000, '').requiredWarning).toBe(false);
  });
});

describe('Payments, Split Validation, Balances & Admin Attribution', () => {
  it('validates split payment components equal receipt total', () => {
    const ok = validateSplitPayments(20000, [
      { method: 'cash', amount: 5000 },
      { method: 'upi', amount: 10000 },
      { method: 'card', amount: 5000 },
    ]);
    expect(ok.valid).toBe(true);

    const bad = validateSplitPayments(20000, [
      { method: 'cash', amount: 5000 },
      { method: 'upi', amount: 10000 },
    ]);
    expect(bad.valid).toBe(false);
  });

  it('computes unpaid, partially_paid, paid, and overpaid statuses accurately', () => {
    expect(
      computeInvoiceBalance({ invoiceGrandTotal: 10000, validAllocatedPayments: [] }).status
    ).toBe('unpaid');
    expect(
      computeInvoiceBalance({ invoiceGrandTotal: 10000, validAllocatedPayments: [4000] })
    ).toMatchObject({ paidAmount: 4000, balanceDue: 6000, status: 'partially_paid' });
    expect(
      computeInvoiceBalance({ invoiceGrandTotal: 10000, validAllocatedPayments: [4000, 6000] })
    ).toMatchObject({ paidAmount: 10000, balanceDue: 0, status: 'paid' });
    expect(
      computeInvoiceBalance({ invoiceGrandTotal: 10000, validAllocatedPayments: [12000] })
    ).toMatchObject({ paidAmount: 12000, balanceDue: 0, overpaidAmount: 2000, status: 'overpaid' });
  });

  it('enforces mandatory responsible admin selection', () => {
    expect(requireResponsibleAdmin('').valid).toBe(false);
    expect(requireResponsibleAdmin(null).valid).toBe(false);
    expect(requireResponsibleAdmin('admin-02').valid).toBe(true);
  });
});
