import React from 'react';
import { Trash2, Copy, ArrowUp, ArrowDown } from 'lucide-react';
import type { MetalType, LabourMode, ValuationItemInput, WastageMode } from '@/lib/domain/valuation';
import { calculateLineItem } from '@/lib/domain/valuation';
import { formatINR } from '@/lib/domain/money';
import { ALL_PURITY_PRESETS, preservePurityInput } from '@/lib/domain/purity';
import type { MetalRate, Product } from '@/types/models';
import { Field, Input, Select } from '@/components/ui/Primitives';

interface LineItemEditorProps {
  item: ValuationItemInput;
  index: number;
  totalCount: number;
  isIntraState: boolean;
  products: Product[];
  metalRates: MetalRate[];
  onChange: (updated: ValuationItemInput) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

const QUALITY_SUGGESTIONS = ALL_PURITY_PRESETS.map((p) => p.label);

export const LineItemEditor: React.FC<LineItemEditorProps> = ({
  item,
  index,
  totalCount,
  isIntraState,
  products,
  metalRates,
  onChange,
  onRemove,
  onDuplicate,
  onMoveUp,
  onMoveDown,
}) => {
  const computed = calculateLineItem(item, isIntraState);

  const patch = (partial: Partial<ValuationItemInput>) => {
    onChange({ ...item, ...partial });
  };

  const handleSelectProduct = (productId: string) => {
    if (!productId) {
      patch({ productId: undefined });
      return;
    }
    const p = products.find((x) => x.id === productId);
    if (!p) return;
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
    });
  };

  const applySavedRate = (rateId: string) => {
    const r = metalRates.find((x) => x.id === rateId);
    if (!r) return;
    patch({ ratePerGram: r.ratePerGram, quality: r.qualityLabel, purityPercent: r.purityPercent, metalType: r.metalType });
  };

  return (
    <div className="rounded-xl border border-line bg-surface p-5 space-y-4">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-brand text-white text-[11px] font-semibold">
            {index + 1}
          </span>
          <Select
            value={item.productId ?? ''}
            onChange={(e) => handleSelectProduct(e.target.value)}
            className="h-8 text-xs w-52"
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
              className="h-8 text-xs w-44"
            >
              <option value="">Apply saved rate...</option>
              {metalRates.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.qualityLabel}: ₹{r.ratePerGram}/g
                </option>
              ))}
            </Select>
          )}
        </div>
        <div className="flex items-center gap-1">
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

      {/* Identity & Metal */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
        <Field label="Description" required className="col-span-2">
          <Input
            value={item.description}
            onChange={(e) => patch({ description: e.target.value })}
            placeholder="e.g., G_Chain_M"
            className="h-8 text-xs"
          />
        </Field>
        <Field label="Metal">
          <Select
            value={item.metalType}
            onChange={(e) => patch({ metalType: e.target.value as MetalType })}
            className="h-8 text-xs"
          >
            <option value="gold">Gold</option>
            <option value="silver">Silver</option>
            <option value="platinum">Platinum</option>
            <option value="diamond">Diamond</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <Field
          label="Quality / Purity"
          required
          hint={
            preservePurityInput(item.quality).ambiguous
              ? 'Custom value kept verbatim (not converted).'
              : undefined
          }
        >
          <Input
            list={`quality-list-${item.id}`}
            value={item.quality}
            onChange={(e) => {
              const info = preservePurityInput(e.target.value);
              patch({ quality: info.rawValue, purityFormat: info.format });
            }}
            placeholder="e.g., 22K / 916 or 906"
            className="h-8 text-xs"
          />
          <datalist id={`quality-list-${item.id}`}>
            {QUALITY_SUGGESTIONS.map((q) => (
              <option key={q} value={q} />
            ))}
          </datalist>
        </Field>
        <Field label="HSN (GST Code)">
          <Input
            value={item.hsnCode}
            onChange={(e) => patch({ hsnCode: e.target.value })}
            className="h-8 text-xs"
          />
        </Field>
        <Field label="HUID (Hallmark ID) / Qty">
          <div className="flex gap-1.5">
            <Input
              value={item.huid ?? ''}
              onChange={(e) => patch({ huid: e.target.value.toUpperCase() })}
              placeholder="HUID"
              className="h-8 text-xs flex-1"
            />
            <Input
              type="number"
              min={1}
              value={item.quantity}
              onChange={(e) => patch({ quantity: Math.max(1, Number(e.target.value)) })}
              className="h-8 text-xs w-14 tabular-nums"
              title="Quantity"
            />
          </div>
        </Field>
      </div>

      {/* Weights & Rate */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <Field label="Gross Wt (Total g)" required>
          <Input
            type="number"
            step="0.001"
            min="0"
            value={item.grossWeight || ''}
            onChange={(e) => patch({ grossWeight: Number(e.target.value) })}
            className="h-8 text-xs tabular-nums"
          />
        </Field>
        <Field label="Stone Wt (Non-Gold g)">
          <Input
            type="number"
            step="0.001"
            min="0"
            value={item.stoneWeight || ''}
            onChange={(e) => patch({ stoneWeight: Number(e.target.value) })}
            className="h-8 text-xs tabular-nums"
          />
        </Field>
        <Field label="Net Wt (Pure Gold g)" error={computed.weightError ?? undefined}>
          <div className="h-8 px-2.5 rounded-lg border border-line bg-subtle flex items-center text-xs font-semibold tabular-nums text-ink">
            {computed.netWeight.toFixed(3)} g
          </div>
        </Field>
        <Field label="Rate / g (INR)" required>
          <Input
            type="number"
            step="0.01"
            min="0"
            value={item.ratePerGram || ''}
            onChange={(e) => patch({ ratePerGram: Number(e.target.value) })}
            placeholder="Manual rate"
            className="h-8 text-xs tabular-nums font-medium"
          />
        </Field>
        <Field label="Gold Value">
          <div className="h-8 px-2.5 rounded-lg border border-line bg-gold-soft/50 flex items-center text-xs font-semibold tabular-nums text-ink">
            {formatINR(computed.goldValue)}
          </div>
        </Field>
      </div>

      {/* Wastage, Labour / KDM, Stone, Other, Discount, GST */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
        <Field label="Wastage / KDM (Making Loss)">
          <div className="flex gap-1">
            <Select
              value={item.wastageMode}
              onChange={(e) => patch({ wastageMode: e.target.value as WastageMode })}
              className="h-8 text-[11px] w-16 px-1"
            >
              <option value="flat">₹</option>
              <option value="percent_gold">%</option>
              <option value="percent_weight">Wt%</option>
              <option value="per_gram">₹/g</option>
            </Select>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={item.wastageInput || ''}
              onChange={(e) => patch({ wastageInput: Number(e.target.value) })}
              placeholder="0"
              className="h-8 text-xs tabular-nums flex-1 min-w-0"
            />
          </div>
        </Field>
        <Field label="Labour / Making">
          <div className="flex gap-1">
            <Select
              value={item.labourMode}
              onChange={(e) => patch({ labourMode: e.target.value as LabourMode })}
              className="h-8 text-[11px] w-16 px-1"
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
              className="h-8 text-xs tabular-nums flex-1 min-w-0"
            />
          </div>
        </Field>
        <Field label="Stone Charges (₹)">
          <Input
            type="number"
            min="0"
            step="0.01"
            value={item.stoneCharges || ''}
            onChange={(e) => patch({ stoneCharges: Number(e.target.value) })}
            placeholder="0"
            className="h-8 text-xs tabular-nums"
          />
        </Field>
        <Field label="Other Charges (₹)">
          <Input
            type="number"
            min="0"
            step="0.01"
            value={item.otherCharges || ''}
            onChange={(e) => patch({ otherCharges: Number(e.target.value) })}
            placeholder="0"
            className="h-8 text-xs tabular-nums"
          />
        </Field>
        <Field label="Item Discount (₹)">
          <Input
            type="number"
            min="0"
            step="0.01"
            value={item.discount || ''}
            onChange={(e) => patch({ discount: Number(e.target.value) })}
            placeholder="0"
            className="h-8 text-xs tabular-nums"
          />
        </Field>
        <Field label="GST % / Mode">
          <div className="flex gap-1 items-center">
            <Input
              type="number"
              min="0"
              step="0.1"
              value={item.gstRatePercent}
              onChange={(e) => patch({ gstRatePercent: Number(e.target.value) })}
              className="h-8 text-xs tabular-nums w-16"
            />
            <button
              type="button"
              onClick={() => patch({ taxInclusive: !item.taxInclusive })}
              className={`h-8 px-1.5 rounded-lg border text-[10px] font-medium cursor-pointer flex-1 ${
                item.taxInclusive
                  ? 'bg-brand text-white border-brand'
                  : 'bg-subtle text-ink-secondary border-line'
              }`}
            >
              {item.taxInclusive ? 'Incl' : 'Excl'}
            </button>
          </div>
        </Field>
      </div>

      {/* Footer: Manual Combined Override & Live Line Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line/70 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(item.useManualOverride)}
              onChange={(e) =>
                patch({
                  useManualOverride: e.target.checked,
                  manualCombinedOverride: e.target.checked ? computed.taxableValue : undefined,
                })
              }
            />
            Manual Combined Override
          </label>
          {item.useManualOverride && (
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min="0"
                step="0.01"
                value={item.manualCombinedOverride ?? 0}
                onChange={(e) => patch({ manualCombinedOverride: Number(e.target.value) })}
                className="h-7 w-28 text-xs tabular-nums"
              />
              <span className="text-[11px] text-warning tabular-nums">
                Adj: {formatINR(computed.overrideAdjustment)}
              </span>
            </div>
          )}
        </div>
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
