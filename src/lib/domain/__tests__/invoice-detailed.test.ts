import { describe, it, expect } from 'vitest';
import { calculateDocumentValuation } from '../valuation';

describe('Detailed 6-Item Mixed Jewellery GST Invoice', () => {
  const sampleItems = [
    {
      id: '1',
      description: 'Gold Ring',
      metalType: 'gold' as const,
      quality: '22K / 916',
      hsnCode: '711318',
      huid: 'AB1234',
      quantity: 1,
      grossWeight: 10,
      stoneWeight: 0,
      ratePerGram: 6250,
      wastageMode: 'flat' as const,
      wastageInput: 0,
      labourMode: 'per_gram' as const,
      labourInput: 180, // 180 * 10 = 1800
      stoneCharges: 0,
      otherCharges: 0,
      discount: 0,
      gstRatePercent: 3,
      taxInclusive: false,
    },
    {
      id: '2',
      description: 'Silver Anklet',
      metalType: 'silver' as const,
      quality: '925',
      hsnCode: '711311',
      quantity: 1,
      grossWeight: 40,
      stoneWeight: 0,
      ratePerGram: 72,
      wastageMode: 'flat' as const,
      wastageInput: 0,
      labourMode: 'flat' as const,
      labourInput: 800,
      stoneCharges: 0,
      otherCharges: 0,
      discount: 0,
      gstRatePercent: 3,
      taxInclusive: false,
    },
    {
      id: '3',
      description: 'Gold Necklace',
      metalType: 'gold' as const,
      quality: '22K / 916',
      hsnCode: '711318',
      quantity: 1,
      grossWeight: 35,
      stoneWeight: 0,
      ratePerGram: 6400,
      wastageMode: 'flat' as const,
      wastageInput: 0,
      labourMode: 'percent_gold' as const,
      labourInput: 5, // 5% of 224000 = 11200
      stoneCharges: 0,
      otherCharges: 0,
      discount: 0,
      gstRatePercent: 3,
      taxInclusive: false,
    },
    {
      id: '4',
      description: 'Gold Earrings (Stone)',
      metalType: 'gold' as const,
      quality: '22K / 916',
      hsnCode: '711318',
      quantity: 1,
      grossWeight: 16,
      stoneWeight: 1,
      ratePerGram: 6200,
      wastageMode: 'flat' as const,
      wastageInput: 0,
      labourMode: 'per_gram' as const,
      labourInput: 200, // 200 * 15 = 3000
      stoneCharges: 6200,
      otherCharges: 0,
      discount: 0,
      gstRatePercent: 3,
      taxInclusive: false,
    },
    {
      id: '5',
      description: 'Silver Chain',
      metalType: 'silver' as const,
      quality: '925',
      hsnCode: '711311',
      quantity: 1,
      grossWeight: 15,
      stoneWeight: 0,
      ratePerGram: 70,
      wastageMode: 'flat' as const,
      wastageInput: 0,
      labourMode: 'flat' as const,
      labourInput: 250,
      stoneCharges: 0,
      otherCharges: 0,
      discount: 100,
      gstRatePercent: 3,
      taxInclusive: false,
    },
    {
      id: '6',
      description: 'Gold Bracelet (Stone)',
      metalType: 'gold' as const,
      quality: '22K / 916',
      hsnCode: '711318',
      quantity: 1,
      grossWeight: 19,
      stoneWeight: 2,
      ratePerGram: 6300,
      wastageMode: 'flat' as const,
      wastageInput: 0,
      labourMode: 'per_gram' as const,
      labourInput: 220, // 220 * 17 = 3740
      stoneCharges: 12600,
      otherCharges: 0,
      discount: 0,
      gstRatePercent: 3,
      taxInclusive: false,
    },
  ];

  it('computes independent net weights, metal-wise subtotals, CGST+SGST & exact totals (intra-state)', () => {
    const res = calculateDocumentValuation({
      items: sampleItems,
      supplierStateCode: '33',
      placeOfSupplyCode: '33',
    });

    expect(res.validationErrors).toEqual([]);
    expect(res.isIntraState).toBe(true);

    // Total weights: Gross 135, Stone 3, Net 132
    expect(res.totalGrossWeight).toBe(135);
    expect(res.totalStoneWeight).toBe(3);
    expect(res.totalNetWeight).toBe(132);

    // Metal-wise weight subtotals
    const gold = res.metalWeightSubtotals.find((m) => m.metalType === 'gold');
    const silver = res.metalWeightSubtotals.find((m) => m.metalType === 'silver');
    expect(gold).toMatchObject({ grossWeight: 80, stoneWeight: 3, netWeight: 77, unit: 'g' });
    expect(silver).toMatchObject({ grossWeight: 55, stoneWeight: 0, netWeight: 55, unit: 'g' });

    // Item-by-item check:
    // 1. Gold Ring: 10*6250 + 1800 = 64300
    expect(res.items[0].taxableValue).toBe(64300);
    // 2. Silver Anklet: 40*72 + 800 = 3680
    expect(res.items[1].taxableValue).toBe(3680);
    // 3. Gold Necklace: 35*6400 + 11200 = 235200
    expect(res.items[2].taxableValue).toBe(235200);
    // 4. Gold Earrings: 15*6200 + 3000 + 6200 = 102200
    expect(res.items[3].taxableValue).toBe(102200);
    // 5. Silver Chain: 15*70 + 250 - 100 = 1200
    expect(res.items[4].taxableValue).toBe(1200);
    // 6. Gold Bracelet: 17*6300 + 3740 + 12600 = 123440
    expect(res.items[5].taxableValue).toBe(123440);

    // Taxable Subtotal = 530020; GST 3% = 15900.60 -> CGST 7950.30, SGST 7950.30
    expect(res.taxableSubtotal).toBe(530020);
    expect(res.totalTax).toBe(15900.6);
    expect(res.cgstTotal + res.sgstTotal).toBe(15900.6);
    expect(res.igstTotal).toBe(0);
    expect(res.grandTotal).toBe(545921);
  });

  it('computes IGST correctly for inter-state supply', () => {
    const res = calculateDocumentValuation({
      items: sampleItems,
      supplierStateCode: '33',
      placeOfSupplyCode: '29', // Karnataka
    });

    expect(res.isIntraState).toBe(false);
    expect(res.cgstTotal).toBe(0);
    expect(res.sgstTotal).toBe(0);
    expect(res.igstTotal).toBe(15900.6);
    expect(res.grandTotal).toBe(545921);
  });
});
