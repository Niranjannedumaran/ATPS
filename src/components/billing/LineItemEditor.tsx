import React, { useMemo } from 'react';
import { Trash2, Copy, ArrowUp, ArrowDown } from 'lucide-react';
import type {
  MetalType,
  LabourMode,
  ValuationItemInput,
  ValuationItemResult,
  WastageMode,
} from '@/lib/domain/valuation';
import { calculateLineItem } from '@/lib/domain/valuation';
import { formatINR } from '@/lib/domain/money';
import { ALL_PURITY_PRESETS, preservePurityInput } from '@/lib/domain/purity';
import { rateForMetal, type EffectiveDailyRates } from '@/lib/domain/dailyRates';
import {
  STANDARD_HSN_SUGGESTIONS,
  uniqueOptionValues,
  type SuggestionOption,
} from '@/lib/domain/suggestions';
import { parseNumberInput } from '@/lib/utils';
import type { MetalRate, Product } from '@/types/models';
import { Field, Input, Select } from '@/components/ui/Primitives';
import { SuggestInput } from '@/components/ui/SuggestInput';

interface LineItemEditorProps {
  item: ValuationItemInput;
  index: number;
  totalCount: number;
  isIntraState: boolean;
  products: Product[];
  metalRates: MetalRate[];
  /** Today's effective daily rates (0 when not set or expired). */
  dailyRates?: EffectiveDailyRates;
  /** Shop default GST % used when switching a 0% line back to taxable modes. */
  defaultGstRate?: number;
  /** Document-level result for this line (includes invoice discount / before-GST exchange scaling). */
  adjustedResult?: ValuationItemResult;
  onChange: (updated: ValuationItemInput) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

const WASTAGE_HINTS: Record<WastageMode, string> = {
  flat: 'Flat ₹ amount.',
  percent_gold: '% of gold value.',
  percent_weight: '% of net weight added as wastage weight, billed at rate/g.',
  per_gram: '₹ per gram × net weight.',
  weight_grams: 'Wastage weight (g) added to net weight; billed at rate/g.',
};

export const LineItemEditor: React.FC<LineItemEditorProps> = ({
  item,
  index,
  totalCount,
  isIntraState,
  products,
  metalRates,
  dailyRates,
  defaultGstRate = 3,
  adjustedResult,
  onChange,
  onRemove,
  onDuplicate,
  onMoveUp,
  onMoveDown,
}) => {
  const computed = adjustedResult ?? calculateLineItem(item, isIntraState);
  const todayRate = dailyRates ? rateForMetal(item.metalType, dailyRates) : 0;

  const patch = (partial: Partial<ValuationItemInput>) => {
    onChange({ ...item, ...partial });
  };

  const dailyRateFor = (metalType: MetalType) =>
    dailyRates ? rateForMetal(metalType, dailyRates) : 0;

  const handleSelectProduct = (productId: string) => {
    if (!productId) {
      patch({ productId: undefined });
      return;
    }
    const p = products.find((x) => x.id === productId);
    if (!p) return;
    // Keep an explicitly entered rate, but adopt today's rate for the product's metal when
    // the line is still using the auto-filled rate of the previous metal (or blank).
    const prevDaily = dailyRateFor(item.metalType);
    const nextDaily = dailyRateFor(p.metalType);
    const adoptDaily =
      nextDaily > 0 && (item.ratePerGram <= 0 || item.ratePerGram === prevDaily);
    // Note: Do NOT silently invent wastage or labour; only pull catalogue identity & weights
    patch({
      productId: p.id,
      description: p.name,
      metalType: p.metalType,
      quality: p.quality,
      purityPercent: p.purityPercent,
      hsnCode: p.hsnCode,
      huid: p.huid,
      productType: p.productType,
      grossWeight: p.defaultGrossWeight,
      stoneWeight: p.defaultStoneWeight,
      ...(adoptDaily ? { ratePerGram: nextDaily } : {}),
    });
  };

  const handleMetalChange = (nextMetal: MetalType) => {
    if (nextMetal === item.metalType) return;
    const nextDaily = dailyRateFor(nextMetal);
    const linkedProduct = item.productId
      ? products.find((p) => p.id === item.productId)
      : undefined;
    patch({
      metalType: nextMetal,
      // Always replace the rate with the new metal's daily rate (0 when not set)
      // so a gold rate is never carried over onto a silver/platinum line.
      ratePerGram: nextDaily,
      quality: '',
      purityFormat: undefined,
      purityPercent: undefined,
      ...(linkedProduct && linkedProduct.metalType !== nextMetal
        ? { productId: undefined, huid: undefined }
        : {}),
    });
  };

  const applySavedRate = (rateId: string) => {
    const r = metalRates.find((x) => x.id === rateId);
    if (!r) return;
    const linkedProduct = item.productId
      ? products.find((p) => p.id === item.productId)
      : undefined;
    const clearProduct =
      linkedProduct &&
      (linkedProduct.metalType !== r.metalType || linkedProduct.quality !== r.qualityLabel);
    patch({
      ratePerGram: r.ratePerGram,
      quality: r.qualityLabel,
      purityPercent: r.purityPercent,
      metalType: r.metalType,
      ...(clearProduct ? { productId: undefined } : {}),
    });
  };

  // Contextual recommendations while typing (product catalogue & saved values)
  const productSuggestions = useMemo<SuggestionOption[]>(
    () =>
      products.map((p) => ({
        value: p.name,
        label: p.name,
        hint: [
          p.productCode,
          p.category,
          `${p.metalType}${p.quality ? ` · ${p.quality}` : ''}`,
          p.huid ? `HUID ${p.huid}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        id: p.id,
        kind: 'product',
      })),
    [products]
  );

  const qualitySuggestions = useMemo<SuggestionOption[]>(() => {
    const saved = metalRates
      .filter((r) => r.metalType === item.metalType)
      .map<SuggestionOption>((r) => ({
        value: r.qualityLabel,
        label: r.qualityLabel,
        hint: `Saved rate · ${formatINR(r.ratePerGram)}/g`,
        id: r.id,
        kind: 'rate',
      }));
    const presets = ALL_PURITY_PRESETS.filter(
      (p) =>
        p.metal === item.metalType ||
        (item.metalType !== 'gold' && item.metalType !== 'silver' && item.metalType !== 'platinum')
    ).map<SuggestionOption>((p) => ({
      value: p.label,
      label: p.label,
      hint: `Purity preset${p.nominalPercent ? ` · ${p.nominalPercent}%` : ''}`,
      id: p.format,
      kind: 'purity',
    }));
    return [...saved, ...presets];
  }, [item.metalType, metalRates]);

  const hsnSuggestions = useMemo<SuggestionOption[]>(() => {
    const fromProducts = uniqueOptionValues(products.map((p) => p.hsnCode)).map<SuggestionOption>(
      (v) => ({
        value: v,
        label: v,
        hint: products.find((p) => (p.hsnCode ?? '').trim() === v)?.name ?? 'Product HSN',
        kind: 'hsn',
      })
    );
    return [...fromProducts, ...STANDARD_HSN_SUGGESTIONS];
  }, [products]);

  const huidSuggestions = useMemo<SuggestionOption[]>(
    () =>
      products
        .filter((p) => (p.huid ?? '').trim().length > 0)
        .map((p) => ({
          value: (p.huid ?? '').trim().toUpperCase(),
          label: (p.huid ?? '').trim().toUpperCase(),
          hint: `${p.productCode} · ${p.name}${p.quality ? ` · ${p.quality}` : ''}`,
          id: p.id,
          kind: 'product',
        })),
    [products]
  );

  return (
    <div className="@container rounded-xl border border-line bg-surface p-4 space-y-3">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-brand text-white text-[11px] font-semibold shrink-0">
            {index + 1}
          </span>
          {item.customerItemRef && (
            <span
              className="rounded-md border border-line bg-subtle px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-ink-secondary tabular-nums"
              title="Customer-specific item reference (auto-assigned on save)"
            >
              {item.customerItemRef}
            </span>
          )}
          <Select
            value={item.productId ?? ''}
            onChange={(e) => handleSelectProduct(e.target.value)}
            className="h-8 text-xs w-52 max-w-full"
          >
            <option value="">Manual jewellery entry</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.productCode} — {p.name} ({p.quality})
              </option>
            ))}
          </Select>
          {metalRates.length > 0 && (
            <Select
              value=""
              onChange={(e) => applySavedRate(e.target.value)}
              className="h-8 text-xs w-44 max-w-full"
            >
              <option value="">Apply saved rate...</option>
              {metalRates.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.qualityLabel}: ₹{r.ratePerGram}/g
                </option>
              ))}
            </Select>
          )}
          {todayRate > 0 && item.ratePerGram !== todayRate && (
            <button
              type="button"
              onClick={() => patch({ ratePerGram: todayRate })}
              className="h-8 px-2.5 rounded-lg border border-gold/35 bg-gold-soft text-[11px] font-medium text-ink hover:border-gold cursor-pointer whitespace-nowrap"
              title="Apply today's daily rate for this metal"
            >
              Use today: {formatINR(todayRate)}/g
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={index === 0}
            onClick={onMoveUp}
            className="p-1.5 rounded text-ink-muted hover:bg-subtle disabled:opacity-30 cursor-pointer"
            title="Move up"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={index === totalCount - 1}
            onClick={onMoveDown}
            className="p-1.5 rounded text-ink-muted hover:bg-subtle disabled:opacity-30 cursor-pointer"
            title="Move down"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            className="p-1.5 rounded text-ink-muted hover:bg-subtle cursor-pointer"
            title="Duplicate item"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="p-1.5 rounded text-danger hover:bg-danger-soft cursor-pointer"
            title="Remove item"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ROW 1 — ITEM INFORMATION */}
      <div>
        <div className="mb-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-ink-muted">
          Item Information
        </div>
        <div className="grid grid-cols-12 gap-x-2.5 gap-y-2.5">
          <Field label="Description" required className="col-span-12 @lg:col-span-4">
            <SuggestInput
              value={item.description}
              onChange={(value) => patch({ description: value })}
              onSelect={(option) => {
                if (option.kind === 'product' && option.id) {
                  handleSelectProduct(option.id);
                } else {
                  patch({ description: option.value });
                }
              }}
              suggestions={productSuggestions}
              placeholder="Search catalogue or type item name..."
              className="h-9 text-xs"
              emptyText="No catalogue match — type freely"
              ariaLabel="Item description with product suggestions"
            />
          </Field>
          <Field label="Metal" className="col-span-6 @lg:col-span-2">
            <Select
              value={item.metalType}
              onChange={(e) => handleMetalChange(e.target.value as MetalType)}
              className="h-9 text-xs"
            >
              <option value="gold">Gold</option>
              <option value="silver">Silver</option>
              <option value="platinum">Platinum</option>
              <option value="diamond">Diamond</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Quality / Purity" required className="col-span-6 @lg:col-span-2">
            <SuggestInput
              value={item.quality}
              onChange={(raw) => {
                const info = preservePurityInput(raw);
                patch({ quality: info.rawValue, purityFormat: info.format });
              }}
              onSelect={(option) => {
                if (option.kind === 'rate' && option.id) {
                  applySavedRate(option.id);
                  return;
                }
                const info = preservePurityInput(option.value);
                const preset = ALL_PURITY_PRESETS.find(
                  (p) => p.label === option.value || p.rawValue === option.value
                );
                patch({
                  quality: info.rawValue,
                  purityFormat: preset?.format ?? info.format,
                  ...(preset?.nominalPercent !== undefined
                    ? { purityPercent: preset.nominalPercent }
                    : {}),
                });
              }}
              suggestions={qualitySuggestions}
              placeholder="e.g., 22K / 916"
              title={
                preservePurityInput(item.quality).ambiguous
                  ? 'Custom value kept verbatim (not converted).'
                  : 'Rate/g is for this stated quality (purity is not applied again).'
              }
              className="h-9 text-xs"
              maxSuggestions={7}
              emptyText="Custom purity — kept verbatim"
              ariaLabel="Quality or purity with suggestions"
            />
          </Field>
          <Field label="HSN Code" className="col-span-6 @lg:col-span-2">
            <SuggestInput
              value={item.hsnCode}
              onChange={(value) => patch({ hsnCode: value })}
              onSelect={(option) => patch({ hsnCode: option.value })}
              suggestions={hsnSuggestions}
              placeholder="e.g., 7113"
              className="h-9 text-xs"
              maxSuggestions={6}
              ariaLabel="HSN code with suggestions"
            />
          </Field>
          <Field label="HUID / Qty" className="col-span-6 @lg:col-span-2">
            <div className="flex gap-1.5">
              <SuggestInput
                value={item.huid ?? ''}
                onChange={(value) => patch({ huid: value.toUpperCase() })}
                onSelect={(option) => patch({ huid: option.value.toUpperCase() })}
                suggestions={huidSuggestions}
                placeholder="HUID"
                className="h-9 px-2 text-xs"
                wrapperClassName="flex-1 min-w-0"
                maxSuggestions={6}
                ariaLabel="Hallmark ID with suggestions"
              />
              <Input
                type="number"
                min={0}
                step={1}
                value={item.quantity || ''}
                onChange={(e) => patch({ quantity: parseNumberInput(e.target.value) })}
                placeholder="Nil"
                className="h-9 text-xs w-9 shrink-0 px-1 text-center tabular-nums"
                title="Quantity (optional — leave blank for Nil)"
              />
            </div>
          </Field>
        </div>
      </div>

      {/* ROW 2 — WEIGHT & VALUATION */}
      <div>
        <div className="mb-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-ink-muted">
          Weight &amp; Valuation
        </div>
        <div className="grid grid-cols-12 gap-x-2.5 gap-y-2.5">
          <Field label="Gross Wt (g)" required className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <Input
              type="number"
              step="0.001"
              min="0"
              value={item.grossWeight || ''}
              onChange={(e) => patch({ grossWeight: Number(e.target.value) })}
              className="h-9 text-xs tabular-nums"
            />
          </Field>
          <Field label="Stone Wt (g)" className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <Input
              type="number"
              step="0.001"
              min="0"
              value={item.stoneWeight || ''}
              onChange={(e) => patch({ stoneWeight: Number(e.target.value) })}
              title="Non-metal stone weight deducted from gross weight"
              className="h-9 text-xs tabular-nums"
            />
          </Field>
          <Field
            label="Net Wt (g)"
            className="col-span-6 @md:col-span-4 @xl:col-span-2"
            error={computed.weightError ?? undefined}
          >
            <div
              className="h-9 px-2.5 rounded-lg border border-line bg-subtle flex items-center text-xs font-semibold tabular-nums text-ink"
              title="Gross weight minus stone weight"
            >
              {computed.netWeight.toFixed(3)}
            </div>
          </Field>
          <Field label="Billable Wt (g)" className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <div
              className="h-9 px-2.5 rounded-lg border border-gold/25 bg-gold-soft/40 flex items-center text-xs font-semibold tabular-nums text-ink"
              title={
                computed.wastageWeight > 0
                  ? `Net + ${computed.wastageWeight.toFixed(3)} g wastage`
                  : 'Net weight plus wastage weight (stone never included)'
              }
            >
              {computed.billableWeight.toFixed(3)}
            </div>
          </Field>
          <Field label="Rate / g (₹)" required className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <Input
              type="number"
              step="0.01"
              min="0"
              value={item.ratePerGram || ''}
              onChange={(e) => patch({ ratePerGram: Number(e.target.value) })}
              placeholder="Rate"
              title={
                todayRate > 0
                  ? `Today's ${item.metalType} rate: ${formatINR(todayRate)}/g`
                  : 'Rate per gram for the selected quality'
              }
              className="h-9 text-xs tabular-nums font-medium"
            />
          </Field>
          <Field label="Metal Value" className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <div
              className="h-9 px-2.5 rounded-lg border border-line bg-gold-soft/50 flex items-center text-xs font-semibold tabular-nums text-ink truncate"
              title="Net weight × rate per gram"
            >
              {formatINR(computed.goldValue)}
            </div>
          </Field>
        </div>
      </div>

      {/* ROW 3 — CHARGES & TAX */}
      <div>
        <div className="mb-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-ink-muted">
          Charges &amp; Tax
        </div>
        <div className="grid grid-cols-12 gap-x-2.5 gap-y-2.5">
          <Field
            label="Wastage / KDM"
            className="col-span-6 @md:col-span-4 @xl:col-span-2"
          >
            <div
              className="flex h-9 rounded-lg border border-line-strong bg-surface overflow-hidden focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/20 transition-colors"
              title={WASTAGE_HINTS[item.wastageMode]}
            >
              <Select
                value={item.wastageMode}
                onChange={(e) => patch({ wastageMode: e.target.value as WastageMode })}
                className="h-full w-[3.4rem] shrink-0 rounded-none border-0 border-r border-line bg-subtle/70 px-1 py-0 text-[10px] focus:ring-0"
                title="Select how wastage is entered"
              >
                <option value="flat">Flat ₹</option>
                <option value="percent_gold">% Gold</option>
                <option value="percent_weight">Wt %</option>
                <option value="per_gram">₹/g</option>
                <option value="weight_grams">Wt g</option>
              </Select>
              <Input
                type="number"
                min="0"
                step={item.wastageMode === 'weight_grams' ? '0.001' : '0.01'}
                value={item.wastageInput || ''}
                onChange={(e) => patch({ wastageInput: Number(e.target.value) })}
                placeholder="0"
                className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-1.5 py-0 text-xs tabular-nums focus:ring-0"
              />
            </div>
          </Field>
          <Field label="Labour / Making" className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <div className="flex h-9 rounded-lg border border-line-strong bg-surface overflow-hidden focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/20 transition-colors">
              <Select
                value={item.labourMode}
                onChange={(e) => patch({ labourMode: e.target.value as LabourMode })}
                className="h-full w-11 shrink-0 rounded-none border-0 border-r border-line bg-subtle/70 px-1 py-0 text-[10px] focus:ring-0"
                title="Making charge mode: flat ₹, % of metal value, or ₹/g of net weight"
              >
                <option value="flat">₹</option>
                <option value="percent_gold">%</option>
                <option value="per_gram">₹/g</option>
              </Select>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={item.labourInput || ''}
                onChange={(e) => patch({ labourInput: Number(e.target.value) })}
                placeholder="0"
                className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-1.5 py-0 text-xs tabular-nums focus:ring-0"
              />
            </div>
          </Field>
          <Field label="Stone Charges" className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={item.stoneCharges || ''}
              onChange={(e) => patch({ stoneCharges: Number(e.target.value) })}
              placeholder="0"
              className="h-9 text-xs tabular-nums"
            />
          </Field>
          <Field label="Other Charges" className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={item.otherCharges || ''}
              onChange={(e) => patch({ otherCharges: Number(e.target.value) })}
              placeholder="0"
              className="h-9 text-xs tabular-nums"
            />
          </Field>
          <Field label="Item Discount" className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={item.discount || ''}
              onChange={(e) => patch({ discount: Number(e.target.value) })}
              placeholder="0"
              className="h-9 text-xs tabular-nums"
            />
          </Field>
          <Field label="GST % / Mode" className="col-span-6 @md:col-span-4 @xl:col-span-2">
            <div className="flex h-9 rounded-lg border border-line-strong bg-surface overflow-hidden focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/20 transition-colors">
              <Input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={item.gstRatePercent || ''}
                onChange={(e) => patch({ gstRatePercent: parseNumberInput(e.target.value) })}
                placeholder="0"
                title="GST percentage for this item (0 = no GST)"
                className="h-full w-9 shrink-0 rounded-none border-0 border-r border-line bg-transparent px-1 py-0 text-xs tabular-nums focus:ring-0"
              />
              <Select
                value={
                  !item.gstRatePercent || item.gstRatePercent <= 0
                    ? 'none'
                    : item.taxInclusive
                    ? 'incl'
                    : 'extra'
                }
                onChange={(e) => {
                  const mode = e.target.value;
                  if (mode === 'none') {
                    // Explicitly exclude GST from this item.
                    patch({ gstRatePercent: 0, taxInclusive: false });
                  } else if (mode === 'incl') {
                    patch({
                      taxInclusive: true,
                      ...(item.gstRatePercent > 0 ? {} : { gstRatePercent: defaultGstRate }),
                    });
                  } else {
                    patch({
                      taxInclusive: false,
                      ...(item.gstRatePercent > 0 ? {} : { gstRatePercent: defaultGstRate }),
                    });
                  }
                }}
                title="GST mode: Extra adds GST on top, Incl extracts it from the price, No GST zeroes it"
                className="h-full min-w-0 flex-1 rounded-none border-0 bg-subtle/60 px-1 py-0 text-[10px] tabular-nums focus:ring-0"
              >
                <option value="extra">Extra</option>
                <option value="incl">Incl</option>
                <option value="none">No GST</option>
              </Select>
            </div>
          </Field>
        </div>
      </div>

      {/* Footer: advanced manual override (progressive disclosure) & live line summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-line/70 text-xs">
        <details className="text-[11px] text-ink-secondary">
          <summary className="cursor-pointer select-none hover:text-ink">
            Advanced: manual combined override
            {item.useManualOverride ? ' · ON' : ''}
          </summary>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(item.useManualOverride)}
                onChange={(e) =>
                  patch({
                    useManualOverride: e.target.checked,
                    manualCombinedOverride: e.target.checked
                      ? calculateLineItem(item, isIntraState).baseAmountBeforeTax
                      : undefined,
                  })
                }
              />
              Enable override
            </label>
            {item.useManualOverride && (
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={item.manualCombinedOverride || ''}
                  onChange={(e) => patch({ manualCombinedOverride: parseNumberInput(e.target.value) })}
                  placeholder="0"
                  className="h-7 w-28 text-xs tabular-nums"
                />
                <span className="text-[11px] text-warning tabular-nums">
                  Adj: {formatINR(computed.overrideAdjustment)}
                </span>
              </div>
            )}
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="text-ink-muted">
            Taxable: <strong className="text-ink">{formatINR(computed.taxableValue)}</strong>
          </span>
          <span className="text-ink-muted">
            Tax: <strong className="text-ink">{formatINR(computed.totalTax)}</strong>
          </span>
          <span className="text-brand font-semibold">
            Line Total: {formatINR(computed.lineTotal)}
          </span>
        </div>
      </div>
    </div>
  );
};
