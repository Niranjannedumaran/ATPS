import {
  addPaise,
  fromPaise,
  mulPaise,
  percentOfPaise,
  roundGrams,
  roundToNearestRupeePaise,
  subPaise,
  toPaise,
  type Paise,
} from './money';
import { isIntraStateSupply } from './gst';

export type MetalType = 'gold' | 'silver' | 'platinum' | 'diamond' | 'other';
export type WastageMode = 'flat' | 'percent_gold' | 'percent_weight' | 'per_gram';
export type LabourMode = 'flat' | 'percent_gold' | 'per_gram';
export type ExchangeTaxTreatment = 'after_gst' | 'before_gst';

export interface ValuationItemInput {
  id: string;
  productId?: string;
  description: string;
  metalType: MetalType;
  /** Exact user-entered quality/purity label (never silently converted) */
  quality: string;
  purityFormat?: 'carat' | 'fineness' | 'percent' | 'touch' | 'custom';
  purityPercent?: number;
  hsnCode: string;
  huid?: string;
  /** Optional customer-specific item reference (e.g., APTS-005) */
  customerItemRef?: string;
  productType?: string; // e.g., Normal, GOD, Casting, Antique, Coin
  quantity: number;
  grossWeight: number;
  stoneWeight: number;
  ratePerGram: number; // Manually entered or snapshotted
  wastageMode: WastageMode;
  wastageInput: number; // Flat INR or %
  labourMode: LabourMode;
  labourInput: number; // Flat INR, %, or INR/g
  stoneCharges: number;
  otherCharges: number;
  discount: number;
  gstRatePercent: number; // Configurable per line (e.g., 3, 5, 18)
  taxInclusive: boolean;
  /** Optional agreed combined override before tax. Original breakdown is preserved. */
  useManualOverride?: boolean;
  manualCombinedOverride?: number;
  notes?: string;
}

export interface ValuationItemResult {
  netWeight: number;
  weightError: string | null;
  goldValuePaise: Paise;
  wastagePaise: Paise;
  labourPaise: Paise;
  stoneChargesPaise: Paise;
  otherChargesPaise: Paise;
  discountPaise: Paise;
  calculatedSubtotalPaise: Paise;
  overrideAdjustmentPaise: Paise;
  baseAmountBeforeTaxPaise: Paise;
  taxableValuePaise: Paise;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  totalTaxPaise: Paise;
  lineTotalPaise: Paise;

  // Rupee convenience fields
  goldValue: number;
  wastage: number;
  labour: number;
  stoneCharges: number;
  otherCharges: number;
  discount: number;
  overrideAdjustment: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  lineTotal: number;
}

export interface OldGoldExchangeInput {
  enabled: boolean;
  description?: string;
  grossWeight: number;
  purity?: string;
  touchPercent: number;
  ratePerGram: number;
  deductionAmount: number;
  deductionReason?: string;
  taxTreatment: ExchangeTaxTreatment;
  notes?: string;
  /** Optional manual assessed exchange value override */
  manualAssessedValue?: number;
}

export interface OldGoldExchangeResult {
  assessedValuePaise: Paise;
  assessedValue: number;
}

