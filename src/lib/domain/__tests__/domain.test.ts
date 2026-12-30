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

  it('applies purity adjustment to gold value (22K = 91.6% of rate)', () => {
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
    expect(item.goldValue).toBe(91600); // 10 * 10000 * 91.6% = 91600
    expect(item.wastage).toBe(0);
    expect(item.taxableValue).toBe(91600);
    expect(item.cgst).toBe(1374);
    expect(item.sgst).toBe(1374);
    expect(item.lineTotal).toBe(94348);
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
