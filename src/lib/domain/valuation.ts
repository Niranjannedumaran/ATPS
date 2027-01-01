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
export type WastageMode = 'flat' | 'percent_gold' | 'percent_weight' | 'per_gram' | 'weight_grams';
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
  /** Wastage expressed as weight in grams (only for weight-based wastage modes). */
  wastageWeight: number;
  /** Net weight + wastage weight, i.e. total billable metal weight. */
  billableWeight: number;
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
  /** Base amount before tax in rupees (override-applied when manual override is on). */
  baseAmountBeforeTax: number;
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
  totalWastageWeight: number;
  totalBillableWeight: number;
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
  const ratePaise = Math.max(0, toPaise(item.ratePerGram));

  // Net weight is entered as total line weight (matching APTS legacy invoice: total Grs.Wt / Stone.Wt / Net.Wt per line).
  // The entered ratePerGram is already the rate for the stated quality (e.g. 22K rate), so purity is NOT
  // re-applied here — doing so would double-discount 22K items. Purity stays as descriptive/metadata.
  const goldValuePaise = mulPaise(ratePaise, netWeight);

  // Wastage — weight-based modes add wastage weight to net weight for billing.
  let wastagePaise: Paise = 0;
  let wastageWeight = 0;
  const wastageInput = Math.max(0, item.wastageInput || 0);
  if (item.wastageMode === 'flat') {
    wastagePaise = toPaise(wastageInput);
  } else if (item.wastageMode === 'percent_gold') {
    wastagePaise = percentOfPaise(goldValuePaise, wastageInput);
  } else if (item.wastageMode === 'percent_weight') {
    wastageWeight = roundGrams((netWeight * wastageInput) / 100);
    // Charge exactly the displayed wastage weight so Net + Wastage = Billable Weight reconciles.
    wastagePaise = mulPaise(ratePaise, wastageWeight);
  } else if (item.wastageMode === 'per_gram') {
    wastagePaise = mulPaise(toPaise(wastageInput), netWeight);
  } else if (item.wastageMode === 'weight_grams') {
    wastageWeight = roundGrams(wastageInput);
    wastagePaise = mulPaise(ratePaise, wastageWeight);
  }
  const billableWeight = roundGrams(netWeight + wastageWeight);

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

  return {
    netWeight,
    wastageWeight,
    billableWeight,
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
    baseAmountBeforeTax: fromPaise(baseAmountBeforeTaxPaise),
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

  if (params.items.length === 0) {
    validationErrors.push('Add at least one jewellery item.');
  }

  const itemResults = params.items.map((item, idx) => {
    const res = calculateLineItem(item, isIntraState);
    const label = `Item ${idx + 1} (${item.description?.trim() || 'Unnamed'})`;
    if (res.weightError) {
      validationErrors.push(`${label}: ${res.weightError}`);
    }
    if (!item.description?.trim()) {
      validationErrors.push(`Item ${idx + 1}: Description is required.`);
    }
    if (!item.quality?.trim()) {
      validationErrors.push(`${label}: Quality / purity is required.`);
    }
    if (!Number.isFinite(item.grossWeight) || !Number.isFinite(item.stoneWeight)) {
      validationErrors.push(`${label}: Weights must be valid numbers.`);
    }
    // Quantity is optional: blank / 0 means "not mentioned" and prints as Nil.
    if (!Number.isFinite(item.quantity) || item.quantity < 0) {
      validationErrors.push(`${label}: Quantity cannot be negative.`);
    }
    if (!Number.isFinite(item.ratePerGram) || item.ratePerGram < 0) {
      validationErrors.push(`${label}: Rate per gram must be a valid non-negative number.`);
    } else if (res.netWeight > 0 && item.ratePerGram <= 0 && !item.useManualOverride) {
      validationErrors.push(
        `${label}: Enter rate per gram manually or set today's daily rate in Gold & Silver Rates.`
      );
    }
    if (!Number.isFinite(item.wastageInput) || item.wastageInput < 0) {
      validationErrors.push(`${label}: Wastage cannot be negative.`);
    } else if (item.wastageMode === 'percent_weight' && item.wastageInput > 100) {
      validationErrors.push(`${label}: Wastage weight % cannot exceed 100%.`);
    }
    if (!Number.isFinite(item.labourInput) || item.labourInput < 0) {
      validationErrors.push(`${label}: Labour cannot be negative.`);
    }
    if (
      !Number.isFinite(item.stoneCharges) ||
      item.stoneCharges < 0 ||
      !Number.isFinite(item.otherCharges) ||
      item.otherCharges < 0 ||
      !Number.isFinite(item.discount) ||
      item.discount < 0
    ) {
      validationErrors.push(`${label}: Charges and discount must be valid non-negative numbers.`);
    } else {
      // A discount larger than the line's metal + wastage + labour + charges
      // would print/report an inflated discount even though the line is floored
      // to zero, so reject it explicitly.
      const grossBeforeDiscountPaise = addPaise(
        res.goldValuePaise,
        res.wastagePaise,
        res.labourPaise,
        res.stoneChargesPaise,
        res.otherChargesPaise
      );
      if (res.discountPaise > grossBeforeDiscountPaise) {
        validationErrors.push(
          `${label}: Discount ${fromPaise(res.discountPaise)} cannot exceed the item value ${fromPaise(
            grossBeforeDiscountPaise
          )}.`
        );
      }
    }
    if (
      !Number.isFinite(item.gstRatePercent) ||
      item.gstRatePercent < 0 ||
      item.gstRatePercent > 100
    ) {
      validationErrors.push(`${label}: GST rate must be between 0 and 100.`);
    }
    if (
      item.useManualOverride &&
      (item.manualCombinedOverride === undefined ||
        !Number.isFinite(item.manualCombinedOverride) ||
        item.manualCombinedOverride < 0)
    ) {
      validationErrors.push(`${label}: Manual combined override must be a valid non-negative number.`);
    }
    return res;
  });

  // Old gold exchange input validation
  if (params.exchange?.enabled) {
    const ex = params.exchange;
    if (!Number.isFinite(ex.grossWeight) || ex.grossWeight < 0) {
      validationErrors.push('Old gold exchange weight must be a valid non-negative number.');
    }
    if (!Number.isFinite(ex.touchPercent) || ex.touchPercent < 0 || ex.touchPercent > 100) {
      validationErrors.push('Old gold exchange touch % must be between 0 and 100.');
    }
    if (!Number.isFinite(ex.ratePerGram) || ex.ratePerGram < 0) {
      validationErrors.push('Old gold exchange rate must be a valid non-negative number.');
    }
    if (!Number.isFinite(ex.deductionAmount) || ex.deductionAmount < 0) {
      validationErrors.push('Old gold exchange deduction must be a valid non-negative number.');
    }
    if (
      ex.manualAssessedValue !== undefined &&
      (!Number.isFinite(ex.manualAssessedValue) || ex.manualAssessedValue < 0)
    ) {
      validationErrors.push('Manual assessed exchange value must be a valid non-negative number.');
    }
  }

  const totalGrossWeight = roundGrams(
    params.items.reduce((s, i) => s + Math.max(0, i.grossWeight || 0), 0)
  );
  const totalStoneWeight = roundGrams(
    params.items.reduce((s, i) => s + Math.max(0, i.stoneWeight || 0), 0)
  );
  const totalNetWeight = roundGrams(itemResults.reduce((s, r) => s + r.netWeight, 0));
  const totalWastageWeight = roundGrams(itemResults.reduce((s, r) => s + r.wastageWeight, 0));
  const totalBillableWeight = roundGrams(itemResults.reduce((s, r) => s + r.billableWeight, 0));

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
  const rawInvoiceDiscount = params.invoiceDiscount ?? 0;
  if (!Number.isFinite(rawInvoiceDiscount) || rawInvoiceDiscount < 0) {
    validationErrors.push('Invoice discount must be a valid non-negative number.');
  } else if (toPaise(rawInvoiceDiscount) > rawTaxableSubtotalPaise) {
    validationErrors.push('Invoice discount cannot exceed the taxable subtotal.');
  }
  const invoiceDiscountPaise = Math.max(0, toPaise(rawInvoiceDiscount));

  const exchangeResult = calculateExchangeValue(params.exchange);
  const exchangeTreatment: ExchangeTaxTreatment = params.exchange?.taxTreatment ?? 'after_gst';

  // Apply invoice-level discount / before-GST exchange proportionally across line items.
  // Scaling each line item (rather than aggregated buckets) keeps rounding exact.
  const preTaxDeductionPaise = addPaise(
    invoiceDiscountPaise,
    exchangeTreatment === 'before_gst' ? exchangeResult.assessedValuePaise : 0
  );
  if (preTaxDeductionPaise > rawTaxableSubtotalPaise && rawTaxableSubtotalPaise >= 0) {
    validationErrors.push(
      'Invoice discount and pre-GST old gold exchange cannot exceed the taxable subtotal.'
    );
  }

  if (preTaxDeductionPaise > 0 && rawTaxableSubtotalPaise > 0) {
    const ratio = Math.max(0, (rawTaxableSubtotalPaise - preTaxDeductionPaise) / rawTaxableSubtotalPaise);
    itemResults.forEach((r, idx) => {
      const itemGst = params.items[idx]?.gstRatePercent;
      const gstRate = Math.max(0, Number.isFinite(itemGst) ? (itemGst as number) : 0);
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
  }

  // Aggregate HSN/rate-wise tax lines from final item results so summary lines,
  // document totals, and item totals always reconcile to the paise.
  const summaryMap = new Map<string, InvoiceTaxSummaryLine>();
  params.items.forEach((item, idx) => {
    const r = itemResults[idx];
    const hsn = (item.hsnCode || '7113').trim();
    const rawRate = item.gstRatePercent;
    const rate = Math.max(0, Number.isFinite(rawRate) ? rawRate : 0);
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

  const taxSummaryLines = Array.from(summaryMap.values()).map((l) => ({
    ...l,
    taxableValue: fromPaise(l.taxableValuePaise),
    cgst: fromPaise(l.cgstPaise),
    sgst: fromPaise(l.sgstPaise),
    igst: fromPaise(l.igstPaise),
    totalTax: fromPaise(l.totalTaxPaise),
  }));

  const summaryLines = Array.from(summaryMap.values());
  const taxableSubtotalPaise = addPaise(...summaryLines.map((l) => l.taxableValuePaise));
  const cgstTotalPaise = addPaise(...summaryLines.map((l) => l.cgstPaise));
  const sgstTotalPaise = addPaise(...summaryLines.map((l) => l.sgstPaise));
  const igstTotalPaise = addPaise(...summaryLines.map((l) => l.igstPaise));
  const totalTaxPaise = addPaise(cgstTotalPaise, sgstTotalPaise, igstTotalPaise);
  if (
    exchangeTreatment === 'after_gst' &&
    exchangeResult.assessedValuePaise > addPaise(taxableSubtotalPaise, totalTaxPaise)
  ) {
    validationErrors.push('Old gold exchange value cannot exceed the invoice total before exchange.');
  }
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
    totalWastageWeight,
    totalBillableWeight,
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