export interface InvoiceTaxSummaryLine {
  hsnCode: string;
  gstRatePercent: number;
  taxableValuePaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  totalTaxPaise: Paise;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

export interface MetalWeightSubtotal {
  metalType: MetalType;
  grossWeight: number;
  stoneWeight: number;
  netWeight: number;
  unit: 'g' | 'ct';
}

export interface DocumentValuationResult {
  items: ValuationItemResult[];
  isIntraState: boolean;
  totalGrossWeight: number;
  totalStoneWeight: number;
  totalNetWeight: number;
  metalWeightSubtotals: MetalWeightSubtotal[];
  totalGoldValue: number;
  totalWastage: number;
  totalLabour: number;
  totalStoneCharges: number;
  totalOtherCharges: number;
  totalItemDiscounts: number;
  invoiceDiscount: number;
  exchangeAssessedValue: number;
  exchangeTaxTreatment: ExchangeTaxTreatment;
  taxableSubtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalTax: number;
  roundOff: number;
  grandTotal: number;
  grandTotalPaise: Paise;
  taxSummaryLines: InvoiceTaxSummaryLine[];
  validationErrors: string[];
}

export function validateWeights(grossWeight: number, stoneWeight: number): {
  netWeight: number;
  error: string | null;
} {
  const g = roundGrams(grossWeight);
  const s = roundGrams(stoneWeight);
  if (g < 0) return { netWeight: 0, error: 'Gross weight cannot be negative.' };
  if (s < 0) return { netWeight: 0, error: 'Stone weight cannot be negative.' };
  if (s > g) return { netWeight: 0, error: 'Stone weight cannot exceed gross weight.' };
  return { netWeight: roundGrams(g - s), error: null };
}

export function calculateExchangeValue(exchange?: OldGoldExchangeInput): OldGoldExchangeResult {
  if (!exchange || !exchange.enabled) {
    return { assessedValuePaise: 0, assessedValue: 0 };
  }
  if (
    exchange.manualAssessedValue !== undefined &&
    exchange.manualAssessedValue !== null &&
    exchange.manualAssessedValue >= 0
  ) {
    const p = toPaise(exchange.manualAssessedValue);
    return { assessedValuePaise: p, assessedValue: fromPaise(p) };
  }
  const weight = Math.max(0, roundGrams(exchange.grossWeight));
  const touch = Math.max(0, Math.min(100, exchange.touchPercent || 0));
  const ratePaise = Math.max(0, toPaise(exchange.ratePerGram));
  const pureWeight = weight * (touch / 100);
  const grossValPaise = mulPaise(ratePaise, pureWeight);
  const dedPaise = Math.max(0, toPaise(exchange.deductionAmount));
  const netVal = Math.max(0, subPaise(grossValPaise, dedPaise));
  return { assessedValuePaise: netVal, assessedValue: fromPaise(netVal) };
}

export function calculateLineItem(
  item: ValuationItemInput,
  isIntraState: boolean
): ValuationItemResult {
  const { netWeight, error: weightError } = validateWeights(item.grossWeight, item.stoneWeight);
  const qty = Math.max(1, Number.isFinite(item.quantity) ? item.quantity : 1);
  const ratePaise = Math.max(0, toPaise(item.ratePerGram));

  // Net weight is entered as total line weight or single-piece weight multiplied by qty?
  // Standard Indian jewellery billing (matching APTS legacy invoice) records total Grs.Wt / Stone.Wt / Net.Wt per line.
  // Apply purity adjustment when purityPercent is set (e.g., 22K = 91.6% of pure rate).
  const goldValueAt100PercentPaise = mulPaise(ratePaise, netWeight);
  const purityFactor =
    item.purityPercent && item.purityPercent > 0 ? item.purityPercent / 100 : 1;
  const goldValuePaise = mulPaise(goldValueAt100PercentPaise, purityFactor);

  // Wastage
  let wastagePaise: Paise = 0;
  const wastageInput = Math.max(0, item.wastageInput || 0);
  if (item.wastageMode === 'flat') {
    wastagePaise = toPaise(wastageInput);
  } else if (item.wastageMode === 'percent_gold') {
    wastagePaise = percentOfPaise(goldValuePaise, wastageInput);
  } else if (item.wastageMode === 'percent_weight') {
    const wastageGrams = netWeight * (wastageInput / 100);
    wastagePaise = mulPaise(ratePaise, wastageGrams);
  } else if (item.wastageMode === 'per_gram') {
    wastagePaise = mulPaise(toPaise(wastageInput), netWeight);
  }

  // Labour / Making
  let labourPaise: Paise = 0;
  const labourInput = Math.max(0, item.labourInput || 0);
  if (item.labourMode === 'flat') {
    labourPaise = toPaise(labourInput);
  } else if (item.labourMode === 'percent_gold') {
    labourPaise = percentOfPaise(goldValuePaise, labourInput);
  } else if (item.labourMode === 'per_gram') {
    labourPaise = mulPaise(toPaise(labourInput), netWeight);
  }

  const stoneChargesPaise = Math.max(0, toPaise(item.stoneCharges));
  const otherChargesPaise = Math.max(0, toPaise(item.otherCharges));
  const discountPaise = Math.max(0, toPaise(item.discount));

  const grossComponentsPaise = addPaise(
    goldValuePaise,
    wastagePaise,
    labourPaise,
    stoneChargesPaise,
    otherChargesPaise
  );
  const calculatedSubtotalPaise = Math.max(0, subPaise(grossComponentsPaise, discountPaise));

  // Optional manual combined override preserves original component values
  let baseAmountBeforeTaxPaise = calculatedSubtotalPaise;
  let overrideAdjustmentPaise: Paise = 0;
  if (item.useManualOverride && item.manualCombinedOverride !== undefined) {
    const overridePaise = Math.max(0, toPaise(item.manualCombinedOverride));
    overrideAdjustmentPaise = subPaise(overridePaise, calculatedSubtotalPaise);
    baseAmountBeforeTaxPaise = overridePaise;
  }

  const gstRate = Math.max(0, Number.isFinite(item.gstRatePercent) ? item.gstRatePercent : 0);

  let taxableValuePaise: Paise;
  let totalTaxPaise: Paise;
  let lineTotalPaise: Paise;

  if (item.taxInclusive && gstRate > 0) {
    lineTotalPaise = baseAmountBeforeTaxPaise;
    taxableValuePaise = Math.round((lineTotalPaise * 100) / (100 + gstRate));
    totalTaxPaise = subPaise(lineTotalPaise, taxableValuePaise);
  } else {
    taxableValuePaise = baseAmountBeforeTaxPaise;
    totalTaxPaise = percentOfPaise(taxableValuePaise, gstRate);
    lineTotalPaise = addPaise(taxableValuePaise, totalTaxPaise);
  }

  let cgstRate = 0;
  let sgstRate = 0;
  let igstRate = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;

  if (isIntraState) {
    cgstRate = gstRate / 2;
    sgstRate = gstRate / 2;
    cgstPaise = Math.floor(totalTaxPaise / 2);
    sgstPaise = totalTaxPaise - cgstPaise; // Ensures CGST + SGST === Total Tax exactly
  } else {
    igstRate = gstRate;
    igstPaise = totalTaxPaise;
  }

  void qty; // Retained for catalogue & invoice count

  return {
    netWeight,
    weightError,
    goldValuePaise,
    wastagePaise,
    labourPaise,
    stoneChargesPaise,
    otherChargesPaise,
    discountPaise,
    calculatedSubtotalPaise,
    overrideAdjustmentPaise,
    baseAmountBeforeTaxPaise,
    taxableValuePaise,
    cgstRate,
    sgstRate,
    igstRate,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalTaxPaise,
    lineTotalPaise,
    goldValue: fromPaise(goldValuePaise),
    wastage: fromPaise(wastagePaise),
    labour: fromPaise(labourPaise),
    stoneCharges: fromPaise(stoneChargesPaise),
    otherCharges: fromPaise(otherChargesPaise),
    discount: fromPaise(discountPaise),
    overrideAdjustment: fromPaise(overrideAdjustmentPaise),
    taxableValue: fromPaise(taxableValuePaise),
    cgst: fromPaise(cgstPaise),
    sgst: fromPaise(sgstPaise),
    igst: fromPaise(igstPaise),
    totalTax: fromPaise(totalTaxPaise),
    lineTotal: fromPaise(lineTotalPaise),
  };
}

export function calculateDocumentValuation(params: {
  items: ValuationItemInput[];
  supplierStateCode: string;
  placeOfSupplyCode: string;
  invoiceDiscount?: number;
  exchange?: OldGoldExchangeInput;
  applyRoundOff?: boolean;
}): DocumentValuationResult {
  const isIntraState = isIntraStateSupply(params.supplierStateCode, params.placeOfSupplyCode);
  const applyRoundOff = params.applyRoundOff ?? true;
  const validationErrors: string[] = [];

  const itemResults = params.items.map((item, idx) => {
    const res = calculateLineItem(item, isIntraState);
    if (res.weightError) {
      validationErrors.push(`Item ${idx + 1} (${item.description || 'Unnamed'}): ${res.weightError}`);
    }
    return res;
  });

  const totalGrossWeight = roundGrams(
    params.items.reduce((s, i) => s + Math.max(0, i.grossWeight || 0), 0)
  );
  const totalStoneWeight = roundGrams(
    params.items.reduce((s, i) => s + Math.max(0, i.stoneWeight || 0), 0)
  );
  const totalNetWeight = roundGrams(itemResults.reduce((s, r) => s + r.netWeight, 0));

  // Separate metal-wise weight subtotals (gold, silver, platinum, diamond, other)
  const metalMap = new Map<MetalType, MetalWeightSubtotal>();
  params.items.forEach((item, idx) => {
    const r = itemResults[idx];
    const mt = item.metalType;
    const cur = metalMap.get(mt) ?? {
      metalType: mt,
      grossWeight: 0,
      stoneWeight: 0,
      netWeight: 0,
      unit: mt === 'diamond' ? 'ct' : 'g',
    };
    cur.grossWeight = roundGrams(cur.grossWeight + Math.max(0, item.grossWeight || 0));
    cur.stoneWeight = roundGrams(cur.stoneWeight + Math.max(0, item.stoneWeight || 0));
    cur.netWeight = roundGrams(cur.netWeight + r.netWeight);
    metalMap.set(mt, cur);
  });
  const metalWeightSubtotals = Array.from(metalMap.values());

  const totalGoldValuePaise = addPaise(...itemResults.map((r) => r.goldValuePaise));
  const totalWastagePaise = addPaise(...itemResults.map((r) => r.wastagePaise));
  const totalLabourPaise = addPaise(...itemResults.map((r) => r.labourPaise));
  const totalStoneChargesPaise = addPaise(...itemResults.map((r) => r.stoneChargesPaise));
  const totalOtherChargesPaise = addPaise(...itemResults.map((r) => r.otherChargesPaise));
  const totalItemDiscountsPaise = addPaise(...itemResults.map((r) => r.discountPaise));

  const rawTaxableSubtotalPaise = addPaise(...itemResults.map((r) => r.taxableValuePaise));
  const invoiceDiscountPaise = Math.max(0, toPaise(params.invoiceDiscount));

  const exchangeResult = calculateExchangeValue(params.exchange);
  const exchangeTreatment: ExchangeTaxTreatment = params.exchange?.taxTreatment ?? 'after_gst';

  // Aggregate HSN/rate-wise tax lines before invoice-level adjustments
  const summaryMap = new Map<string, InvoiceTaxSummaryLine>();
  params.items.forEach((item, idx) => {
    const r = itemResults[idx];
    const hsn = (item.hsnCode || '7113').trim();
    const rate = Math.max(0, item.gstRatePercent || 0);
    const key = `${hsn}::${rate}`;
    const existing = summaryMap.get(key) ?? {
      hsnCode: hsn,
      gstRatePercent: rate,
      taxableValuePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
    };
    existing.taxableValuePaise = addPaise(existing.taxableValuePaise, r.taxableValuePaise);
    existing.cgstPaise = addPaise(existing.cgstPaise, r.cgstPaise);
    existing.sgstPaise = addPaise(existing.sgstPaise, r.sgstPaise);
    existing.igstPaise = addPaise(existing.igstPaise, r.igstPaise);
    existing.totalTaxPaise = addPaise(existing.totalTaxPaise, r.totalTaxPaise);
    summaryMap.set(key, existing);
  });

  // Apply invoice-level discount / before-GST exchange proportionally across tax buckets
  const preTaxDeductionPaise = addPaise(
    invoiceDiscountPaise,
    exchangeTreatment === 'before_gst' ? exchangeResult.assessedValuePaise : 0
  );

  let taxableSubtotalPaise = rawTaxableSubtotalPaise;
  let cgstTotalPaise = addPaise(...itemResults.map((r) => r.cgstPaise));
  let sgstTotalPaise = addPaise(...itemResults.map((r) => r.sgstPaise));
  let igstTotalPaise = addPaise(...itemResults.map((r) => r.igstPaise));

  if (preTaxDeductionPaise > 0 && rawTaxableSubtotalPaise > 0) {
    const ratio = Math.max(0, (rawTaxableSubtotalPaise - preTaxDeductionPaise) / rawTaxableSubtotalPaise);
    taxableSubtotalPaise = 0;
    cgstTotalPaise = 0;
    sgstTotalPaise = 0;
    igstTotalPaise = 0;

    // Update item-level results proportionally so item tax matches document totals
    itemResults.forEach((r, idx) => {
      const gstRate = Math.max(0, Number.isFinite(params.items[idx]?.gstRatePercent) ? params.items[idx].gstRatePercent : 0);
      r.taxableValuePaise = Math.round(r.taxableValuePaise * ratio);
      const recalculatedTax = percentOfPaise(r.taxableValuePaise, gstRate);
      if (isIntraState) {
        r.cgstPaise = Math.floor(recalculatedTax / 2);
        r.sgstPaise = recalculatedTax - r.cgstPaise;
        r.igstPaise = 0;
      } else {
        r.cgstPaise = 0;
        r.sgstPaise = 0;
        r.igstPaise = recalculatedTax;
      }
      r.totalTaxPaise = recalculatedTax;
      r.lineTotalPaise = addPaise(r.taxableValuePaise, r.totalTaxPaise);
      // Sync rupee convenience fields
      r.taxableValue = fromPaise(r.taxableValuePaise);
      r.cgst = fromPaise(r.cgstPaise);
      r.sgst = fromPaise(r.sgstPaise);
      r.igst = fromPaise(r.igstPaise);
      r.totalTax = fromPaise(r.totalTaxPaise);
      r.lineTotal = fromPaise(r.lineTotalPaise);
    });

    for (const line of summaryMap.values()) {
      line.taxableValuePaise = Math.round(line.taxableValuePaise * ratio);
      const recalculatedTax = percentOfPaise(line.taxableValuePaise, line.gstRatePercent);
      if (isIntraState) {
        line.cgstPaise = Math.floor(recalculatedTax / 2);
        line.sgstPaise = recalculatedTax - line.cgstPaise;
        line.igstPaise = 0;
      } else {
        line.cgstPaise = 0;
        line.sgstPaise = 0;
        line.igstPaise = recalculatedTax;
      }
      line.totalTaxPaise = recalculatedTax;

      taxableSubtotalPaise = addPaise(taxableSubtotalPaise, line.taxableValuePaise);
      cgstTotalPaise = addPaise(cgstTotalPaise, line.cgstPaise);
      sgstTotalPaise = addPaise(sgstTotalPaise, line.sgstPaise);
      igstTotalPaise = addPaise(igstTotalPaise, line.igstPaise);
    }
  }

  const taxSummaryLines = Array.from(summaryMap.values()).map((l) => ({
    ...l,
    taxableValue: fromPaise(l.taxableValuePaise),
    cgst: fromPaise(l.cgstPaise),
    sgst: fromPaise(l.sgstPaise),
    igst: fromPaise(l.igstPaise),
    totalTax: fromPaise(l.totalTaxPaise),
  }));

  const totalTaxPaise = addPaise(cgstTotalPaise, sgstTotalPaise, igstTotalPaise);
  const preRoundGrandPaise = addPaise(
    taxableSubtotalPaise,
    totalTaxPaise,
    exchangeTreatment === 'after_gst' ? -exchangeResult.assessedValuePaise : 0
  );
  const safePreRoundPaise = Math.max(0, preRoundGrandPaise);

  const { rounded, roundOff } = applyRoundOff
    ? roundToNearestRupeePaise(safePreRoundPaise)
    : { rounded: safePreRoundPaise, roundOff: 0 };

  return {
    items: itemResults,
    isIntraState,
    totalGrossWeight,
    totalStoneWeight,
    totalNetWeight,
    metalWeightSubtotals,
    totalGoldValue: fromPaise(totalGoldValuePaise),
    totalWastage: fromPaise(totalWastagePaise),
    totalLabour: fromPaise(totalLabourPaise),
    totalStoneCharges: fromPaise(totalStoneChargesPaise),
    totalOtherCharges: fromPaise(totalOtherChargesPaise),
    totalItemDiscounts: fromPaise(totalItemDiscountsPaise),
    invoiceDiscount: fromPaise(invoiceDiscountPaise),
    exchangeAssessedValue: exchangeResult.assessedValue,
    exchangeTaxTreatment: exchangeTreatment,
    taxableSubtotal: fromPaise(taxableSubtotalPaise),
    cgstTotal: fromPaise(cgstTotalPaise),
    sgstTotal: fromPaise(sgstTotalPaise),
    igstTotal: fromPaise(igstTotalPaise),
    totalTax: fromPaise(totalTaxPaise),
    roundOff: fromPaise(roundOff),
    grandTotal: fromPaise(rounded),
    grandTotalPaise: rounded,
    taxSummaryLines,
    validationErrors,
  };
}
